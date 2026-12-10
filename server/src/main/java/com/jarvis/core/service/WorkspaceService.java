package com.jarvis.core.service;

import com.jarvis.core.dto.ApiDtos.MemoryCreateRequest;
import com.jarvis.core.dto.ApiDtos.TodoCreateRequest;
import com.jarvis.core.entity.AgentTaskEntity;
import com.jarvis.core.entity.AgentTaskStepEntity;
import com.jarvis.core.entity.AuditLog;
import com.jarvis.core.entity.ChatMessage;
import com.jarvis.core.entity.MemoryItem;
import com.jarvis.core.entity.PendingAction;
import com.jarvis.core.entity.TodoItem;
import com.jarvis.core.repository.AgentTaskRepository;
import com.jarvis.core.repository.AgentTaskStepRepository;
import com.jarvis.core.repository.ChatMessageRepository;
import com.jarvis.core.repository.MemoryItemRepository;
import com.jarvis.core.repository.PendingActionRepository;
import com.jarvis.core.repository.TodoItemRepository;
import com.jarvis.core.security.UserPrincipal;
import org.springframework.beans.factory.annotation.Autowired;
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
    private final AgentTaskRepository agentTaskRepository;
    private final AgentTaskStepRepository agentTaskStepRepository;

    public WorkspaceService(
            TodoItemRepository todoRepository,
            MemoryItemRepository memoryRepository,
            PendingActionRepository pendingActionRepository,
            ChatMessageRepository messageRepository,
            AuditService auditService
    ) {
        this(
                todoRepository,
                memoryRepository,
                pendingActionRepository,
                messageRepository,
                auditService,
                null,
                null
        );
    }

    @Autowired
    public WorkspaceService(
            TodoItemRepository todoRepository,
            MemoryItemRepository memoryRepository,
            PendingActionRepository pendingActionRepository,
            ChatMessageRepository messageRepository,
            AuditService auditService,
            AgentTaskRepository agentTaskRepository,
            AgentTaskStepRepository agentTaskStepRepository
    ) {
        this.todoRepository = todoRepository;
        this.memoryRepository = memoryRepository;
        this.pendingActionRepository = pendingActionRepository;
        this.messageRepository = messageRepository;
        this.auditService = auditService;
        this.agentTaskRepository = agentTaskRepository;
        this.agentTaskStepRepository = agentTaskStepRepository;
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

        syncAgentTaskStepsOnActionResolved(user, action, approve);

        return action;
    }

    private void syncAgentTaskStepsOnActionResolved(UserPrincipal user, PendingAction action, boolean approve) {
        if (agentTaskStepRepository == null || agentTaskRepository == null || action.getId() == null) {
            return;
        }
        List<AgentTaskStepEntity> linkedSteps = agentTaskStepRepository.findByPendingActionId(action.getId());
        if (linkedSteps.isEmpty()) {
            return;
        }
        Instant now = Instant.now();
        for (AgentTaskStepEntity step : linkedSteps) {
            if (!"WAITING_APPROVAL".equals(step.getStatus())) {
                continue;
            }
            AgentTaskEntity task = agentTaskRepository.findById(step.getTaskId()).orElse(null);
            if (task == null || "CANCELLED".equals(task.getStatus()) || "COMPLETED".equals(task.getStatus())) {
                continue;
            }

            if (approve) {
                step.setStatus("READY");
                step.setErrorMessage(null);
                step.setUpdatedAt(now);
                agentTaskStepRepository.save(step);

                if ("WAITING_APPROVAL".equals(task.getStatus()) || "PLANNING".equals(task.getStatus())) {
                    task.setStatus("RUNNING");
                    task.setUpdatedAt(now);
                    agentTaskRepository.save(task);
                }
                auditService.record(
                        user.userId(),
                        user.username(),
                        "AGENT_STEP_APPROVAL_GRANTED",
                        "SENSITIVE",
                        "taskId=" + task.getId()
                                + ", stepKey=" + step.getStepKey()
                                + ", pendingActionId=" + action.getId()
                );
            } else {
                step.setStatus("FAILED");
                step.setErrorMessage("用户拒绝敏感操作审批");
                step.setUpdatedAt(now);
                agentTaskStepRepository.save(step);

                List<AgentTaskStepEntity> allSteps = agentTaskStepRepository.findByTaskIdOrderByPriorityAscIdAsc(task.getId());
                boolean hasExecutable = allSteps.stream().anyMatch(s ->
                        "READY".equals(s.getStatus()) || "RUNNING".equals(s.getStatus())
                );
                boolean hasWaitingApproval = allSteps.stream().anyMatch(s ->
                        "WAITING_APPROVAL".equals(s.getStatus())
                );
                if (!"PAUSED".equals(task.getStatus())) {
                    if (hasExecutable) {
                        task.setStatus("RUNNING");
                    } else if (hasWaitingApproval) {
                        task.setStatus("WAITING_APPROVAL");
                    } else {
                        task.setStatus("FAILED");
                        String err = "用户拒绝敏感操作审批：" + step.getTitle();
                        task.setErrorMessage(err.length() > 500 ? err.substring(0, 500) : err);
                        task.setCompletedAt(now);
                    }
                    task.setUpdatedAt(now);
                    agentTaskRepository.save(task);
                }

                auditService.record(
                        user.userId(),
                        user.username(),
                        "AGENT_STEP_APPROVAL_REJECTED",
                        "SENSITIVE",
                        "taskId=" + task.getId()
                                + ", stepKey=" + step.getStepKey()
                                + ", pendingActionId=" + action.getId()
                                + ", taskStatus=" + task.getStatus()
                );
            }
        }
    }

    public List<AuditLog> listAuditLogs(Long userId) {
        return auditService.recentForUser(userId);
    }
}
