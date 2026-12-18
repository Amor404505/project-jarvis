package com.jarvis.core.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.jarvis.core.dto.ApiDtos.AiChatResponse;
import com.jarvis.core.dto.ApiDtos.AiPendingConfirmation;
import com.jarvis.core.dto.ApiDtos.AiSideEffect;
import com.jarvis.core.dto.ApiDtos.AiTokenUsage;
import com.jarvis.core.dto.ApiDtos.AiToolCall;
import com.jarvis.core.dto.ApiDtos.ChatSendRequest;
import com.jarvis.core.dto.ApiDtos.ChatSendResponse;
import com.jarvis.core.dto.ApiDtos.KnowledgeCitationView;
import com.jarvis.core.entity.AgentTaskEntity;
import com.jarvis.core.entity.ChatMessage;
import com.jarvis.core.entity.Conversation;
import com.jarvis.core.entity.KnowledgeBaseEntity;
import com.jarvis.core.entity.MemoryItem;
import com.jarvis.core.entity.PendingAction;
import com.jarvis.core.entity.TodoItem;
import com.jarvis.core.exception.AiErrorMessageResolver;
import com.jarvis.core.repository.AgentTaskRepository;
import com.jarvis.core.repository.ChatMessageRepository;
import com.jarvis.core.repository.ConversationRepository;
import com.jarvis.core.repository.KnowledgeBaseRepository;
import com.jarvis.core.repository.MemoryItemRepository;
import com.jarvis.core.repository.PendingActionRepository;
import com.jarvis.core.repository.TodoItemRepository;
import com.jarvis.core.security.UserPrincipal;
import com.jarvis.core.service.ModelRoutingService.ResolvedRoute;
import com.jarvis.core.smarthome.dto.SmartHomeDtos.ScheduledActionCreateRequest;
import com.jarvis.core.smarthome.service.SmartHomeScheduleService;
import com.jarvis.core.smarthome.service.SmartHomeService;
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
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.concurrent.CompletableFuture;

@Service
public class ChatService {

    private static final Logger log = LoggerFactory.getLogger(ChatService.class);
    private static final Set<String> ALLOWED_EXECUTION_MODES = Set.of("FAST", "DAG");
    private static final int VOICE_MAX_KBS = 5;

    private final ConversationRepository conversationRepository;
    private final ChatMessageRepository messageRepository;
    private final MemoryItemRepository memoryRepository;
    private final TodoItemRepository todoRepository;
    private final PendingActionRepository pendingActionRepository;
    private final AuditService auditService;
    private final AiClientService aiClientService;
    private final ObjectMapper objectMapper;
    private final ModelManagementService modelManagementService;
    private final ModelRoutingService modelRoutingService;
    private final ToolConfigService toolConfigService;
    private final KnowledgeBaseRepository knowledgeBaseRepository;
    private final AgentTaskRepository agentTaskRepository;
    private final LayeredMemoryService layeredMemoryService;
    private SmartHomeService smartHomeService;
    private SmartHomeScheduleService smartHomeScheduleService;

    @Autowired(required = false)
    public void setSmartHomeService(SmartHomeService smartHomeService) {
        this.smartHomeService = smartHomeService;
    }

    @Autowired(required = false)
    public void setSmartHomeScheduleService(SmartHomeScheduleService smartHomeScheduleService) {
        this.smartHomeScheduleService = smartHomeScheduleService;
    }

    private ModelBudgetService modelBudgetService;

    @Autowired(required = false)
    public void setModelBudgetService(ModelBudgetService modelBudgetService) {
        this.modelBudgetService = modelBudgetService;
    }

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
                null,
                null,
                null,
                null,
                null,
                null
        );
    }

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
        this(
                conversationRepository,
                messageRepository,
                memoryRepository,
                todoRepository,
                pendingActionRepository,
                auditService,
                aiClientService,
                objectMapper,
                modelManagementService,
                null,
                null,
                null,
                null,
                null
        );
    }

    public ChatService(
            ConversationRepository conversationRepository,
            ChatMessageRepository messageRepository,
            MemoryItemRepository memoryRepository,
            TodoItemRepository todoRepository,
            PendingActionRepository pendingActionRepository,
            AuditService auditService,
            AiClientService aiClientService,
            ObjectMapper objectMapper,
            ModelManagementService modelManagementService,
            ModelRoutingService modelRoutingService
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
                modelManagementService,
                modelRoutingService,
                null,
                null,
                null,
                null
        );
    }

    public ChatService(
            ConversationRepository conversationRepository,
            ChatMessageRepository messageRepository,
            MemoryItemRepository memoryRepository,
            TodoItemRepository todoRepository,
            PendingActionRepository pendingActionRepository,
            AuditService auditService,
            AiClientService aiClientService,
            ObjectMapper objectMapper,
            ModelManagementService modelManagementService,
            ModelRoutingService modelRoutingService,
            ToolConfigService toolConfigService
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
                modelManagementService,
                modelRoutingService,
                toolConfigService,
                null,
                null,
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
            ModelManagementService modelManagementService,
            ModelRoutingService modelRoutingService,
            ToolConfigService toolConfigService,
            KnowledgeBaseRepository knowledgeBaseRepository,
            AgentTaskRepository agentTaskRepository,
            LayeredMemoryService layeredMemoryService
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
        this.modelRoutingService = modelRoutingService;
        this.toolConfigService = toolConfigService;
        this.knowledgeBaseRepository = knowledgeBaseRepository;
        this.agentTaskRepository = agentTaskRepository;
        this.layeredMemoryService = layeredMemoryService;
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
        long startNanos = System.nanoTime();
        try {
            AiChatResponse aiResp = aiClientService.chat(prepared.payload());
            int latencyMs = elapsedMs(startNanos);
            List<Map<String, Object>> pendingMaps = finalizeChatTurn(user, prepared.conversation(), aiResp);
            recordUsageSafely(user.userId(), prepared.conversation().getId(), prepared, aiResp, latencyMs, true, null);

            List<KnowledgeCitationView> citations = aiResp.citations() != null ? aiResp.citations() : List.of();
            return new ChatSendResponse(
                    prepared.conversation().getId(),
                    prepared.conversation().getTitle(),
                    aiResp.reply(),
                    aiResp.provider(),
                    aiResp.model(),
                    aiResp.tool_calls() != null ? aiResp.tool_calls() : List.of(),
                    pendingMaps,
                    citations,
                    aiResp.agent_task()
            );
        } catch (Exception ex) {
            int latencyMs = elapsedMs(startNanos);
            recordUsageSafely(
                    user.userId(),
                    prepared.conversation().getId(),
                    prepared,
                    null,
                    latencyMs,
                    false,
                    resolveSafeError(ex, prepared.payload())
            );
            throw ex;
        }
    }

    public SseEmitter streamChat(UserPrincipal user, ChatSendRequest req) {
        SseEmitter emitter = new SseEmitter(120_000L);
        emitter.onTimeout(emitter::complete);
        PreparedChat prepared = prepareChatTurn(user, req);

        CompletableFuture.runAsync(() -> {
            long startNanos = System.nanoTime();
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

                int latencyMs = elapsedMs(startNanos);
                List<Map<String, Object>> pendingMaps = finalizeChatTurn(user, prepared.conversation(), aiResp);
                recordUsageSafely(user.userId(), prepared.conversation().getId(), prepared, aiResp, latencyMs, true, null);

                Map<String, Object> donePayload = new LinkedHashMap<>();
                donePayload.put("conversationId", prepared.conversation().getId());
                donePayload.put("conversationTitle", prepared.conversation().getTitle());
                donePayload.put("reply", aiResp.reply());
                donePayload.put("provider", aiResp.provider());
                donePayload.put("model", aiResp.model());
                donePayload.put("toolCalls", aiResp.tool_calls() != null ? aiResp.tool_calls() : List.of());
                donePayload.put("pendingActions", pendingMaps);
                donePayload.put("citations", aiResp.citations() != null ? aiResp.citations() : List.of());
                if (aiResp.agent_task() != null) {
                    donePayload.put("agentTask", aiResp.agent_task());
                }

                emitter.send(SseEmitter.event().name("done").data(objectMapper.writeValueAsString(donePayload)));
                emitter.complete();
            } catch (Exception ex) {
                int latencyMs = elapsedMs(startNanos);
                recordUsageSafely(
                        user.userId(),
                        prepared.conversation().getId(),
                        prepared,
                        null,
                        latencyMs,
                        false,
                        resolveSafeError(ex, prepared.payload())
                );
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
        ScopedKbs scopedKbs = resolveAndValidateChatKbs(user.userId(), req.kbIds());
        String executionMode = null;
        if (req.executionMode() != null && !req.executionMode().isBlank()) {
            executionMode = req.executionMode().trim().toUpperCase(Locale.ROOT);
            if (!ALLOWED_EXECUTION_MODES.contains(executionMode)) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "不支持的执行模式，仅支持 FAST 或 DAG");
            }
        }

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
        String effectiveSceneKey = (req.sceneKey() != null && !req.sceneKey().isBlank())
                ? req.sceneKey().trim().toLowerCase()
                : "chat_default";
        String routeReason = "";
        payload.put("scene_key", effectiveSceneKey);

        boolean budgetFallback = modelBudgetService != null && modelBudgetService.checkBeforeModelCall(user);
        if (budgetFallback) {
            payload.put("provider", "mock");
            payload.put("model", "jarvis-mock-v1");
            payload.put("route_reason", "预算超限自动降级保护");
        } else if (modelRoutingService != null) {
            ResolvedRoute route = modelRoutingService.resolveSceneRoute(
                    user.userId(),
                    req.providerConfigId(),
                    req.provider(),
                    req.sceneKey()
            );
            effectiveSceneKey = route.sceneKey();
            routeReason = route.routeReason() != null ? route.routeReason() : "";
            payload.put("scene_key", effectiveSceneKey);
            payload.put("route_reason", routeReason);
            if (route.maxRetries() != null) {
                payload.put("max_retries", route.maxRetries());
            }
            if (route.requireTools()) {
                payload.put("require_tools", true);
            }
            if (route.providerConfig() != null) {
                payload.put("provider_config", route.providerConfig());
                if (!payload.containsKey("provider")) {
                    payload.put("provider", route.providerConfig().get("provider_code"));
                }
                if (!payload.containsKey("model")) {
                    payload.put("model", route.providerConfig().get("model_name"));
                }
            }
            if (route.fallbackProviderConfig() != null) {
                payload.put("fallback_provider_config", route.fallbackProviderConfig());
            }
        } else if (modelManagementService != null) {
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

        if (toolConfigService != null) {
            payload.put("tool_configs", toolConfigService.buildRuntimeToolConfigs());
        }
        payload.put("allowed_kb_ids", scopedKbs.kbIds());
        payload.put("kb_names", scopedKbs.kbNames());
        if (executionMode != null) {
            payload.put("execution_mode", executionMode);
        }
        payload.put("entry_channel", "WEB_CHAT");
        payload.put("project_tasks_summary", buildProjectTasksSummary(user.userId()));
        if (smartHomeService != null) {
            payload.put("smart_home_summary", smartHomeService.buildAiSummary());
        }
        payload.put(
                "layered_memories",
                layeredMemoryService != null
                        ? layeredMemoryService.loadPromptLayeredMemories(user.userId(), conv.getId(), null)
                        : Map.of()
        );

        return new PreparedChat(conv, payload, effectiveSceneKey, routeReason);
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
                applySideEffect(user, conv.getId(), effect);
            }
        }

        List<Map<String, Object>> savedPending = new ArrayList<>();
        if (aiResp.pending_confirmations() != null) {
            for (AiPendingConfirmation pc : aiResp.pending_confirmations()) {
                PendingAction action = new PendingAction();
                action.setActionKey(pc.action_id());
                action.setUserId(user.userId());
                action.setFamilyId(user.effectiveFamilyId());
                if (pc.arguments() != null) {
                    Object dk = pc.arguments().getOrDefault("deviceKey", pc.arguments().get("device_key"));
                    if (dk != null && !String.valueOf(dk).isBlank()) {
                        action.setTargetDeviceKey(String.valueOf(dk).trim());
                    }
                }
                action.setConversationId(conv.getId());
                action.setActionType(pc.action_type());
                action.setDescription(pc.description());
                action.setArgumentsJson(objectMapper.writeValueAsString(pc.arguments() != null ? pc.arguments() : Map.of()));
                action.setStatus("PENDING");
                action.setExpiresAt(Instant.now().plusSeconds(900L));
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

        if (aiResp.agent_task() != null && !aiResp.agent_task().isEmpty()) {
            Object taskIdObj = aiResp.agent_task().get("id") != null
                    ? aiResp.agent_task().get("id")
                    : aiResp.agent_task().get("task_id");
            Object statusObj = aiResp.agent_task().get("status");
            auditService.record(
                    user.userId(),
                    user.username(),
                    "AGENT_CHAT_TASK_ASSOCIATED",
                    "LOW",
                    "conversationId=" + conv.getId()
                            + (taskIdObj != null ? ", taskId=" + taskIdObj : "")
                            + (statusObj != null ? ", status=" + statusObj : "")
            );
        }

        return savedPending;
    }

    @SuppressWarnings("unchecked")
    private void applySideEffect(UserPrincipal user, Long conversationId, AiSideEffect effect) {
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
        } else if ("CONTROL_SMART_HOME".equals(effect.action_type()) && smartHomeService != null) {
            String deviceKey = String.valueOf(payload.getOrDefault("device_key", "")).trim();
            Object cmdObj = payload.get("command");
            Map<String, Object> command = cmdObj instanceof Map<?, ?> map
                    ? (Map<String, Object>) map
                    : Map.of();
            if (!deviceKey.isEmpty()) {
                smartHomeService.controlDevice(user, deviceKey, command, "AGENT_TOOL", conversationId);
            }
        } else if ("ACTIVATE_SMART_HOME_SCENE".equals(effect.action_type()) && smartHomeService != null) {
            String sceneKey = String.valueOf(payload.getOrDefault("scene_key", "")).trim();
            if (!sceneKey.isEmpty()) {
                smartHomeService.activateScene(user, sceneKey, "AGENT_TOOL");
            }
        } else if ("SCHEDULE_SMART_HOME_ACTION".equals(effect.action_type()) && smartHomeScheduleService != null) {
            String targetType = String.valueOf(payload.getOrDefault("target_type", "DEVICE")).trim();
            String deviceKey = payload.get("device_key") != null ? String.valueOf(payload.get("device_key")).trim() : null;
            String sceneKey = payload.get("scene_key") != null ? String.valueOf(payload.get("scene_key")).trim() : null;
            Object cmdObj = payload.get("command");
            Map<String, Object> command = cmdObj instanceof Map<?, ?> map
                    ? (Map<String, Object>) map
                    : Map.of();
            int delaySeconds = payload.get("delay_seconds") instanceof Number n
                    ? n.intValue()
                    : Integer.parseInt(String.valueOf(payload.getOrDefault("delay_seconds", "60")));
            String reason = payload.get("reason") != null ? String.valueOf(payload.get("reason")).trim() : null;
            smartHomeScheduleService.scheduleAction(
                    user,
                    new ScheduledActionCreateRequest(
                            targetType,
                            deviceKey,
                            sceneKey,
                            command,
                            delaySeconds,
                            null,
                            reason,
                            "AGENT_TOOL"
                    )
            );
        } else if ("CANCEL_SMART_HOME_SCHEDULE".equals(effect.action_type()) && smartHomeScheduleService != null) {
            Object idObj = payload.get("schedule_id");
            if (idObj != null) {
                long scheduleId = idObj instanceof Number n
                        ? n.longValue()
                        : Long.parseLong(String.valueOf(idObj).trim());
                smartHomeScheduleService.cancelSchedule(user, scheduleId);
            }
        }
    }

    @Transactional(readOnly = true)
    public PreparedVoiceContext loadVoiceContext(UserPrincipal user, Long requestedConversationId) {
        return loadVoiceContext(user, requestedConversationId, null);
    }

    @Transactional(readOnly = true)
    public PreparedVoiceContext loadVoiceContext(
            UserPrincipal user,
            Long requestedConversationId,
            String requestedProvider
    ) {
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

        Map<String, Object> routeParams = new LinkedHashMap<>();
        routeParams.put("scene_key", "voice");
        routeParams.put("entry_channel", "VOICE_WS");
        if (modelRoutingService != null) {
            ResolvedRoute route = modelRoutingService.resolveSceneRoute(
                    user.userId(),
                    null,
                    requestedProvider,
                    "voice"
            );
            routeParams.put("scene_key", route.sceneKey());
            if (route.routeReason() != null && !route.routeReason().isBlank()) {
                routeParams.put("route_reason", route.routeReason());
            }
            if (route.maxRetries() != null) {
                routeParams.put("max_retries", route.maxRetries());
            }
            if (route.requireTools()) {
                routeParams.put("require_tools", true);
            }
            if (route.providerConfig() != null) {
                routeParams.put("provider_config", route.providerConfig());
                routeParams.put("provider", route.providerConfig().get("provider_code"));
                routeParams.put("model", route.providerConfig().get("model_name"));
            }
            if (route.fallbackProviderConfig() != null) {
                routeParams.put("fallback_provider_config", route.fallbackProviderConfig());
            }
        } else if (modelManagementService != null) {
            modelManagementService.resolveRuntimeProviderConfig(
                    user.userId(),
                    null,
                    requestedProvider
            ).ifPresent(providerConfig -> {
                routeParams.put("provider_config", providerConfig);
                routeParams.put("provider", providerConfig.get("provider_code"));
                routeParams.put("model", providerConfig.get("model_name"));
            });
        }

        if (toolConfigService != null) {
            routeParams.put("tool_configs", toolConfigService.buildRuntimeToolConfigs());
        }
        if (smartHomeService != null) {
            routeParams.put("smart_home_summary", smartHomeService.buildAiSummary());
        }
        routeParams.put(
                "layered_memories",
                layeredMemoryService != null
                        ? layeredMemoryService.loadPromptLayeredMemories(user.userId(), requestedConversationId, null)
                        : Map.of()
        );
        routeParams.put("project_tasks_summary", buildProjectTasksSummary(user.userId()));
        ScopedKbs voiceKbs = loadTopVoiceKbs(user.userId());
        routeParams.put("allowed_kb_ids", voiceKbs.kbIds());
        routeParams.put("kb_names", voiceKbs.kbNames());

        return new PreparedVoiceContext(requestedConversationId, aiMessages, memories, todos, routeParams);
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
        List<Map<String, Object>> pendingMaps = finalizeChatTurn(user, conv, aiResp);
        if (modelRoutingService != null) {
            String providerCode = (aiResp != null && aiResp.provider() != null && !aiResp.provider().isBlank())
                    ? aiResp.provider().trim()
                    : "unknown";
            String modelName = (aiResp != null && aiResp.model() != null && !aiResp.model().isBlank())
                    ? aiResp.model().trim()
                    : "unknown";
            String routeReason = (aiResp != null && aiResp.route_reason() != null && !aiResp.route_reason().isBlank())
                    ? aiResp.route_reason().trim()
                    : "语音交互回合";
            if (aiResp != null && Boolean.TRUE.equals(aiResp.fallback_used()) && !routeReason.contains("降级")) {
                routeReason = routeReason + " [已触发受限降级]";
            }
            AiTokenUsage usage = aiResp != null ? aiResp.usage() : null;
            int promptTokens = usage != null && usage.prompt_tokens() != null ? Math.max(0, usage.prompt_tokens()) : 0;
            int completionTokens = usage != null && usage.completion_tokens() != null ? Math.max(0, usage.completion_tokens()) : 0;
            int totalTokens = usage != null && usage.total_tokens() != null
                    ? Math.max(0, usage.total_tokens())
                    : promptTokens + completionTokens;
            int latencyMs = (aiResp != null && aiResp.latency_ms() != null) ? Math.max(0, aiResp.latency_ms()) : 0;
            try {
                modelRoutingService.recordUsageLog(
                        user.userId(),
                        conv.getId(),
                        null,
                        "voice",
                        providerCode,
                        modelName,
                        routeReason,
                        promptTokens,
                        completionTokens,
                        totalTokens,
                        latencyMs,
                        true,
                        null
                );
            } catch (Exception logEx) {
                log.warn("记录语音回合模型用量失败: userId={}, conversationId={}", user.userId(), conv.getId(), logEx);
            }
        }
        return pendingMaps;
    }

    public void recordVoiceErrorUsage(
            UserPrincipal user,
            Long conversationId,
            Map<String, Object> routeParams,
            String errorMessage
    ) {
        if (modelRoutingService == null || user == null) {
            return;
        }
        try {
            Map<String, Object> params = routeParams != null ? routeParams : Map.of();
            String sceneKey = resolveField(null, params.get("scene_key"), null, "voice");
            String providerCode = resolveField(
                    null,
                    params.get("provider"),
                    extractConfigField(params.get("provider_config"), "provider_code"),
                    "unknown"
            );
            String modelName = resolveField(
                    null,
                    params.get("model"),
                    extractConfigField(params.get("provider_config"), "model_name"),
                    "unknown"
            );
            String routeReason = resolveField(null, params.get("route_reason"), null, "语音交互回合异常");
            routeReason = scrubRouteReason(routeReason, params);
            String safeErr = errorMessage != null && !errorMessage.isBlank() ? errorMessage : "语音处理失败";
            safeErr = scrubRouteReason(safeErr, params);
            modelRoutingService.recordUsageLog(
                    user.userId(),
                    conversationId,
                    null,
                    sceneKey,
                    providerCode,
                    modelName,
                    routeReason,
                    0,
                    0,
                    0,
                    0,
                    false,
                    safeErr
            );
        } catch (Exception logEx) {
            log.warn("记录语音异常模型用量失败: userId={}, conversationId={}", user.userId(), conversationId, logEx);
        }
    }

    private void recordUsageSafely(
            Long userId,
            Long conversationId,
            PreparedChat prepared,
            AiChatResponse aiResp,
            int measuredLatencyMs,
            boolean success,
            String errorMessage
    ) {
        if (modelRoutingService == null) {
            return;
        }
        try {
            Map<String, Object> payload = prepared.payload();
            String providerCode = resolveField(
                    aiResp != null ? aiResp.provider() : null,
                    payload.get("provider"),
                    extractConfigField(payload.get("provider_config"), "provider_code"),
                    "unknown"
            );
            String modelName = resolveField(
                    aiResp != null ? aiResp.model() : null,
                    payload.get("model"),
                    extractConfigField(payload.get("provider_config"), "model_name"),
                    "unknown"
            );
            String routeReason = (aiResp != null && aiResp.route_reason() != null && !aiResp.route_reason().isBlank())
                    ? aiResp.route_reason().trim()
                    : prepared.routeReason();
            if (aiResp != null && Boolean.TRUE.equals(aiResp.fallback_used()) && !routeReason.contains("降级")) {
                routeReason = routeReason + " [已触发受限降级]";
            }
            routeReason = scrubRouteReason(routeReason, payload);
            AiTokenUsage usage = aiResp != null ? aiResp.usage() : null;
            int promptTokens = usage != null && usage.prompt_tokens() != null ? Math.max(0, usage.prompt_tokens()) : 0;
            int completionTokens = usage != null && usage.completion_tokens() != null ? Math.max(0, usage.completion_tokens()) : 0;
            int totalTokens = usage != null && usage.total_tokens() != null
                    ? Math.max(0, usage.total_tokens())
                    : promptTokens + completionTokens;
            int latencyMs = measuredLatencyMs > 0
                    ? measuredLatencyMs
                    : (aiResp != null && aiResp.latency_ms() != null ? Math.max(0, aiResp.latency_ms()) : 0);

            modelRoutingService.recordUsageLog(
                    userId,
                    conversationId,
                    null,
                    prepared.sceneKey(),
                    providerCode,
                    modelName,
                    routeReason,
                    promptTokens,
                    completionTokens,
                    totalTokens,
                    latencyMs,
                    success,
                    errorMessage
            );
        } catch (Exception logEx) {
            log.warn("记录模型使用日志失败: userId={}, conversationId={}", userId, conversationId, logEx);
        }
    }

    private static int elapsedMs(long startNanos) {
        long elapsed = (System.nanoTime() - startNanos) / 1_000_000L;
        return (int) Math.max(0L, Math.min(Integer.MAX_VALUE, elapsed));
    }

    private static String resolveField(String primary, Object payloadVal, String configVal, String fallback) {
        if (primary != null && !primary.isBlank()) {
            return primary.trim();
        }
        if (payloadVal != null) {
            String str = String.valueOf(payloadVal).trim();
            if (!str.isEmpty() && !"null".equals(str)) {
                return str;
            }
        }
        if (configVal != null && !configVal.isBlank()) {
            return configVal.trim();
        }
        return fallback;
    }

    private static String extractConfigField(Object cfgObj, String key) {
        if (cfgObj instanceof Map<?, ?> map) {
            Object val = map.get(key);
            return val != null ? String.valueOf(val) : null;
        }
        return null;
    }

    private static String scrubRouteReason(String text, Map<String, Object> payload) {
        if (text == null) {
            return null;
        }
        String scrubbed = scrubSecretFromConfig(text, payload.get("provider_config"));
        scrubbed = scrubSecretFromConfig(scrubbed, payload.get("fallback_provider_config"));
        return scrubbed;
    }

    private static String resolveSafeError(Exception ex, Map<String, Object> payload) {
        String msg = AiErrorMessageResolver.resolveMessage(ex);
        if (msg == null || msg.isBlank()) {
            msg = "AI 服务调用失败，请稍后重试";
        }
        msg = scrubSecretFromConfig(msg, payload.get("provider_config"));
        msg = scrubSecretFromConfig(msg, payload.get("fallback_provider_config"));
        return msg.length() > 255 ? msg.substring(0, 255) : msg;
    }

    private static String scrubSecretFromConfig(String msg, Object cfgObj) {
        if (msg == null || !(cfgObj instanceof Map<?, ?> map)) {
            return msg;
        }
        Object keyObj = map.get("api_key");
        if (keyObj != null) {
            String apiKey = String.valueOf(keyObj);
            if (!apiKey.isBlank() && msg.contains(apiKey)) {
                return msg.replace(apiKey, "****");
            }
        }
        return msg;
    }

    private ScopedKbs resolveAndValidateChatKbs(Long userId, List<Long> kbIds) {
        if (kbIds == null || kbIds.isEmpty()) {
            return new ScopedKbs(List.of(), Map.of());
        }
        List<Long> uniqueIds = kbIds.stream().filter(Objects::nonNull).distinct().toList();
        if (uniqueIds.isEmpty()) {
            return new ScopedKbs(List.of(), Map.of());
        }
        if (knowledgeBaseRepository == null) {
            throw new ResponseStatusException(HttpStatus.INTERNAL_SERVER_ERROR, "知识库服务未就绪");
        }
        Map<String, String> names = new LinkedHashMap<>();
        for (Long kbId : uniqueIds) {
            KnowledgeBaseEntity kb = knowledgeBaseRepository.findById(kbId)
                    .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "知识库不存在"));
            if (!Objects.equals(kb.getOwnerUserId(), userId)) {
                throw new ResponseStatusException(HttpStatus.FORBIDDEN, "无权访问其他用户的知识库");
            }
            names.put(String.valueOf(kb.getId()), kb.getName());
        }
        return new ScopedKbs(uniqueIds, names);
    }

    private ScopedKbs loadTopVoiceKbs(Long userId) {
        if (knowledgeBaseRepository == null || userId == null) {
            return new ScopedKbs(List.of(), Map.of());
        }
        List<KnowledgeBaseEntity> ownedKbs = knowledgeBaseRepository.findByOwnerUserIdOrderByUpdatedAtDescIdDesc(userId)
                .stream()
                .limit(VOICE_MAX_KBS)
                .toList();
        if (ownedKbs.isEmpty()) {
            return new ScopedKbs(List.of(), Map.of());
        }
        List<Long> ids = new ArrayList<>(ownedKbs.size());
        Map<String, String> names = new LinkedHashMap<>();
        for (KnowledgeBaseEntity kb : ownedKbs) {
            ids.add(kb.getId());
            names.put(String.valueOf(kb.getId()), kb.getName());
        }
        return new ScopedKbs(ids, names);
    }

    private List<Map<String, Object>> buildProjectTasksSummary(Long userId) {
        if (agentTaskRepository == null || userId == null) {
            return List.of();
        }
        return agentTaskRepository.findByUserIdOrderByCreatedAtDescIdDesc(userId).stream()
                .limit(10)
                .map(t -> {
                    Map<String, Object> item = new LinkedHashMap<>();
                    item.put("id", t.getId());
                    item.put("goal", t.getGoal());
                    item.put("intent_type", t.getIntentType());
                    item.put("execution_mode", t.getExecutionMode());
                    item.put("status", t.getStatus());
                    if (t.getFinalSummary() != null) {
                        String summary = t.getFinalSummary();
                        item.put("final_summary", summary.length() > 240 ? summary.substring(0, 240) : summary);
                    }
                    item.put("updated_at", t.getUpdatedAt() != null ? t.getUpdatedAt().toString() : null);
                    return item;
                })
                .toList();
    }

    private record ScopedKbs(List<Long> kbIds, Map<String, String> kbNames) {}

    public record PreparedVoiceContext(
            Long conversationId,
            List<Map<String, String>> messages,
            List<String> memories,
            List<Map<String, Object>> todos,
            Map<String, Object> routeParams
    ) {
        public PreparedVoiceContext(
                Long conversationId,
                List<Map<String, String>> messages,
                List<String> memories,
                List<Map<String, Object>> todos
        ) {
            this(conversationId, messages, memories, todos, Map.of());
        }
    }

    protected record PreparedChat(
            Conversation conversation,
            Map<String, Object> payload,
            String sceneKey,
            String routeReason
    ) {
        protected PreparedChat(Conversation conversation, Map<String, Object> payload) {
            this(conversation, payload, "chat_default", "");
        }
    }
}
