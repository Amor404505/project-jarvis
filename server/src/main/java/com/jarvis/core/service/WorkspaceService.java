package com.jarvis.core.service;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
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
import com.jarvis.core.smarthome.service.SmartHomeService;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.function.Supplier;

@Service
public class WorkspaceService {

    private final TodoItemRepository todoRepository;
    private final MemoryItemRepository memoryRepository;
    private final PendingActionRepository pendingActionRepository;
    private final ChatMessageRepository messageRepository;
    private final AuditService auditService;
    private final AgentTaskRepository agentTaskRepository;
    private final AgentTaskStepRepository agentTaskStepRepository;
    private SmartHomeService smartHomeService;
    private TransactionTemplate requiresNewTx;
    private final ObjectMapper workspaceObjectMapper = new ObjectMapper();

    @Autowired(required = false)
    public void setSmartHomeService(SmartHomeService smartHomeService) {
        this.smartHomeService = smartHomeService;
    }

    @Autowired(required = false)
    public void setTransactionManager(PlatformTransactionManager transactionManager) {
        if (transactionManager != null) {
            TransactionTemplate tpl = new TransactionTemplate(transactionManager);
            tpl.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
            this.requiresNewTx = tpl;
        }
    }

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

    public List<PendingAction> listPendingActions(UserPrincipal user) {
        Long familyId = user.effectiveFamilyId();
        inRequiresNewTx(() -> pendingActionRepository.markOverduePendingAsExpiredForFamily(
                familyId,
                Instant.now(),
                "审批请求已超过有效期自动过期"
        ));
        if ("ADMIN".equalsIgnoreCase(user.role())) {
            List<PendingAction> familyPending = pendingActionRepository.findByFamilyIdAndStatusOrderByCreatedAtDesc(familyId, "PENDING");
            Map<Long, PendingAction> visible = new LinkedHashMap<>();
            for (PendingAction pa : familyPending) {
                if (Objects.equals(pa.getUserId(), user.userId())
                        || "SMART_HOME_SENSITIVE_CONTROL".equals(pa.getActionType())) {
                    visible.put(pa.getId(), pa);
                }
            }
            return new ArrayList<>(visible.values());
        }
        return pendingActionRepository.findByUserIdAndStatusOrderByCreatedAtDesc(user.userId(), "PENDING");
    }

    public PendingAction resolveAction(UserPrincipal user, Long actionId, boolean approve) {
        PendingAction action = pendingActionRepository.findById(actionId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "待确认操作不存在"));
        if (!Objects.equals(action.getFamilyId(), user.effectiveFamilyId())) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "待确认操作不存在");
        }

        boolean isSmartHomeSensitive = "SMART_HOME_SENSITIVE_CONTROL".equals(action.getActionType());
        boolean isAdmin = "ADMIN".equalsIgnoreCase(user.role());
        boolean isOwner = Objects.equals(action.getUserId(), user.userId());

        if (isSmartHomeSensitive) {
            if (approve && !isAdmin) {
                auditService.record(
                        user.userId(),
                        user.username(),
                        "SENSITIVE_ACTION_APPROVE_DENIED",
                        "HIGH",
                        "越权尝试批准敏感家居审批 #" + action.getId() + "（role=" + user.role() + "）"
                );
                throw new ResponseStatusException(HttpStatus.FORBIDDEN, "高危智能家居设备审批仅限家庭管理员操作");
            }
            if (!approve && !isAdmin && !isOwner) {
                throw new ResponseStatusException(HttpStatus.FORBIDDEN, "仅管理员或发起人可拒绝该敏感操作");
            }
        } else if (!isOwner) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "待确认操作不存在");
        }

        if (!"PENDING".equals(action.getStatus())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "该操作已处理（当前状态：" + action.getStatus() + "）");
        }

        Instant now = Instant.now();
        if (action.getExpiresAt() != null && !action.getExpiresAt().isAfter(now)) {
            inRequiresNewTx(() -> pendingActionRepository.markExpiredIfPending(
                    action.getId(),
                    now,
                    "审批单已超过有效期，自动过期"
            ));
            auditService.record(
                    user.userId(),
                    user.username(),
                    "SENSITIVE_ACTION_EXPIRED",
                    "SENSITIVE",
                    action.getActionType() + " #" + action.getId() + " 已过期"
            );
            throw new ResponseStatusException(HttpStatus.GONE, "审批单已过期，请重新发起操作");
        }

        if (!approve) {
            int claimed = inRequiresNewTx(() -> pendingActionRepository.claimForRejection(
                    action.getId(),
                    user.userId(),
                    user.username(),
                    now,
                    "审批已拒绝"
            ));
            if (claimed == 0) {
                throw buildClaimFailureException(action.getId(), now);
            }
            PendingAction rejected = pendingActionRepository.findById(action.getId()).orElse(action);
            auditService.record(
                    user.userId(),
                    user.username(),
                    "SENSITIVE_ACTION_REJECTED",
                    "SENSITIVE",
                    rejected.getActionType() + ": " + rejected.getDescription()
            );
            saveConversationNotice(rejected, false);
            syncAgentTaskStepsOnActionResolved(user, rejected, false);
            return rejected;
        }

        if (isSmartHomeSensitive) {
            int claimed = inRequiresNewTx(() -> pendingActionRepository.claimForExecution(
                    action.getId(),
                    user.userId(),
                    user.username(),
                    now
            ));
            if (claimed == 0) {
                throw buildClaimFailureException(action.getId(), now);
            }

            try {
                if (smartHomeService == null) {
                    throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "智能家居服务暂不可用");
                }
                var updated = executeApprovedSmartHomeAction(user, action);
                PendingAction approved = inRequiresNewTx(() -> {
                    PendingAction current = pendingActionRepository.findById(action.getId()).orElse(action);
                    current.setStatus("APPROVED");
                    current.setResolvedAt(Instant.now());
                    current.setApprovedByUserId(user.userId());
                    current.setApprovedByUsername(user.username());
                    current.setExecutionResult("审批通过并已执行：" + updated.name());
                    return pendingActionRepository.save(current);
                });
                auditService.record(
                        user.userId(),
                        user.username(),
                        "SENSITIVE_ACTION_APPROVED",
                        "SENSITIVE",
                        approved.getActionType() + ": " + approved.getDescription()
                );
                saveConversationNotice(approved, true);
                syncAgentTaskStepsOnActionResolved(user, approved, true);
                return approved;
            } catch (Exception ex) {
                String errMsg = ex instanceof ResponseStatusException rse && rse.getReason() != null
                        ? rse.getReason()
                        : (ex.getMessage() != null ? ex.getMessage() : "未知执行错误");
                String resultText = "执行失败：" + errMsg;
                if (resultText.length() > 500) {
                    resultText = resultText.substring(0, 500);
                }
                final String finalResult = resultText;
                PendingAction failed = inRequiresNewTx(() -> {
                    PendingAction current = pendingActionRepository.findById(action.getId()).orElse(action);
                    current.setStatus("FAILED");
                    current.setResolvedAt(Instant.now());
                    current.setApprovedByUserId(user.userId());
                    current.setApprovedByUsername(user.username());
                    current.setExecutionResult(finalResult);
                    return pendingActionRepository.save(current);
                });
                auditService.record(
                        user.userId(),
                        user.username(),
                        "SENSITIVE_ACTION_EXECUTION_FAILED",
                        "HIGH",
                        failed.getActionType() + " #" + failed.getId() + " " + finalResult
                );
                syncAgentTaskStepsOnActionResolved(user, failed, false);
                if (ex instanceof ResponseStatusException rse) {
                    throw rse;
                }
                throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "敏感操作执行失败：" + errMsg, ex);
            }
        }

        int claimed = inRequiresNewTx(() -> pendingActionRepository.claimForDirectApproval(
                action.getId(),
                user.userId(),
                user.username(),
                now
        ));
        if (claimed == 0) {
            throw buildClaimFailureException(action.getId(), now);
        }
        PendingAction approved = pendingActionRepository.findById(action.getId()).orElse(action);
        auditService.record(
                user.userId(),
                user.username(),
                "SENSITIVE_ACTION_APPROVED",
                "SENSITIVE",
                approved.getActionType() + ": " + approved.getDescription()
        );
        saveConversationNotice(approved, true);
        syncAgentTaskStepsOnActionResolved(user, approved, true);
        return approved;
    }

    private ResponseStatusException buildClaimFailureException(Long actionId, Instant now) {
        PendingAction latest = pendingActionRepository.findById(actionId).orElse(null);
        if (latest == null) {
            return new ResponseStatusException(HttpStatus.NOT_FOUND, "待确认操作不存在");
        }
        if ("EXPIRED".equals(latest.getStatus())
                || ("PENDING".equals(latest.getStatus()) && latest.getExpiresAt() != null && !latest.getExpiresAt().isAfter(now))) {
            inRequiresNewTx(() -> pendingActionRepository.markExpiredIfPending(
                    latest.getId(),
                    now,
                    "审批单已超过有效期，自动过期"
            ));
            return new ResponseStatusException(HttpStatus.GONE, "审批单已过期，请重新发起操作");
        }
        return new ResponseStatusException(HttpStatus.CONFLICT, "该操作已被并发处理（当前状态：" + latest.getStatus() + "）");
    }

    private void saveConversationNotice(PendingAction action, boolean approve) {
        if (action.getConversationId() != null && action.getConversationId() > 0) {
            ChatMessage notice = new ChatMessage();
            notice.setConversationId(action.getConversationId());
            notice.setRole("assistant");
            notice.setProvider("system");
            notice.setModel("policy-guard");
            notice.setContent(approve
                    ? "已记录你的确认批准（" + action.getActionType() + "）：" + action.getDescription() + "。"
                    : "已取消敏感操作（" + action.getActionType() + "）：" + action.getDescription() + "。");
            messageRepository.save(notice);
        }
    }

    private <T> T inRequiresNewTx(Supplier<T> supplier) {
        if (requiresNewTx != null) {
            return requiresNewTx.execute(status -> supplier.get());
        }
        return supplier.get();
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

    @SuppressWarnings("unchecked")
    private com.jarvis.core.smarthome.dto.SmartHomeDtos.SmartHomeDeviceView executeApprovedSmartHomeAction(
            UserPrincipal user,
            PendingAction action
    ) throws Exception {
        if (action.getArgumentsJson() == null || action.getArgumentsJson().isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "敏感审批参数为空，无法执行");
        }
        Map<String, Object> args = workspaceObjectMapper.readValue(action.getArgumentsJson(), new TypeReference<>() {});
        String deviceKey = String.valueOf(args.getOrDefault("deviceKey", args.getOrDefault("device_key", ""))).trim();
        if (deviceKey.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "敏感审批缺少目标设备标识");
        }
        Object cmdObj = args.get("command");
        Map<String, Object> command = cmdObj instanceof Map<?, ?> map
                ? (Map<String, Object>) map
                : Map.of();
        return smartHomeService.executeApprovedSensitiveControl(user, deviceKey, command);
    }
}
