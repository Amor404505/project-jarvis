package com.jarvis.core.service;

import com.jarvis.core.dto.ApiDtos.MemoryCreateRequest;
import com.jarvis.core.dto.ApiDtos.TodoCreateRequest;
import com.jarvis.core.entity.AuditLog;
import com.jarvis.core.entity.ChatMessage;
import com.jarvis.core.entity.MemoryItem;
import com.jarvis.core.entity.PendingAction;
import com.jarvis.core.entity.TodoItem;
import com.jarvis.core.repository.ChatMessageRepository;
import com.jarvis.core.repository.MemoryItemRepository;
import com.jarvis.core.repository.PendingActionRepository;
import com.jarvis.core.repository.TodoItemRepository;
import com.jarvis.core.security.UserPrincipal;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.util.List;

@Service
public class WorkspaceService {

    private final TodoItemRepository todoRepository;
    private final MemoryItemRepository memoryRepository;
    private final PendingActionRepository pendingActionRepository;
    private final ChatMessageRepository messageRepository;
    private final AuditService auditService;

    public WorkspaceService(
            TodoItemRepository todoRepository,
            MemoryItemRepository memoryRepository,
            PendingActionRepository pendingActionRepository,
            ChatMessageRepository messageRepository,
            AuditService auditService
    ) {
        this.todoRepository = todoRepository;
        this.memoryRepository = memoryRepository;
        this.pendingActionRepository = pendingActionRepository;
        this.messageRepository = messageRepository;
        this.auditService = auditService;
    }

    public List<TodoItem> listTodos(Long userId) {
        return todoRepository.findByUserIdOrderByCreatedAtDesc(userId);
    }

    public TodoItem createTodo(UserPrincipal user, TodoCreateRequest req) {
        TodoItem item = new TodoItem();
        item.setUserId(user.userId());
        item.setTitle(req.title().trim());
        item.setPriority(req.priority() != null && !req.priority().isBlank() ? req.priority().trim().toUpperCase() : "MEDIUM");
        item = todoRepository.save(item);
        auditService.record(user.userId(), user.username(), "TODO_CREATE", "LOW", item.getTitle());
        return item;
    }

    public TodoItem toggleTodo(Long userId, Long todoId) {
        TodoItem item = todoRepository.findByIdAndUserId(todoId, userId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "待办不存在"));
        item.setCompleted(!item.isCompleted());
        return todoRepository.save(item);
    }

    public void deleteTodo(Long userId, Long todoId) {
        TodoItem item = todoRepository.findByIdAndUserId(todoId, userId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "待办不存在"));
        todoRepository.delete(item);
    }

    public List<MemoryItem> listMemories(Long userId) {
        return memoryRepository.findByUserIdOrderByCreatedAtDesc(userId);
    }

    public MemoryItem createMemory(UserPrincipal user, MemoryCreateRequest req) {
        MemoryItem item = new MemoryItem();
        item.setUserId(user.userId());
        item.setCategory(req.category() != null && !req.category().isBlank() ? req.category().trim() : "preference");
        item.setContent(req.content().trim());
        item = memoryRepository.save(item);
        auditService.record(user.userId(), user.username(), "MEMORY_CREATE", "LOW", item.getContent());
        return item;
    }

    public void deleteMemory(Long userId, Long memoryId) {
        MemoryItem item = memoryRepository.findByIdAndUserId(memoryId, userId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "记忆不存在"));
        memoryRepository.delete(item);
    }

    public List<PendingAction> listPendingActions(Long userId) {
        return pendingActionRepository.findByUserIdAndStatusOrderByCreatedAtDesc(userId, "PENDING");
    }

    @Transactional
    public PendingAction resolveAction(UserPrincipal user, Long actionId, boolean approve) {
        PendingAction action = pendingActionRepository.findByIdAndUserId(actionId, user.userId())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "待确认操作不存在"));
        if (!"PENDING".equals(action.getStatus())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "该操作已处理");
        }
        action.setStatus(approve ? "APPROVED" : "REJECTED");
        action.setResolvedAt(Instant.now());
        action = pendingActionRepository.save(action);

        auditService.record(
                user.userId(),
                user.username(),
                approve ? "SENSITIVE_ACTION_APPROVED" : "SENSITIVE_ACTION_REJECTED",
                "SENSITIVE",
                action.getActionType() + ": " + action.getDescription()
        );

        ChatMessage notice = new ChatMessage();
        notice.setConversationId(action.getConversationId());
        notice.setRole("assistant");
        notice.setProvider("system");
        notice.setModel("policy-guard");
        notice.setContent(approve
                ? "已记录你的确认批准（" + action.getActionType() + "）：" + action.getDescription() + "（阶段一仅完成授权与审计闭环，物理设备执行将在阶段五接入）。"
                : "已取消敏感操作（" + action.getActionType() + "）：" + action.getDescription() + "。");
        messageRepository.save(notice);

        return action;
    }

    public List<AuditLog> listAuditLogs(Long userId) {
        return auditService.recentForUser(userId);
    }
}
