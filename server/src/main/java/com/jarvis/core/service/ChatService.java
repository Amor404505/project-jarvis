package com.jarvis.core.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.jarvis.core.dto.ApiDtos.AiChatResponse;
import com.jarvis.core.dto.ApiDtos.AiPendingConfirmation;
import com.jarvis.core.dto.ApiDtos.AiSideEffect;
import com.jarvis.core.dto.ApiDtos.AiToolCall;
import com.jarvis.core.dto.ApiDtos.ChatSendRequest;
import com.jarvis.core.dto.ApiDtos.ChatSendResponse;
import com.jarvis.core.entity.ChatMessage;
import com.jarvis.core.entity.Conversation;
import com.jarvis.core.entity.MemoryItem;
import com.jarvis.core.entity.PendingAction;
import com.jarvis.core.entity.TodoItem;
import com.jarvis.core.exception.AiErrorMessageResolver;
import com.jarvis.core.repository.ChatMessageRepository;
import com.jarvis.core.repository.ConversationRepository;
import com.jarvis.core.repository.MemoryItemRepository;
import com.jarvis.core.repository.PendingActionRepository;
import com.jarvis.core.repository.TodoItemRepository;
import com.jarvis.core.security.UserPrincipal;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CompletableFuture;

@Service
public class ChatService {

    private static final Logger log = LoggerFactory.getLogger(ChatService.class);

    private final ConversationRepository conversationRepository;
    private final ChatMessageRepository messageRepository;
    private final MemoryItemRepository memoryRepository;
    private final TodoItemRepository todoRepository;
    private final PendingActionRepository pendingActionRepository;
    private final AuditService auditService;
    private final AiClientService aiClientService;
    private final ObjectMapper objectMapper;
    private final ModelManagementService modelManagementService;

    public ChatService(
            ConversationRepository conversationRepository,
            ChatMessageRepository messageRepository,
            MemoryItemRepository memoryRepository,
            TodoItemRepository todoRepository,
            PendingActionRepository pendingActionRepository,
            AuditService auditService,
            AiClientService aiClientService,
            ObjectMapper objectMapper
    ) {
        this(
                conversationRepository,
                messageRepository,
                memoryRepository,
                todoRepository,
                pendingActionRepository,
                auditService,
                aiClientService,
                objectMapper,
                null
        );
    }

    @Autowired
    public ChatService(
            ConversationRepository conversationRepository,
            ChatMessageRepository messageRepository,
            MemoryItemRepository memoryRepository,
            TodoItemRepository todoRepository,
            PendingActionRepository pendingActionRepository,
            AuditService auditService,
            AiClientService aiClientService,
            ObjectMapper objectMapper,
            ModelManagementService modelManagementService
    ) {
        this.conversationRepository = conversationRepository;
        this.messageRepository = messageRepository;
        this.memoryRepository = memoryRepository;
        this.todoRepository = todoRepository;
        this.pendingActionRepository = pendingActionRepository;
        this.auditService = auditService;
        this.aiClientService = aiClientService;
        this.objectMapper = objectMapper;
        this.modelManagementService = modelManagementService;
    }

    public List<Conversation> listConversations(Long userId) {
        return conversationRepository.findByUserIdOrderByUpdatedAtDesc(userId);
    }

    public List<ChatMessage> listMessages(Long userId, Long conversationId) {
        Conversation conv = conversationRepository.findByIdAndUserId(conversationId, userId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "会话不存在"));
        return messageRepository.findByConversationIdOrderByIdAsc(conv.getId());
    }

    @Transactional
    public void deleteConversation(Long userId, Long conversationId) {
        Conversation conv = conversationRepository.findByIdAndUserId(conversationId, userId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "会话不存在"));
        List<ChatMessage> msgs = messageRepository.findByConversationIdOrderByIdAsc(conv.getId());
        messageRepository.deleteAll(msgs);
        conversationRepository.delete(conv);
    }

    @Transactional
    public ChatSendResponse sendChat(UserPrincipal user, ChatSendRequest req) throws Exception {
        PreparedChat prepared = prepareChatTurn(user, req);
        AiChatResponse aiResp = aiClientService.chat(prepared.payload());
        List<Map<String, Object>> pendingMaps = finalizeChatTurn(user, prepared.conversation(), aiResp);

        return new ChatSendResponse(
                prepared.conversation().getId(),
                prepared.conversation().getTitle(),
                aiResp.reply(),
                aiResp.provider(),
                aiResp.model(),
                aiResp.tool_calls() != null ? aiResp.tool_calls() : List.of(),
                pendingMaps
        );
    }

    public SseEmitter streamChat(UserPrincipal user, ChatSendRequest req) {
        SseEmitter emitter = new SseEmitter(120_000L);
        emitter.onTimeout(emitter::complete);
        PreparedChat prepared = prepareChatTurn(user, req);

        CompletableFuture.runAsync(() -> {
            try {
                emitter.send(SseEmitter.event()
                        .name("conversation")
                        .data(Map.of(
                                "conversationId", prepared.conversation().getId(),
                                "title", prepared.conversation().getTitle()
                        )));

                AiChatResponse aiResp = aiClientService.streamChat(prepared.payload(), (event, dataJson) -> {
                    try {
                        emitter.send(SseEmitter.event().name(event).data(dataJson));
                    } catch (Exception ignored) {
                    }
                });

                List<Map<String, Object>> pendingMaps = finalizeChatTurn(user, prepared.conversation(), aiResp);
                Map<String, Object> donePayload = new LinkedHashMap<>();
                donePayload.put("conversationId", prepared.conversation().getId());
                donePayload.put("conversationTitle", prepared.conversation().getTitle());
                donePayload.put("reply", aiResp.reply());
                donePayload.put("provider", aiResp.provider());
                donePayload.put("model", aiResp.model());
                donePayload.put("toolCalls", aiResp.tool_calls() != null ? aiResp.tool_calls() : List.of());
                donePayload.put("pendingActions", pendingMaps);

                emitter.send(SseEmitter.event().name("done").data(objectMapper.writeValueAsString(donePayload)));
                emitter.complete();
            } catch (Exception ex) {
                log.error("流式对话处理失败: conversationId={}, userId={}", prepared.conversation().getId(), user.userId(), ex);
                String safeMsg = AiErrorMessageResolver.resolveStreamError(ex);
                boolean errorEventSent = false;
                try {
                    emitter.send(SseEmitter.event().name("error").data(Map.of("message", safeMsg)));
                    errorEventSent = true;
                } catch (Exception sendEx) {
                    log.debug("发送 SSE error 事件失败: conversationId={}", prepared.conversation().getId(), sendEx);
                }
                if (errorEventSent) {
                    emitter.complete();
                } else {
                    emitter.completeWithError(ex);
                }
            }
        });

        return emitter;
    }

    protected PreparedChat prepareChatTurn(UserPrincipal user, ChatSendRequest req) {
        Conversation conv;
        if (req.conversationId() != null) {
            conv = conversationRepository.findByIdAndUserId(req.conversationId(), user.userId())
                    .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "会话不存在"));
        } else {
            conv = new Conversation();
            conv.setUserId(user.userId());
            String trimmed = req.message().trim();
            conv.setTitle(trimmed.length() > 28 ? trimmed.substring(0, 28) + "..." : trimmed);
            conv = conversationRepository.save(conv);
        }

        ChatMessage userMsg = new ChatMessage();
        userMsg.setConversationId(conv.getId());
        userMsg.setRole("user");
        userMsg.setContent(req.message().trim());
        messageRepository.save(userMsg);

        conv.setUpdatedAt(Instant.now());
        conversationRepository.save(conv);

        List<ChatMessage> history = messageRepository.findByConversationIdOrderByIdAsc(conv.getId());
        int start = Math.max(0, history.size() - 20);
        List<Map<String, String>> aiMessages = history.subList(start, history.size()).stream()
                .map(m -> Map.of("role", m.getRole(), "content", m.getContent()))
                .toList();

        List<String> memories = memoryRepository.findByUserIdOrderByCreatedAtDesc(user.userId()).stream()
                .limit(15)
                .map(m -> "[" + m.getCategory() + "] " + m.getContent())
                .toList();

        List<Map<String, Object>> todos = todoRepository.findByUserIdOrderByCreatedAtDesc(user.userId()).stream()
                .limit(20)
                .map(t -> {
                    Map<String, Object> item = new LinkedHashMap<>();
                    item.put("title", t.getTitle());
                    item.put("priority", t.getPriority());
                    item.put("completed", t.isCompleted());
                    return item;
                })
                .toList();

        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("user_id", user.userId());
        payload.put("username", user.username());
        payload.put("user_role", user.role());
        payload.put("conversation_id", conv.getId());
        payload.put("messages", aiMessages);
        payload.put("memories", memories);
        payload.put("todos", todos);
        if (req.provider() != null && !req.provider().isBlank()) {
            payload.put("provider", req.provider().trim());
        }
        if (req.model() != null && !req.model().isBlank()) {
            payload.put("model", req.model().trim());
        }
        if (modelManagementService != null) {
            modelManagementService.resolveRuntimeProviderConfig(
                    user.userId(),
                    req.providerConfigId(),
                    req.provider()
            ).ifPresent(providerConfig -> {
                payload.put("provider_config", providerConfig);
                if (!payload.containsKey("provider")) {
                    payload.put("provider", providerConfig.get("provider_code"));
                }
                if (!payload.containsKey("model")) {
                    payload.put("model", providerConfig.get("model_name"));
                }
            });
        }

        return new PreparedChat(conv, payload);
    }

    @Transactional
    protected List<Map<String, Object>> finalizeChatTurn(
            UserPrincipal user,
            Conversation conv,
            AiChatResponse aiResp
    ) throws Exception {
        ChatMessage assistantMsg = new ChatMessage();
        assistantMsg.setConversationId(conv.getId());
        assistantMsg.setRole("assistant");
        assistantMsg.setContent(aiResp.reply() != null ? aiResp.reply() : "");
        assistantMsg.setProvider(aiResp.provider());
        assistantMsg.setModel(aiResp.model());
        if (aiResp.tool_calls() != null && !aiResp.tool_calls().isEmpty()) {
            assistantMsg.setToolCallsJson(objectMapper.writeValueAsString(aiResp.tool_calls()));
        }
        messageRepository.save(assistantMsg);

        conv.setUpdatedAt(Instant.now());
        conversationRepository.save(conv);

        if (aiResp.side_effects() != null) {
            for (AiSideEffect effect : aiResp.side_effects()) {
                applySideEffect(user, effect);
            }
        }

        List<Map<String, Object>> savedPending = new ArrayList<>();
        if (aiResp.pending_confirmations() != null) {
            for (AiPendingConfirmation pc : aiResp.pending_confirmations()) {
                PendingAction action = new PendingAction();
                action.setActionKey(pc.action_id());
                action.setUserId(user.userId());
                action.setConversationId(conv.getId());
                action.setActionType(pc.action_type());
                action.setDescription(pc.description());
                action.setArgumentsJson(objectMapper.writeValueAsString(pc.arguments() != null ? pc.arguments() : Map.of()));
                action.setStatus("PENDING");
                action = pendingActionRepository.save(action);

                auditService.record(
                        user.userId(),
                        user.username(),
                        "SENSITIVE_ACTION_REQUESTED",
                        "SENSITIVE",
                        action.getActionType() + ": " + action.getDescription()
                );

                savedPending.add(Map.of(
                        "id", action.getId(),
                        "actionKey", action.getActionKey(),
                        "actionType", action.getActionType(),
                        "description", action.getDescription(),
                        "status", action.getStatus()
                ));
            }
        }

        if (aiResp.tool_calls() != null) {
            for (AiToolCall tc : aiResp.tool_calls()) {
                auditService.record(
                        user.userId(),
                        user.username(),
                        "TOOL_" + tc.tool_name().toUpperCase(),
                        tc.risk_level(),
                        tc.status() + " | " + tc.result_summary()
                );
            }
        }

        return savedPending;
    }

    private void applySideEffect(UserPrincipal user, AiSideEffect effect) {
        Map<String, Object> payload = effect.payload() != null ? effect.payload() : Map.of();
        if ("CREATE_TODO".equals(effect.action_type())) {
            TodoItem todo = new TodoItem();
            todo.setUserId(user.userId());
            todo.setTitle(String.valueOf(payload.getOrDefault("title", "未命名待办")));
            todo.setPriority(String.valueOf(payload.getOrDefault("priority", "MEDIUM")));
            todoRepository.save(todo);
        } else if ("SAVE_MEMORY".equals(effect.action_type())) {
            String content = String.valueOf(payload.getOrDefault("content", "")).trim();
            if (!content.isEmpty()) {
                MemoryItem memory = new MemoryItem();
                memory.setUserId(user.userId());
                memory.setCategory(String.valueOf(payload.getOrDefault("category", "preference")));
                memory.setContent(content);
                memoryRepository.save(memory);
            }
        }
    }

    @Transactional(readOnly = true)
    public PreparedVoiceContext loadVoiceContext(UserPrincipal user, Long requestedConversationId) {
        List<Map<String, String>> aiMessages = List.of();
        if (requestedConversationId != null) {
            Conversation conv = conversationRepository.findByIdAndUserId(requestedConversationId, user.userId())
                    .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "会话不存在"));
            List<ChatMessage> history = messageRepository.findByConversationIdOrderByIdAsc(conv.getId());
            int start = Math.max(0, history.size() - 20);
            aiMessages = history.subList(start, history.size()).stream()
                    .map(m -> Map.of("role", m.getRole(), "content", m.getContent()))
                    .toList();
        }

        List<String> memories = memoryRepository.findByUserIdOrderByCreatedAtDesc(user.userId()).stream()
                .limit(15)
                .map(m -> "[" + m.getCategory() + "] " + m.getContent())
                .toList();

        List<Map<String, Object>> todos = todoRepository.findByUserIdOrderByCreatedAtDesc(user.userId()).stream()
                .limit(20)
                .map(t -> {
                    Map<String, Object> item = new LinkedHashMap<>();
                    item.put("title", t.getTitle());
                    item.put("priority", t.getPriority());
                    item.put("completed", t.isCompleted());
                    return item;
                })
                .toList();

        return new PreparedVoiceContext(requestedConversationId, aiMessages, memories, todos);
    }

    @Transactional
    public Conversation persistVoiceUserTurn(UserPrincipal user, Long conversationId, String transcript) {
        String trimmed = transcript != null ? transcript.trim() : "";
        if (trimmed.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "语音识别文本不能为空");
        }

        Conversation conv;
        if (conversationId != null) {
            conv = conversationRepository.findByIdAndUserId(conversationId, user.userId())
                    .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "会话不存在"));
        } else {
            conv = new Conversation();
            conv.setUserId(user.userId());
            conv.setTitle(trimmed.length() > 28 ? trimmed.substring(0, 28) + "..." : trimmed);
            conv = conversationRepository.save(conv);
        }

        ChatMessage userMsg = new ChatMessage();
        userMsg.setConversationId(conv.getId());
        userMsg.setRole("user");
        userMsg.setContent(trimmed);
        messageRepository.save(userMsg);

        conv.setUpdatedAt(Instant.now());
        return conversationRepository.save(conv);
    }

    @Transactional
    public List<Map<String, Object>> finalizeVoiceTurn(
            UserPrincipal user,
            Long conversationId,
            AiChatResponse aiResp
    ) throws Exception {
        if (conversationId == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "缺少有效的会话 ID");
        }
        Conversation conv = conversationRepository.findByIdAndUserId(conversationId, user.userId())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "会话不存在"));
        return finalizeChatTurn(user, conv, aiResp);
    }

    public record PreparedVoiceContext(
            Long conversationId,
            List<Map<String, String>> messages,
            List<String> memories,
            List<Map<String, Object>> todos
    ) {}

    protected record PreparedChat(Conversation conversation, Map<String, Object> payload) {}
}
