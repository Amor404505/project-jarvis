package com.jarvis.core.service;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.jarvis.core.dto.ApiDtos.AgentTaskCreateRequest;
import com.jarvis.core.dto.ApiDtos.AgentTaskStepView;
import com.jarvis.core.dto.ApiDtos.AgentTaskView;
import com.jarvis.core.dto.ApiDtos.LayeredMemoryUpsertRequest;
import com.jarvis.core.entity.AgentTaskEntity;
import com.jarvis.core.entity.AgentTaskStepEntity;
import com.jarvis.core.entity.Conversation;
import com.jarvis.core.entity.KnowledgeBaseEntity;
import com.jarvis.core.entity.PendingAction;
import com.jarvis.core.entity.TodoItem;
import com.jarvis.core.exception.AiErrorMessageResolver;
import com.jarvis.core.repository.AgentTaskRepository;
import com.jarvis.core.repository.AgentTaskStepRepository;
import com.jarvis.core.repository.ConversationRepository;
import com.jarvis.core.repository.KnowledgeBaseRepository;
import com.jarvis.core.repository.PendingActionRepository;
import com.jarvis.core.repository.TodoItemRepository;
import com.jarvis.core.security.UserPrincipal;
import com.jarvis.core.service.ModelRoutingService.ResolvedRoute;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.util.*;
import java.util.regex.Pattern;

@Service
public class AgentTaskService {

    private static final Set<String> ALLOWED_ENTRY_CHANNELS = Set.of("WEB_CHAT", "VOICE_WS", "API");
    private static final Set<String> SENSITIVE_SECRET_KEYS = Set.of(
            "api_key", "apikey", "api_secret", "secret", "secret_key", "client_secret",
            "password", "passwd", "token", "access_token", "refresh_token",
            "internal_token", "authorization", "private_key"
    );
    private static final Pattern BEARER_SECRET_PATTERN = Pattern.compile("(?i)Bearer\\s+[A-Za-z0-9._\\-+/=]{8,}");
    private static final Pattern SK_SECRET_PATTERN = Pattern.compile("sk-[A-Za-z0-9_\\-]{8,}");
    private static final Set<String> TRANSIENT_RESUME_PAYLOAD_KEYS = Set.of(
            "skipped_on_resume", "resumed_from_checkpoint"
    );
    private static final Set<String> ALLOWED_EXECUTION_MODES = Set.of("FAST", "DAG");
    private static final Set<String> ALLOWED_AGENT_ROLES = Set.of("PLANNER", "RESEARCHER", "EXECUTOR", "VERIFIER", "COORDINATOR");
    private static final Set<String> PAUSABLE_TASK_STATUSES = Set.of("PLANNING", "RUNNING", "WAITING_APPROVAL");
    private static final Set<String> TERMINAL_TASK_STATUSES = Set.of("COMPLETED", "FAILED", "CANCELLED");
    private static final Set<String> TERMINAL_STEP_STATUSES = Set.of("COMPLETED", "FAILED", "SKIPPED", "CANCELLED");
    private static final Set<String> ALLOWED_STEP_STATUSES = Set.of(
            "PENDING", "READY", "RUNNING", "WAITING_APPROVAL", "COMPLETED", "FAILED", "SKIPPED", "CANCELLED"
    );

    private final AgentTaskRepository agentTaskRepository;
    private final AgentTaskStepRepository agentTaskStepRepository;
    private final KnowledgeBaseRepository knowledgeBaseRepository;
    private final ConversationRepository conversationRepository;
    private final PendingActionRepository pendingActionRepository;
    private final ToolConfigService toolConfigService;
    private final ModelRoutingService modelRoutingService;
    private final AiClientService aiClientService;
    private final AuditService auditService;
    private final ObjectMapper objectMapper;
    private final TransactionTemplate transactionTemplate;
    private final TodoItemRepository todoItemRepository;
    private final LayeredMemoryService layeredMemoryService;

    public AgentTaskService(
            AgentTaskRepository agentTaskRepository,
            AgentTaskStepRepository agentTaskStepRepository,
            KnowledgeBaseRepository knowledgeBaseRepository,
            ConversationRepository conversationRepository,
            PendingActionRepository pendingActionRepository,
            ToolConfigService toolConfigService,
            ModelRoutingService modelRoutingService,
            AiClientService aiClientService,
            AuditService auditService,
            ObjectMapper objectMapper,
            TransactionTemplate transactionTemplate
    ) {
        this(
                agentTaskRepository,
                agentTaskStepRepository,
                knowledgeBaseRepository,
                conversationRepository,
                pendingActionRepository,
                toolConfigService,
                modelRoutingService,
                aiClientService,
                auditService,
                objectMapper,
                transactionTemplate,
                null,
                null
        );
    }

    @Autowired
    public AgentTaskService(
            AgentTaskRepository agentTaskRepository,
            AgentTaskStepRepository agentTaskStepRepository,
            KnowledgeBaseRepository knowledgeBaseRepository,
            ConversationRepository conversationRepository,
            PendingActionRepository pendingActionRepository,
            ToolConfigService toolConfigService,
            ModelRoutingService modelRoutingService,
            AiClientService aiClientService,
            AuditService auditService,
            ObjectMapper objectMapper,
            TransactionTemplate transactionTemplate,
            TodoItemRepository todoItemRepository,
            LayeredMemoryService layeredMemoryService
    ) {
        this.agentTaskRepository = agentTaskRepository;
        this.agentTaskStepRepository = agentTaskStepRepository;
        this.knowledgeBaseRepository = knowledgeBaseRepository;
        this.conversationRepository = conversationRepository;
        this.pendingActionRepository = pendingActionRepository;
        this.toolConfigService = toolConfigService;
        this.modelRoutingService = modelRoutingService;
        this.aiClientService = aiClientService;
        this.auditService = auditService;
        this.objectMapper = objectMapper;
        this.transactionTemplate = transactionTemplate;
        this.todoItemRepository = todoItemRepository;
        this.layeredMemoryService = layeredMemoryService;
    }

    public AgentTaskView createTask(UserPrincipal user, AgentTaskCreateRequest req) {
        String goal = req.goal() != null ? req.goal().trim() : "";
        if (goal.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "任务目标不能为空");
        }

        List<Long> validatedKbIds = validateOwnedKbIds(user.userId(), req.kbIds());
        if (req.conversationId() != null) {
            Conversation conv = conversationRepository.findById(req.conversationId())
                    .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "会话不存在"));
            if (!Objects.equals(conv.getUserId(), user.userId())) {
                throw new ResponseStatusException(HttpStatus.FORBIDDEN, "无权绑定其他用户的会话");
            }
        }

        String entryChannel = (req.entryChannel() == null || req.entryChannel().isBlank())
                ? "WEB_CHAT"
                : req.entryChannel().trim().toUpperCase(Locale.ROOT);
        if (!ALLOWED_ENTRY_CHANNELS.contains(entryChannel)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "不支持的入口渠道，仅支持 WEB_CHAT、VOICE_WS 或 API");
        }

        String requestedMode = null;
        if (req.executionMode() != null && !req.executionMode().isBlank()) {
            requestedMode = req.executionMode().trim().toUpperCase(Locale.ROOT);
            if (!ALLOWED_EXECUTION_MODES.contains(requestedMode)) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "不支持的执行模式，仅支持 FAST 或 DAG");
            }
        }

        int maxSteps = req.maxSteps() != null ? Math.max(1, Math.min(50, req.maxSteps())) : 12;
        int timeoutSeconds = req.timeoutSeconds() != null ? Math.max(10, Math.min(600, req.timeoutSeconds())) : 120;

        Map<String, Object> planPayload = new LinkedHashMap<>();
        planPayload.put("user_id", user.userId());
        planPayload.put("username", user.username());
        planPayload.put("user_role", user.role());
        planPayload.put("goal", goal);
        planPayload.put("entry_channel", entryChannel);
        planPayload.put("max_steps", maxSteps);
        planPayload.put("timeout_seconds", timeoutSeconds);
        planPayload.put("allowed_kb_ids", validatedKbIds);
        planPayload.put("tool_configs", toolConfigService.buildRuntimeToolConfigs());
        if (req.conversationId() != null) {
            planPayload.put("conversation_id", req.conversationId());
        }
        if (req.turnId() != null && !req.turnId().isBlank()) {
            planPayload.put("turn_id", truncate(req.turnId().trim(), 64));
        }
        if (requestedMode != null) {
            planPayload.put("execution_mode", requestedMode);
        }

        String sceneKey = (req.sceneKey() != null && !req.sceneKey().isBlank())
                ? req.sceneKey().trim().toLowerCase(Locale.ROOT)
                : "planning";
        planPayload.put("scene_key", sceneKey);

        if (modelRoutingService != null) {
            ResolvedRoute route = modelRoutingService.resolveSceneRoute(
                    user.userId(),
                    req.providerConfigId(),
                    req.provider(),
                    sceneKey
            );
            planPayload.put("scene_key", route.sceneKey());
            if (route.routeReason() != null && !route.routeReason().isBlank()) {
                planPayload.put("route_reason", route.routeReason());
            }
            if (route.maxRetries() != null) {
                planPayload.put("max_retries", route.maxRetries());
            }
            if (route.requireTools()) {
                planPayload.put("require_tools", true);
            }
            if (route.providerConfig() != null) {
                planPayload.put("provider_config", route.providerConfig());
                planPayload.put("provider", route.providerConfig().get("provider_code"));
                planPayload.put("model", route.providerConfig().get("model_name"));
            }
            if (route.fallbackProviderConfig() != null) {
                planPayload.put("fallback_provider_config", route.fallbackProviderConfig());
            }
        }
        if (req.provider() != null && !req.provider().isBlank()) {
            planPayload.put("provider", req.provider().trim());
        }
        if (req.model() != null && !req.model().isBlank()) {
            planPayload.put("model", req.model().trim());
        }

        Map<String, Object> planResp = aiClientService.agentPlan(planPayload);
        if (planResp == null) {
            planResp = Map.of();
        }

        String intentType = truncateNonBlank(
                readString(planResp.get("intent_type"), planResp.get("intentType")),
                "COMPLEX_DAG",
                32
        ).toUpperCase(Locale.ROOT);

        String resolvedMode = requestedMode != null
                ? requestedMode
                : truncateNonBlank(readString(planResp.get("execution_mode"), planResp.get("executionMode")), "DAG", 16)
                        .toUpperCase(Locale.ROOT);
        if (!ALLOWED_EXECUTION_MODES.contains(resolvedMode)) {
            resolvedMode = "DAG";
        }

        String summaryCandidate = readString(planResp.get("plan_summary"), planResp.get("planSummary"));
        if (summaryCandidate == null) {
            summaryCandidate = readString(planResp.get("final_summary"), planResp.get("summary"));
        }
        final String finalSummary = summaryCandidate;
        List<PlannedStepSpec> stepSpecs = parseAndValidatePlanSteps(planResp, goal, maxSteps);
        String planJson = safeToJson(planResp);
        String turnId = req.turnId() != null && !req.turnId().isBlank() ? truncate(req.turnId().trim(), 64) : null;

        final String finalExecutionMode = resolvedMode;
        final String finalIntentType = intentType;

        return transactionTemplate.execute(status -> {
            AgentTaskEntity task = new AgentTaskEntity();
            task.setUserId(user.userId());
            task.setConversationId(req.conversationId());
            task.setTurnId(turnId);
            task.setEntryChannel(entryChannel);
            task.setGoal(goal);
            task.setIntentType(finalIntentType);
            task.setExecutionMode(finalExecutionMode);
            task.setStatus("PLANNING");
            task.setMaxSteps(maxSteps);
            task.setTimeoutSeconds(timeoutSeconds);
            task.setPlanJson(planJson);
            task.setFinalSummary(finalSummary);
            task = agentTaskRepository.save(task);

            Long approvalConvId = req.conversationId();
            List<AgentTaskStepEntity> stepEntities = new ArrayList<>(stepSpecs.size());

            for (PlannedStepSpec spec : stepSpecs) {
                AgentTaskStepEntity step = new AgentTaskStepEntity();
                step.setTaskId(task.getId());
                step.setStepKey(spec.stepKey());
                step.setTitle(spec.title());
                step.setAgentRole(spec.agentRole());
                step.setPriority(spec.priority());
                step.setDependsOnJson(safeToJsonArray(spec.dependsOn()));
                step.setConflictKey(spec.conflictKey());
                step.setModelPolicyKey(spec.modelPolicyKey());
                step.setAssignedProviderCode(spec.assignedProviderCode());
                step.setAssignedModelName(spec.assignedModelName());
                step.setRequiresApproval(spec.requiresApproval());
                step.setMaxAttempts(spec.maxAttempts());
                step.setTimeoutSeconds(spec.timeoutSeconds());
                step.setInputJson(spec.inputJson());

                if (!spec.dependsOn().isEmpty()) {
                    step.setStatus("PENDING");
                } else if (spec.requiresApproval()) {
                    if (approvalConvId == null) {
                        Conversation conv = new Conversation();
                        conv.setUserId(user.userId());
                        conv.setTitle(truncate("[Agent] " + goal, 64));
                        conv = conversationRepository.save(conv);
                        approvalConvId = conv.getId();
                    }
                    PendingAction action = createPendingActionForStep(user, task, approvalConvId, spec);
                    step.setPendingActionId(action.getId());
                    step.setStatus("WAITING_APPROVAL");
                } else {
                    step.setStatus("READY");
                }
                stepEntities.add(step);
            }

            List<AgentTaskStepEntity> savedSteps = agentTaskStepRepository.saveAll(stepEntities);

            boolean hasReady = savedSteps.stream().anyMatch(s -> "READY".equals(s.getStatus()));
            boolean hasWaitingApproval = savedSteps.stream().anyMatch(s -> "WAITING_APPROVAL".equals(s.getStatus()));
            if (hasReady) {
                task.setStatus("RUNNING");
            } else if (hasWaitingApproval) {
                task.setStatus("WAITING_APPROVAL");
            } else {
                task.setStatus("PLANNING");
            }
            task.setUpdatedAt(Instant.now());
            AgentTaskEntity savedTask = agentTaskRepository.save(task);

            auditService.record(
                    user.userId(),
                    user.username(),
                    "AGENT_TASK_CREATE",
                    "LOW",
                    "taskId=" + savedTask.getId()
                            + ", mode=" + savedTask.getExecutionMode()
                            + ", status=" + savedTask.getStatus()
                            + ", steps=" + savedSteps.size()
            );

            return toTaskView(savedTask, savedSteps);
        });
    }

    @Transactional(readOnly = true)
    public List<AgentTaskView> listTasks(UserPrincipal user) {
        List<AgentTaskEntity> tasks = agentTaskRepository.findByUserIdOrderByCreatedAtDescIdDesc(user.userId());
        List<AgentTaskView> views = new ArrayList<>(tasks.size());
        for (AgentTaskEntity task : tasks) {
            List<AgentTaskStepEntity> steps = agentTaskStepRepository.findByTaskIdOrderByPriorityAscIdAsc(task.getId());
            views.add(toTaskView(task, steps));
        }
        return views;
    }

    @Transactional(readOnly = true)
    public AgentTaskView getTask(UserPrincipal user, Long taskId) {
        AgentTaskEntity task = loadOwnedTaskOrThrow(user.userId(), taskId);
        List<AgentTaskStepEntity> steps = agentTaskStepRepository.findByTaskIdOrderByPriorityAscIdAsc(task.getId());
        return toTaskView(task, steps);
    }

    @Transactional
    public AgentTaskView pauseTask(UserPrincipal user, Long taskId) {
        AgentTaskEntity task = loadOwnedTaskOrThrow(user.userId(), taskId);
        String prevStatus = task.getStatus();
        if (!PAUSABLE_TASK_STATUSES.contains(prevStatus)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "当前任务状态为 " + prevStatus + "，不允许暂停");
        }
        task.setStatus("PAUSED");
        task.setUpdatedAt(Instant.now());
        AgentTaskEntity saved = agentTaskRepository.save(task);

        auditService.record(
                user.userId(),
                user.username(),
                "AGENT_TASK_PAUSE",
                "LOW",
                "taskId=" + saved.getId() + ", prevStatus=" + prevStatus
        );
        List<AgentTaskStepEntity> steps = agentTaskStepRepository.findByTaskIdOrderByPriorityAscIdAsc(saved.getId());
        return toTaskView(saved, steps);
    }

    @Transactional
    public AgentTaskView resumeTask(UserPrincipal user, Long taskId) {
        AgentTaskEntity task = loadOwnedTaskOrThrow(user.userId(), taskId);
        if (!"PAUSED".equals(task.getStatus())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "仅已暂停（PAUSED）状态的任务可执行恢复操作");
        }
        List<AgentTaskStepEntity> steps = agentTaskStepRepository.findByTaskIdOrderByPriorityAscIdAsc(task.getId());
        boolean stepsDirty = false;
        for (AgentTaskStepEntity step : steps) {
            if ("WAITING_APPROVAL".equals(step.getStatus()) && step.getPendingActionId() != null) {
                PendingAction action = pendingActionRepository.findById(step.getPendingActionId()).orElse(null);
                if (action != null && "APPROVED".equals(action.getStatus())) {
                    step.setStatus("READY");
                    step.setErrorMessage(null);
                    step.setUpdatedAt(Instant.now());
                    stepsDirty = true;
                } else if (action != null && "REJECTED".equals(action.getStatus())) {
                    step.setStatus("FAILED");
                    step.setErrorMessage("用户拒绝敏感操作审批");
                    step.setUpdatedAt(Instant.now());
                    stepsDirty = true;
                }
            }
        }
        if (stepsDirty) {
            steps = agentTaskStepRepository.saveAll(steps);
        }

        boolean hasWaitingApproval = steps.stream().anyMatch(s -> "WAITING_APPROVAL".equals(s.getStatus()));
        boolean hasExecutableOrPending = steps.stream().anyMatch(s ->
                "READY".equals(s.getStatus()) || "RUNNING".equals(s.getStatus()) || "PENDING".equals(s.getStatus())
        );
        boolean allFinished = !steps.isEmpty() && steps.stream().allMatch(s ->
                "COMPLETED".equals(s.getStatus()) || "SKIPPED".equals(s.getStatus())
        );

        if (hasWaitingApproval) {
            task.setStatus("WAITING_APPROVAL");
        } else if (hasExecutableOrPending) {
            task.setStatus("RUNNING");
        } else if (allFinished) {
            task.setStatus("COMPLETED");
            task.setCompletedAt(Instant.now());
        } else {
            task.setStatus("FAILED");
            if (task.getErrorMessage() == null || task.getErrorMessage().isBlank()) {
                task.setErrorMessage("任务无可执行步骤，恢复后转入失败状态");
            }
            task.setCompletedAt(Instant.now());
        }
        task.setUpdatedAt(Instant.now());
        AgentTaskEntity saved = agentTaskRepository.save(task);

        auditService.record(
                user.userId(),
                user.username(),
                "AGENT_TASK_RESUME",
                "LOW",
                "taskId=" + saved.getId() + ", resumedStatus=" + saved.getStatus()
        );
        return toTaskView(saved, steps);
    }

    @Transactional
    public AgentTaskView cancelTask(UserPrincipal user, Long taskId) {
        AgentTaskEntity task = loadOwnedTaskOrThrow(user.userId(), taskId);
        if (TERMINAL_TASK_STATUSES.contains(task.getStatus())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "当前任务已处于终态（" + task.getStatus() + "），无法取消");
        }

        Instant now = Instant.now();
        List<AgentTaskStepEntity> steps = agentTaskStepRepository.findByTaskIdOrderByPriorityAscIdAsc(task.getId());
        for (AgentTaskStepEntity step : steps) {
            if (!TERMINAL_STEP_STATUSES.contains(step.getStatus())) {
                step.setStatus("CANCELLED");
                step.setUpdatedAt(now);
                if (step.getPendingActionId() != null) {
                    pendingActionRepository.findById(step.getPendingActionId()).ifPresent(action -> {
                        if ("PENDING".equals(action.getStatus())) {
                            action.setStatus("CANCELLED");
                            action.setResolvedAt(now);
                            pendingActionRepository.save(action);
                        }
                    });
                }
            }
        }
        steps = agentTaskStepRepository.saveAll(steps);

        task.setStatus("CANCELLED");
        task.setCompletedAt(now);
        task.setUpdatedAt(now);
        AgentTaskEntity saved = agentTaskRepository.save(task);

        auditService.record(
                user.userId(),
                user.username(),
                "AGENT_TASK_CANCEL",
                "LOW",
                "taskId=" + saved.getId()
        );
        return toTaskView(saved, steps);
    }

    @Transactional
    public AgentTaskView retryStep(UserPrincipal user, Long taskId, String stepKey) {
        AgentTaskEntity task = loadOwnedTaskOrThrow(user.userId(), taskId);
        if ("CANCELLED".equals(task.getStatus()) || "COMPLETED".equals(task.getStatus())) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "任务已" + ("CANCELLED".equals(task.getStatus()) ? "取消" : "完成") + "，禁止重试步骤"
            );
        }

        String normalizedKey = stepKey != null ? stepKey.trim() : "";
        if (normalizedKey.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "步骤标识不能为空");
        }
        AgentTaskStepEntity step = agentTaskStepRepository.findByTaskIdAndStepKey(task.getId(), normalizedKey)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "任务步骤不存在"));

        if (!"FAILED".equals(step.getStatus())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "仅失败（FAILED）状态的步骤允许重试");
        }
        if (step.getAttemptCount() >= step.getMaxAttempts()) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "步骤 " + step.getStepKey() + " 已达到最大尝试次数（" + step.getMaxAttempts() + "）"
            );
        }

        Instant now = Instant.now();
        step.setAttemptCount(step.getAttemptCount() + 1);
        step.setErrorMessage(null);
        step.setUpdatedAt(now);

        if (step.isRequiresApproval()) {
            Long convId = task.getConversationId();
            if (convId == null) {
                Conversation conv = new Conversation();
                conv.setUserId(user.userId());
                conv.setTitle(truncate("[Agent] " + task.getGoal(), 64));
                conv = conversationRepository.save(conv);
                convId = conv.getId();
                task.setConversationId(convId);
            }
            PendingAction freshAction = createPendingActionForStepEntity(user, task, convId, step);
            step.setPendingActionId(freshAction.getId());
            step.setStatus("WAITING_APPROVAL");
        } else {
            step.setStatus("READY");
        }
        agentTaskStepRepository.save(step);

        List<AgentTaskStepEntity> steps = agentTaskStepRepository.findByTaskIdOrderByPriorityAscIdAsc(task.getId());
        boolean hasWaitingApproval = steps.stream().anyMatch(s -> "WAITING_APPROVAL".equals(s.getStatus()));
        boolean hasReadyOrRunning = steps.stream().anyMatch(s -> "READY".equals(s.getStatus()) || "RUNNING".equals(s.getStatus()));
        if (hasWaitingApproval && !hasReadyOrRunning) {
            task.setStatus("WAITING_APPROVAL");
            task.setErrorMessage(null);
            task.setCompletedAt(null);
            task.setUpdatedAt(now);
            task = agentTaskRepository.save(task);
        } else if ("FAILED".equals(task.getStatus()) || "PLANNING".equals(task.getStatus())) {
            task.setStatus("RUNNING");
            task.setErrorMessage(null);
            task.setCompletedAt(null);
            task.setUpdatedAt(now);
            task = agentTaskRepository.save(task);
        } else if ("WAITING_APPROVAL".equals(task.getStatus()) && !hasWaitingApproval) {
            task.setStatus("RUNNING");
            task.setUpdatedAt(now);
            task = agentTaskRepository.save(task);
        }

        auditService.record(
                user.userId(),
                user.username(),
                "AGENT_STEP_RETRY",
                "LOW",
                "taskId=" + task.getId() + ", stepKey=" + step.getStepKey() + ", attemptCount=" + step.getAttemptCount()
                        + (step.isRequiresApproval() ? " [重新发起审批]" : "")
        );
        return toTaskView(task, steps);
    }

    public AgentTaskView executeTask(UserPrincipal user, Long taskId, List<Long> kbIds) {
        List<Long> validatedKbIds = validateOwnedKbIds(user.userId(), kbIds);
        Map<String, String> kbNames = resolveKbNames(validatedKbIds);

        ExecutePrep prep = transactionTemplate.execute(status -> prepareExecution(user, taskId, validatedKbIds, kbNames));
        if (prep == null) {
            throw new ResponseStatusException(HttpStatus.INTERNAL_SERVER_ERROR, "初始化任务执行上下文失败");
        }
        if (prep.immediateView() != null) {
            return prep.immediateView();
        }

        long startNanos = System.nanoTime();
        Map<String, Object> runResp;
        try {
            runResp = aiClientService.agentRunDag(prep.payload());
        } catch (Exception ex) {
            int latencyMs = elapsedMs(startNanos);
            recordTaskExecutionErrorUsage(user.userId(), prep.conversationId(), taskId, prep.payload(), latencyMs, ex);
            throw ex;
        }
        int measuredLatencyMs = elapsedMs(startNanos);
        Map<String, Object> safeResp = runResp != null ? runResp : Map.of();

        return transactionTemplate.execute(status ->
                finalizeExecution(user, taskId, safeResp, prep.payload(), measuredLatencyMs)
        );
    }

    private ExecutePrep prepareExecution(
            UserPrincipal user,
            Long taskId,
            List<Long> validatedKbIds,
            Map<String, String> kbNames
    ) {
        AgentTaskEntity task = loadOwnedTaskOrThrow(user.userId(), taskId);
        String taskStatus = task.getStatus();
        if ("CANCELLED".equals(taskStatus)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "任务已取消，禁止执行");
        }
        if ("PAUSED".equals(taskStatus)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "任务已暂停，请先恢复后再执行");
        }

        List<AgentTaskStepEntity> steps = agentTaskStepRepository.findByTaskIdOrderByPriorityAscIdAsc(task.getId());
        if ("COMPLETED".equals(taskStatus)) {
            return new ExecutePrep(toTaskView(task, steps), task.getConversationId(), null);
        }

        Instant now = Instant.now();
        boolean stepsDirty = false;
        Map<String, Boolean> stepApprovedMap = new LinkedHashMap<>();

        for (AgentTaskStepEntity step : steps) {
            boolean approved = false;
            if (step.getPendingActionId() != null) {
                PendingAction action = pendingActionRepository.findById(step.getPendingActionId()).orElse(null);
                if (action != null) {
                    if ("APPROVED".equals(action.getStatus())) {
                        approved = true;
                        if ("WAITING_APPROVAL".equals(step.getStatus())) {
                            step.setStatus("READY");
                            step.setErrorMessage(null);
                            step.setUpdatedAt(now);
                            stepsDirty = true;
                        }
                    } else if ("REJECTED".equals(action.getStatus()) || "CANCELLED".equals(action.getStatus())) {
                        if ("WAITING_APPROVAL".equals(step.getStatus())) {
                            step.setStatus("FAILED");
                            step.setErrorMessage("用户拒绝敏感操作审批");
                            step.setUpdatedAt(now);
                            stepsDirty = true;
                        }
                    }
                }
            }
            stepApprovedMap.put(step.getStepKey(), approved);
        }

        if (stepsDirty) {
            steps = agentTaskStepRepository.saveAll(steps);
        }

        boolean hasWaitingApproval = steps.stream().anyMatch(s -> "WAITING_APPROVAL".equals(s.getStatus()));
        boolean hasReady = steps.stream().anyMatch(s -> "READY".equals(s.getStatus()) || "RUNNING".equals(s.getStatus()));
        boolean hasPending = steps.stream().anyMatch(s -> "PENDING".equals(s.getStatus()));
        boolean allFinished = !steps.isEmpty() && steps.stream().allMatch(s ->
                "COMPLETED".equals(s.getStatus()) || "SKIPPED".equals(s.getStatus())
        );

        if (hasWaitingApproval && !hasReady) {
            task.setStatus("WAITING_APPROVAL");
            task.setUpdatedAt(now);
            agentTaskRepository.save(task);
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "任务存在待人工审批的步骤，请先完成审批后再继续执行"
            );
        }

        if (!hasReady && !hasPending) {
            if (allFinished) {
                task.setStatus("COMPLETED");
                if (task.getCompletedAt() == null) {
                    task.setCompletedAt(now);
                }
                task.setUpdatedAt(now);
                AgentTaskEntity saved = agentTaskRepository.save(task);
                if (layeredMemoryService != null) {
                    layeredMemoryService.archiveTaskWorkingMemories(user.userId(), saved.getId());
                }
                return new ExecutePrep(toTaskView(saved, steps), saved.getConversationId(), null);
            }
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "当前任务没有可执行的步骤，请先重试失败步骤或检查任务状态"
            );
        }

        task.setStatus("RUNNING");
        task.setErrorMessage(null);
        task.setCompletedAt(null);
        task.setUpdatedAt(now);
        AgentTaskEntity savedTask = agentTaskRepository.save(task);

        Map<String, Object> payload = buildRunDagPayload(
                user,
                savedTask,
                steps,
                stepApprovedMap,
                validatedKbIds,
                kbNames
        );
        return new ExecutePrep(null, savedTask.getConversationId(), payload);
    }

    private Map<String, Object> buildRunDagPayload(
            UserPrincipal user,
            AgentTaskEntity task,
            List<AgentTaskStepEntity> steps,
            Map<String, Boolean> stepApprovedMap,
            List<Long> validatedKbIds,
            Map<String, String> kbNames
    ) {
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("task_id", task.getId());
        payload.put("user_id", user.userId());
        payload.put("username", user.username());
        payload.put("user_role", user.role());
        payload.put("goal", task.getGoal());
        payload.put("intent_type", task.getIntentType());
        payload.put("execution_mode", task.getExecutionMode());
        payload.put("entry_channel", task.getEntryChannel());
        payload.put("max_steps", task.getMaxSteps());
        payload.put("timeout_seconds", task.getTimeoutSeconds());
        if (task.getConversationId() != null) {
            payload.put("conversation_id", task.getConversationId());
        }
        if (task.getTurnId() != null && !task.getTurnId().isBlank()) {
            payload.put("turn_id", task.getTurnId());
        }
        payload.put("allowed_kb_ids", validatedKbIds);
        payload.put("kb_names", kbNames);
        payload.put("tool_configs", toolConfigService.buildRuntimeToolConfigs());
        payload.put(
                "layered_memories",
                layeredMemoryService != null
                        ? layeredMemoryService.loadPromptLayeredMemories(user.userId(), task.getConversationId(), task.getId())
                        : Map.of()
        );
        payload.put("todos", buildUserTodos(user.userId()));
        payload.put("project_tasks_summary", buildProjectTasksSummary(user.userId()));

        if (modelRoutingService != null) {
            ResolvedRoute defaultRoute = modelRoutingService.resolveSceneRoute(user.userId(), null, null, "planning");
            payload.put("scene_key", defaultRoute.sceneKey());
            if (defaultRoute.routeReason() != null && !defaultRoute.routeReason().isBlank()) {
                payload.put("route_reason", defaultRoute.routeReason());
            }
            if (defaultRoute.providerConfig() != null) {
                payload.put("provider_config", defaultRoute.providerConfig());
            }
            if (defaultRoute.fallbackProviderConfig() != null) {
                payload.put("fallback_provider_config", defaultRoute.fallbackProviderConfig());
            }
        }

        List<Map<String, Object>> stepPayloads = new ArrayList<>(steps.size());
        Map<String, Map<String, Object>> roleModelConfigs = new LinkedHashMap<>();

        for (AgentTaskStepEntity step : steps) {
            Map<String, Object> stepMap = new LinkedHashMap<>();
            stepMap.put("step_key", step.getStepKey());
            stepMap.put("title", step.getTitle());
            stepMap.put("agent_role", step.getAgentRole());
            stepMap.put("priority", step.getPriority());
            stepMap.put("depends_on", parseDependsOnJson(step.getDependsOnJson()));
            if (step.getConflictKey() != null) {
                stepMap.put("conflict_key", step.getConflictKey());
            }
            String policyKey = resolveStepPolicyKey(step);
            stepMap.put("model_policy_key", policyKey);
            stepMap.put("requires_approval", step.isRequiresApproval());
            stepMap.put("approved", Boolean.TRUE.equals(stepApprovedMap.get(step.getStepKey())));
            stepMap.put("status", step.getStatus());
            int baseAttemptCount = ("READY".equals(step.getStatus()) && step.getAttemptCount() > 0)
                    ? step.getAttemptCount() - 1
                    : step.getAttemptCount();
            stepMap.put("attempt_count", baseAttemptCount);
            stepMap.put("max_attempts", step.getMaxAttempts());
            stepMap.put("timeout_seconds", step.getTimeoutSeconds());
            stepMap.put("input_payload", parseJsonObjectMap(step.getInputJson()));
            if (step.getOutputJson() != null && !step.getOutputJson().isBlank()) {
                stepMap.put("output_json", step.getOutputJson());
                populateStepCheckpointOutputs(step.getOutputJson(), stepMap);
            }
            if (step.getErrorMessage() != null && !step.getErrorMessage().isBlank()) {
                stepMap.put("error_message", step.getErrorMessage());
            }

            if (modelRoutingService != null) {
                ResolvedRoute stepRoute = modelRoutingService.resolveSceneRoute(user.userId(), null, null, policyKey);
                stepMap.put("scene_key", stepRoute.sceneKey());
                if (stepRoute.routeReason() != null && !stepRoute.routeReason().isBlank()) {
                    stepMap.put("route_reason", stepRoute.routeReason());
                }
                if (stepRoute.maxRetries() != null) {
                    stepMap.put("max_retries", stepRoute.maxRetries());
                }
                if (stepRoute.requireTools()) {
                    stepMap.put("require_tools", true);
                }
                if (stepRoute.providerConfig() != null) {
                    stepMap.put("provider_config", stepRoute.providerConfig());
                }
                if (stepRoute.fallbackProviderConfig() != null) {
                    stepMap.put("fallback_provider_config", stepRoute.fallbackProviderConfig());
                }

                roleModelConfigs.computeIfAbsent(step.getAgentRole(), k -> {
                    Map<String, Object> roleCfg = new LinkedHashMap<>();
                    roleCfg.put("scene_key", stepRoute.sceneKey());
                    if (stepRoute.routeReason() != null && !stepRoute.routeReason().isBlank()) {
                        roleCfg.put("route_reason", stepRoute.routeReason());
                    }
                    if (stepRoute.maxRetries() != null) {
                        roleCfg.put("max_retries", stepRoute.maxRetries());
                    }
                    if (stepRoute.requireTools()) {
                        roleCfg.put("require_tools", true);
                    }
                    if (stepRoute.providerConfig() != null) {
                        roleCfg.put("provider_config", stepRoute.providerConfig());
                    }
                    if (stepRoute.fallbackProviderConfig() != null) {
                        roleCfg.put("fallback_provider_config", stepRoute.fallbackProviderConfig());
                    }
                    return roleCfg;
                });
            }

            stepPayloads.add(stepMap);
        }

        payload.put("steps", stepPayloads);
        if (!roleModelConfigs.isEmpty()) {
            payload.put("role_model_configs", roleModelConfigs);
        }
        return payload;
    }

    private AgentTaskView finalizeExecution(
            UserPrincipal user,
            Long taskId,
            Map<String, Object> runResp,
            Map<String, Object> requestPayload,
            int measuredLatencyMs
    ) {
        AgentTaskEntity task = loadOwnedTaskOrThrow(user.userId(), taskId);
        List<AgentTaskStepEntity> steps = agentTaskStepRepository.findByTaskIdOrderByPriorityAscIdAsc(task.getId());
        Map<String, AgentTaskStepEntity> stepByKey = new LinkedHashMap<>();
        for (AgentTaskStepEntity step : steps) {
            stepByKey.put(step.getStepKey(), step);
        }

        Instant now = Instant.now();
        List<Map<?, ?>> rawStepResults = extractMapList(runResp.get("step_results"), runResp.get("steps"));
        Set<String> executedStepKeys = new LinkedHashSet<>();

        for (Map<?, ?> item : rawStepResults) {
            String stepKey = readString(item.get("step_key"), item.get("stepKey"));
            if (stepKey == null) {
                continue;
            }
            AgentTaskStepEntity step = stepByKey.get(stepKey);
            if (step == null) {
                continue;
            }
            boolean resumedFromCheckpoint = isResumedCheckpointStep(item);
            if (!resumedFromCheckpoint) {
                executedStepKeys.add(stepKey);
            }

            String rawStatus = readString(item.get("status"), null);
            if (rawStatus != null) {
                String normalizedStatus = rawStatus.trim().toUpperCase(Locale.ROOT);
                if (ALLOWED_STEP_STATUSES.contains(normalizedStatus)) {
                    step.setStatus(normalizedStatus);
                }
            }

            int parsedAttempt = parseInt(item.get("attempt_count"), item.get("attemptCount"), -1);
            if (parsedAttempt >= 0) {
                step.setAttemptCount(parsedAttempt);
            } else if ("COMPLETED".equals(step.getStatus()) || "FAILED".equals(step.getStatus())) {
                step.setAttemptCount(Math.max(1, step.getAttemptCount()));
            }

            String assignedProvider = truncateNullable(
                    readString(
                            item.get("assigned_provider"),
                            readString(
                                    item.get("assigned_provider_code"),
                                    readString(item.get("assignedProviderCode"), item.get("provider"))
                            )
                    ),
                    32
            );
            if (assignedProvider != null && (!resumedFromCheckpoint
                    || step.getAssignedProviderCode() == null || step.getAssignedProviderCode().isBlank())) {
                step.setAssignedProviderCode(assignedProvider);
            }

            String assignedModel = truncateNullable(
                    readString(
                            item.get("assigned_model"),
                            readString(
                                    item.get("assigned_model_name"),
                                    readString(item.get("assignedModelName"), item.get("model"))
                            )
                    ),
                    96
            );
            if (assignedModel != null && (!resumedFromCheckpoint
                    || step.getAssignedModelName() == null || step.getAssignedModelName().isBlank())) {
                step.setAssignedModelName(assignedModel);
            }

            String outputJson = resolveOutputJson(item);
            if (outputJson != null && (!resumedFromCheckpoint
                    || step.getOutputJson() == null || step.getOutputJson().isBlank())) {
                step.setOutputJson(outputJson);
            }

            String rawStepErr = readString(item.get("error_message"), item.get("errorMessage"));
            String stepErr = truncateNullable(scrubPayloadSecrets(rawStepErr, requestPayload), 500);
            if ("FAILED".equals(step.getStatus())) {
                step.setErrorMessage(stepErr != null ? stepErr : "步骤执行失败");
            } else if ("COMPLETED".equals(step.getStatus())) {
                step.setErrorMessage(null);
            } else if (stepErr != null) {
                step.setErrorMessage(stepErr);
            }

            if (parseBoolean(item.get("requires_approval"), item.get("requiresApproval"), false)) {
                step.setRequiresApproval(true);
            }
            step.setUpdatedAt(now);
        }

        List<Map<?, ?>> rawConfirmations = extractMapList(
                runResp.get("pending_confirmations"),
                runResp.get("pendingConfirmations")
        );
        Set<String> handledApprovalStepKeys = new LinkedHashSet<>();
        for (Map<?, ?> pc : rawConfirmations) {
            String stepKey = extractConfirmationStepKey(pc);
            if (stepKey != null && handledApprovalStepKeys.contains(stepKey)) {
                continue;
            }
            AgentTaskStepEntity linkedStep = stepKey != null ? stepByKey.get(stepKey) : null;
            if (linkedStep != null && linkedStep.getPendingActionId() != null) {
                PendingAction existing = pendingActionRepository.findById(linkedStep.getPendingActionId()).orElse(null);
                if (existing != null && "PENDING".equals(existing.getStatus())) {
                    linkedStep.setStatus("WAITING_APPROVAL");
                    linkedStep.setUpdatedAt(now);
                    handledApprovalStepKeys.add(stepKey);
                    continue;
                }
            }

            Long convId = ensureTaskConversationId(user, task);
            PendingAction savedAction = createPendingActionFromRunResult(user, task, convId, linkedStep, pc);
            if (linkedStep != null) {
                linkedStep.setPendingActionId(savedAction.getId());
                linkedStep.setRequiresApproval(true);
                linkedStep.setStatus("WAITING_APPROVAL");
                linkedStep.setUpdatedAt(now);
                handledApprovalStepKeys.add(linkedStep.getStepKey());
            } else if (stepKey != null) {
                handledApprovalStepKeys.add(stepKey);
            }
        }

        for (AgentTaskStepEntity step : steps) {
            if ("WAITING_APPROVAL".equals(step.getStatus())) {
                boolean needsFreshAction = step.getPendingActionId() == null;
                if (!needsFreshAction) {
                    PendingAction existing = pendingActionRepository.findById(step.getPendingActionId()).orElse(null);
                    needsFreshAction = (existing == null || !"PENDING".equals(existing.getStatus()));
                }
                if (needsFreshAction) {
                    Long convId = ensureTaskConversationId(user, task);
                    PendingAction action = createPendingActionForStepEntity(user, task, convId, step);
                    step.setPendingActionId(action.getId());
                    step.setRequiresApproval(true);
                    step.setUpdatedAt(now);
                }
            }
        }

        steps = agentTaskStepRepository.saveAll(steps);

        boolean anyWaiting = steps.stream().anyMatch(s -> "WAITING_APPROVAL".equals(s.getStatus()));
        boolean anyFailed = steps.stream().anyMatch(s -> "FAILED".equals(s.getStatus()));
        boolean anyPendingOrReady = steps.stream().anyMatch(s ->
                "READY".equals(s.getStatus()) || "PENDING".equals(s.getStatus()) || "RUNNING".equals(s.getStatus())
        );
        boolean allFinished = !steps.isEmpty() && steps.stream().allMatch(s ->
                "COMPLETED".equals(s.getStatus()) || "SKIPPED".equals(s.getStatus())
        );

        String respStatus = readString(runResp.get("status"), null);
        String newTaskStatus;
        if (anyWaiting) {
            newTaskStatus = "WAITING_APPROVAL";
        } else if (allFinished) {
            newTaskStatus = "COMPLETED";
        } else if (anyFailed && !anyPendingOrReady) {
            newTaskStatus = "FAILED";
        } else if ("COMPLETED".equalsIgnoreCase(respStatus) && !anyFailed) {
            newTaskStatus = "COMPLETED";
        } else if ("FAILED".equalsIgnoreCase(respStatus)) {
            newTaskStatus = "FAILED";
        } else if ("WAITING_APPROVAL".equalsIgnoreCase(respStatus)) {
            newTaskStatus = "WAITING_APPROVAL";
        } else {
            newTaskStatus = "RUNNING";
        }

        task.setStatus(newTaskStatus);
        String respSummary = readString(runResp.get("final_summary"), runResp.get("finalSummary"));
        if (respSummary != null) {
            task.setFinalSummary(respSummary);
        }
        String respError = scrubPayloadSecrets(readString(runResp.get("error_message"), runResp.get("errorMessage")), requestPayload);
        if ("FAILED".equals(newTaskStatus)) {
            String fallbackErr = respError != null ? respError : scrubPayloadSecrets(findFirstFailedStepError(steps), requestPayload);
            task.setErrorMessage(truncateNullable(fallbackErr != null ? fallbackErr : "任务执行失败", 500));
            task.setCompletedAt(now);
        } else if ("COMPLETED".equals(newTaskStatus)) {
            task.setErrorMessage(null);
            task.setCompletedAt(now);
        } else {
            task.setCompletedAt(null);
        }
        task.setUpdatedAt(now);
        AgentTaskEntity savedTask = agentTaskRepository.save(task);

        recordExecutionUsageLogs(user.userId(), savedTask, steps, rawStepResults, runResp, requestPayload, measuredLatencyMs);
        persistTaskMemoriesOnExecution(user, savedTask, steps, runResp, executedStepKeys);

        auditService.record(
                user.userId(),
                user.username(),
                "AGENT_TASK_EXECUTE",
                "LOW",
                "taskId=" + savedTask.getId()
                        + ", status=" + savedTask.getStatus()
                        + ", executedSteps=" + executedStepKeys.size()
        );

        return toTaskView(savedTask, steps);
    }

    private PendingAction createPendingActionForStepEntity(
            UserPrincipal user,
            AgentTaskEntity task,
            Long conversationId,
            AgentTaskStepEntity step
    ) {
        Map<String, Object> inputMap = parseJsonObjectMap(step.getInputJson());
        PlannedStepSpec spec = new PlannedStepSpec(
                step.getStepKey(),
                step.getTitle(),
                step.getAgentRole(),
                step.getPriority(),
                parseDependsOnJson(step.getDependsOnJson()),
                step.getConflictKey(),
                step.getModelPolicyKey(),
                step.getAssignedProviderCode(),
                step.getAssignedModelName(),
                step.isRequiresApproval(),
                step.getMaxAttempts(),
                step.getTimeoutSeconds(),
                step.getInputJson(),
                inputMap
        );
        return createPendingActionForStep(user, task, conversationId, spec);
    }

    private Map<String, Object> parseJsonObjectMap(String json) {
        if (json == null || json.isBlank()) {
            return Map.of();
        }
        try {
            Map<String, Object> parsed = objectMapper.readValue(json, new TypeReference<>() {});
            return parsed != null ? parsed : Map.of();
        } catch (Exception ignored) {
            return Map.of();
        }
    }

    private PendingAction createPendingActionForStep(
            UserPrincipal user,
            AgentTaskEntity task,
            Long conversationId,
            PlannedStepSpec spec
    ) {
        String actionType = extractActionType(spec);
        String description = extractApprovalDescription(spec);

        Map<String, Object> args = new LinkedHashMap<>();
        args.put("taskId", task.getId());
        args.put("stepKey", spec.stepKey());
        args.put("title", spec.title());
        if (spec.inputMap() != null && !spec.inputMap().isEmpty()) {
            args.put("input", spec.inputMap());
        }

        PendingAction action = new PendingAction();
        action.setActionKey("agt_" + UUID.randomUUID().toString().replace("-", "").substring(0, 24));
        action.setUserId(user.userId());
        action.setConversationId(conversationId);
        action.setActionType(truncate(actionType, 64));
        action.setDescription(truncate(description, 500));
        action.setArgumentsJson(safeToJson(args));
        action.setStatus("PENDING");
        PendingAction saved = pendingActionRepository.save(action);

        auditService.record(
                user.userId(),
                user.username(),
                "SENSITIVE_ACTION_REQUESTED",
                "SENSITIVE",
                "taskId=" + task.getId() + ", stepKey=" + spec.stepKey() + " | " + saved.getActionType() + ": " + saved.getDescription()
        );
        return saved;
    }

    private List<Long> validateOwnedKbIds(Long userId, List<Long> kbIds) {
        if (kbIds == null || kbIds.isEmpty()) {
            return List.of();
        }
        List<Long> uniqueIds = kbIds.stream().filter(Objects::nonNull).distinct().toList();
        for (Long kbId : uniqueIds) {
            KnowledgeBaseEntity kb = knowledgeBaseRepository.findById(kbId)
                    .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "知识库不存在"));
            if (!Objects.equals(kb.getOwnerUserId(), userId)) {
                throw new ResponseStatusException(HttpStatus.FORBIDDEN, "无权访问或操作其他用户的知识库");
            }
        }
        return uniqueIds;
    }

    private AgentTaskEntity loadOwnedTaskOrThrow(Long userId, Long taskId) {
        AgentTaskEntity task = agentTaskRepository.findById(taskId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Agent 任务不存在"));
        if (!Objects.equals(task.getUserId(), userId)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "无权访问或操作其他用户的 Agent 任务");
        }
        return task;
    }

    private List<PlannedStepSpec> parseAndValidatePlanSteps(Map<String, Object> planResp, String goal, int maxSteps) {
        Object rawStepsObj = planResp.get("steps");
        if (!(rawStepsObj instanceof List<?> rawList) || rawList.isEmpty()) {
            return List.of(new PlannedStepSpec(
                    "step_1",
                    truncate(goal, 160),
                    "EXECUTOR",
                    100,
                    List.of(),
                    null,
                    "chat_default",
                    null,
                    null,
                    false,
                    2,
                    45,
                    null,
                    Map.of()
            ));
        }

        if (rawList.size() > maxSteps) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_GATEWAY,
                    "AI 服务返回的步骤数（" + rawList.size() + "）超过任务上限（" + maxSteps + "）"
            );
        }

        List<PlannedStepSpec> parsed = new ArrayList<>(rawList.size());
        Set<String> seenKeys = new LinkedHashSet<>();

        for (int i = 0; i < rawList.size(); i++) {
            Object item = rawList.get(i);
            if (!(item instanceof Map<?, ?> rawMap)) {
                continue;
            }
            String stepKey = truncateNonBlank(
                    readString(rawMap.get("step_key"), rawMap.get("stepKey")),
                    "step_" + (i + 1),
                    48
            );
            if (!seenKeys.add(stepKey)) {
                throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "AI 服务返回的任务步骤标识重复：" + stepKey);
            }

            String title = truncateNonBlank(
                    readString(rawMap.get("title"), rawMap.get("name")),
                    stepKey,
                    160
            );

            String rawRole = readString(rawMap.get("agent_role"), rawMap.get("agentRole"));
            String agentRole = (rawRole != null && !rawRole.isBlank())
                    ? rawRole.trim().toUpperCase(Locale.ROOT)
                    : "EXECUTOR";
            if (!ALLOWED_AGENT_ROLES.contains(agentRole)) {
                agentRole = "EXECUTOR";
            }

            int priority = parseInt(rawMap.get("priority"), 100 + i * 10);
            List<String> dependsOn = parseDependsOn(rawMap.get("depends_on"), rawMap.get("dependsOn"));
            String conflictKey = truncateNullable(
                    readString(rawMap.get("conflict_key"), rawMap.get("conflictKey")),
                    96
            );
            String modelPolicyKey = truncateNonBlank(
                    readString(rawMap.get("model_policy_key"), rawMap.get("modelPolicyKey")),
                    "chat_default",
                    48
            );
            String assignedProviderCode = truncateNullable(
                    readString(rawMap.get("assigned_provider_code"), rawMap.get("assignedProviderCode")),
                    32
            );
            String assignedModelName = truncateNullable(
                    readString(rawMap.get("assigned_model_name"), rawMap.get("assignedModelName")),
                    96
            );

            Map<String, Object> inputMap = extractInputMap(rawMap);
            String inputJson = resolveInputJson(rawMap, inputMap);

            boolean requiresApproval = parseBoolean(rawMap.get("requires_approval"), rawMap.get("requiresApproval"), false);
            String toolName = readString(rawMap.get("tool_name"), rawMap.get("toolName"));
            if (toolName == null && inputMap != null) {
                toolName = readString(inputMap.get("tool_name"), inputMap.get("toolName"));
            }
            if ("request_sensitive_action".equalsIgnoreCase(toolName) || hasSensitiveToolHint(rawMap)) {
                requiresApproval = true;
            }

            int maxAttempts = Math.max(1, Math.min(5, parseInt(rawMap.get("max_attempts"), rawMap.get("maxAttempts"), 2)));
            int stepTimeout = Math.max(5, Math.min(300, parseInt(rawMap.get("timeout_seconds"), rawMap.get("timeoutSeconds"), 45)));

            parsed.add(new PlannedStepSpec(
                    stepKey,
                    title,
                    agentRole,
                    priority,
                    dependsOn,
                    conflictKey,
                    modelPolicyKey,
                    assignedProviderCode,
                    assignedModelName,
                    requiresApproval,
                    maxAttempts,
                    stepTimeout,
                    inputJson,
                    inputMap != null ? inputMap : Map.of()
            ));
        }

        if (parsed.isEmpty()) {
            return List.of(new PlannedStepSpec(
                    "step_1",
                    truncate(goal, 160),
                    "EXECUTOR",
                    100,
                    List.of(),
                    null,
                    "chat_default",
                    null,
                    null,
                    false,
                    2,
                    45,
                    null,
                    Map.of()
            ));
        }

        validateDagAcyclic(parsed, seenKeys);
        return parsed;
    }

    private void validateDagAcyclic(List<PlannedStepSpec> steps, Set<String> allKeys) {
        Map<String, Integer> inDegree = new HashMap<>();
        Map<String, List<String>> adjacency = new HashMap<>();
        for (PlannedStepSpec step : steps) {
            inDegree.put(step.stepKey(), 0);
            adjacency.put(step.stepKey(), new ArrayList<>());
        }
        for (PlannedStepSpec step : steps) {
            for (String dep : step.dependsOn()) {
                if (step.stepKey().equals(dep)) {
                    throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "任务步骤不能依赖自身：" + dep);
                }
                if (!allKeys.contains(dep)) {
                    throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "任务步骤依赖了不存在的前置步骤：" + dep);
                }
                adjacency.get(dep).add(step.stepKey());
                inDegree.put(step.stepKey(), inDegree.get(step.stepKey()) + 1);
            }
        }
        Deque<String> queue = new ArrayDeque<>();
        for (Map.Entry<String, Integer> entry : inDegree.entrySet()) {
            if (entry.getValue() == 0) {
                queue.add(entry.getKey());
            }
        }
        int visited = 0;
        while (!queue.isEmpty()) {
            String current = queue.poll();
            visited++;
            for (String next : adjacency.get(current)) {
                int remaining = inDegree.get(next) - 1;
                inDegree.put(next, remaining);
                if (remaining == 0) {
                    queue.add(next);
                }
            }
        }
        if (visited != steps.size()) {
            throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "AI 服务返回的任务计划包含循环依赖");
        }
    }

    private AgentTaskView toTaskView(AgentTaskEntity task, List<AgentTaskStepEntity> steps) {
        List<AgentTaskStepView> stepViews = steps.stream()
                .map(s -> new AgentTaskStepView(
                        s.getId(),
                        s.getTaskId(),
                        s.getStepKey(),
                        s.getTitle(),
                        s.getAgentRole(),
                        s.getPriority(),
                        parseDependsOnJson(s.getDependsOnJson()),
                        s.getConflictKey(),
                        s.getModelPolicyKey(),
                        s.getAssignedProviderCode(),
                        s.getAssignedModelName(),
                        s.isRequiresApproval(),
                        s.getPendingActionId(),
                        s.getStatus(),
                        s.getAttemptCount(),
                        s.getMaxAttempts(),
                        s.getTimeoutSeconds(),
                        s.getInputJson(),
                        s.getOutputJson(),
                        s.getErrorMessage(),
                        s.getCreatedAt(),
                        s.getUpdatedAt()
                ))
                .toList();

        return new AgentTaskView(
                task.getId(),
                task.getUserId(),
                task.getConversationId(),
                task.getTurnId(),
                task.getEntryChannel(),
                task.getGoal(),
                task.getIntentType(),
                task.getExecutionMode(),
                task.getStatus(),
                task.getMaxSteps(),
                task.getTimeoutSeconds(),
                task.getPlanJson(),
                task.getFinalSummary(),
                task.getErrorMessage(),
                task.getCreatedAt(),
                task.getUpdatedAt(),
                task.getCompletedAt(),
                stepViews
        );
    }

    private List<String> parseDependsOnJson(String json) {
        if (json == null || json.isBlank()) {
            return List.of();
        }
        try {
            List<String> list = objectMapper.readValue(json, new TypeReference<>() {});
            return list != null ? list : List.of();
        } catch (Exception ignored) {
            return List.of();
        }
    }

    private List<String> parseDependsOn(Object snakeVal, Object camelVal) {
        Object raw = snakeVal != null ? snakeVal : camelVal;
        if (raw == null) {
            return List.of();
        }
        if (raw instanceof List<?> list) {
            List<String> result = new ArrayList<>();
            for (Object item : list) {
                if (item != null) {
                    String s = String.valueOf(item).trim();
                    if (!s.isEmpty() && !result.contains(s)) {
                        result.add(s);
                    }
                }
            }
            return result;
        }
        if (raw instanceof String str && !str.isBlank()) {
            return parseDependsOnJson(str);
        }
        return List.of();
    }

    private Map<String, Object> extractInputMap(Map<?, ?> rawMap) {
        Map<String, Object> copy = new LinkedHashMap<>();
        Object inputObj = rawMap.get("input_payload");
        if (inputObj == null) {
            inputObj = rawMap.get("inputPayload");
        }
        if (inputObj == null) {
            inputObj = rawMap.get("input");
        }
        if (inputObj instanceof Map<?, ?> map) {
            for (Map.Entry<?, ?> entry : map.entrySet()) {
                if (entry.getKey() != null) {
                    copy.put(String.valueOf(entry.getKey()), entry.getValue());
                }
            }
        }
        Object toolHintsObj = rawMap.get("tool_hints");
        if (toolHintsObj == null) {
            toolHintsObj = rawMap.get("toolHints");
        }
        if (toolHintsObj instanceof List<?> hints && !hints.isEmpty() && !copy.containsKey("tool_hints")) {
            copy.put("tool_hints", hints);
        }
        return copy.isEmpty() ? null : copy;
    }

    private static boolean hasSensitiveToolHint(Map<?, ?> rawMap) {
        Object hintsObj = rawMap.get("tool_hints");
        if (hintsObj == null) {
            hintsObj = rawMap.get("toolHints");
        }
        if (hintsObj instanceof List<?> hints) {
            for (Object item : hints) {
                if (item != null && "request_sensitive_action".equalsIgnoreCase(String.valueOf(item).trim())) {
                    return true;
                }
            }
        }
        return false;
    }

    private String resolveInputJson(Map<?, ?> rawMap, Map<String, Object> inputMap) {
        String direct = readString(rawMap.get("input_json"), rawMap.get("inputJson"));
        if (direct != null && !direct.isBlank()) {
            return direct;
        }
        if (inputMap != null && !inputMap.isEmpty()) {
            return safeToJson(inputMap);
        }
        return null;
    }

    private String extractActionType(PlannedStepSpec spec) {
        Map<String, Object> input = spec.inputMap();
        String fromInput = readString(input.get("action_type"), input.get("actionType"));
        if (fromInput != null && !fromInput.isBlank()) {
            return fromInput.trim().toUpperCase(Locale.ROOT);
        }
        return "AGENT_STEP_APPROVAL";
    }

    private String extractApprovalDescription(PlannedStepSpec spec) {
        Map<String, Object> input = spec.inputMap();
        String fromInput = readString(input.get("approval_description"), input.get("description"));
        if (fromInput != null && !fromInput.isBlank()) {
            return fromInput.trim();
        }
        return "Agent 任务步骤需要人工审批：" + spec.title();
    }

    private String safeToJson(Object obj) {
        if (obj == null) {
            return null;
        }
        try {
            return objectMapper.writeValueAsString(obj);
        } catch (JsonProcessingException e) {
            return null;
        }
    }

    private String safeToJsonArray(List<String> items) {
        if (items == null || items.isEmpty()) {
            return "[]";
        }
        try {
            return objectMapper.writeValueAsString(items);
        } catch (JsonProcessingException e) {
            return "[]";
        }
    }

    private static String readString(Object primary, Object secondary) {
        Object val = primary != null ? primary : secondary;
        if (val == null) {
            return null;
        }
        String s = String.valueOf(val).trim();
        return s.isEmpty() || "null".equals(s) ? null : s;
    }

    private static int parseInt(Object val, int defaultValue) {
        if (val instanceof Number number) {
            return number.intValue();
        }
        if (val instanceof String str && !str.isBlank()) {
            try {
                return Integer.parseInt(str.trim());
            } catch (NumberFormatException ignored) {
                return defaultValue;
            }
        }
        return defaultValue;
    }

    private static int parseInt(Object primary, Object secondary, int defaultValue) {
        return parseInt(primary != null ? primary : secondary, defaultValue);
    }

    private static boolean parseBoolean(Object primary, Object secondary, boolean defaultValue) {
        Object val = primary != null ? primary : secondary;
        if (val instanceof Boolean b) {
            return b;
        }
        if (val instanceof String s && !s.isBlank()) {
            return Boolean.parseBoolean(s.trim());
        }
        return defaultValue;
    }

    private static String truncateNonBlank(String value, String fallback, int maxLen) {
        String effective = (value != null && !value.isBlank()) ? value.trim() : fallback;
        return truncate(effective, maxLen);
    }

    private static String truncateNullable(String value, int maxLen) {
        if (value == null || value.isBlank()) {
            return null;
        }
        return truncate(value.trim(), maxLen);
    }

    private static String truncate(String value, int maxLen) {
        if (value == null) {
            return "";
        }
        return value.length() > maxLen ? value.substring(0, maxLen) : value;
    }

    private Map<String, String> resolveKbNames(List<Long> kbIds) {
        if (kbIds == null || kbIds.isEmpty()) {
            return Map.of();
        }
        Map<String, String> names = new LinkedHashMap<>();
        for (KnowledgeBaseEntity kb : knowledgeBaseRepository.findAllById(kbIds)) {
            names.put(String.valueOf(kb.getId()), kb.getName());
        }
        return names;
    }

    private List<Map<String, Object>> buildUserTodos(Long userId) {
        if (todoItemRepository == null || userId == null) {
            return List.of();
        }
        return todoItemRepository.findByUserIdOrderByCreatedAtDesc(userId).stream()
                .limit(20)
                .map(t -> {
                    Map<String, Object> item = new LinkedHashMap<>();
                    item.put("title", t.getTitle());
                    item.put("priority", t.getPriority());
                    item.put("completed", t.isCompleted());
                    return item;
                })
                .toList();
    }

    private List<Map<String, Object>> buildProjectTasksSummary(Long userId) {
        if (userId == null) {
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
                        item.put("final_summary", truncate(t.getFinalSummary(), 240));
                    }
                    item.put("updated_at", t.getUpdatedAt() != null ? t.getUpdatedAt().toString() : null);
                    return item;
                })
                .toList();
    }

    private static String resolveStepPolicyKey(AgentTaskStepEntity step) {
        if (step.getModelPolicyKey() != null && !step.getModelPolicyKey().isBlank()) {
            return step.getModelPolicyKey().trim().toLowerCase(Locale.ROOT);
        }
        String role = step.getAgentRole() != null ? step.getAgentRole().trim().toUpperCase(Locale.ROOT) : "EXECUTOR";
        return switch (role) {
            case "PLANNER", "COORDINATOR" -> "planning";
            case "RESEARCHER", "VERIFIER" -> "complex_reasoning";
            default -> "chat_default";
        };
    }

    private static List<Map<?, ?>> extractMapList(Object primary, Object secondary) {
        Object raw = primary != null ? primary : secondary;
        if (!(raw instanceof List<?> list) || list.isEmpty()) {
            return List.of();
        }
        List<Map<?, ?>> result = new ArrayList<>(list.size());
        for (Object item : list) {
            if (item instanceof Map<?, ?> map) {
                result.add(map);
            }
        }
        return result;
    }

    private void populateStepCheckpointOutputs(String outputJson, Map<String, Object> stepMap) {
        if (outputJson == null || outputJson.isBlank()) {
            return;
        }
        String trimmed = outputJson.trim();
        try {
            Map<String, Object> parsed = objectMapper.readValue(trimmed, new TypeReference<>() {});
            if (parsed != null && !parsed.isEmpty()) {
                String summary = readString(parsed.get("output_summary"), parsed.get("outputSummary"));
                if (summary != null) {
                    stepMap.put("output_summary", summary);
                }
                Object payloadObj = parsed.get("output_payload");
                if (payloadObj == null) {
                    payloadObj = parsed.get("outputPayload");
                }
                if (payloadObj instanceof Map<?, ?> payloadMap) {
                    stepMap.put("output_payload", payloadMap);
                } else {
                    stepMap.put("output_payload", parsed);
                    if (summary == null) {
                        String fallbackSummary = readString(parsed.get("summary"), parsed.get("result"));
                        stepMap.put("output_summary", fallbackSummary != null ? fallbackSummary : truncate(trimmed, 1000));
                    }
                }
                return;
            }
        } catch (Exception ignored) {
            // 非 JSON 对象则按纯文本摘要透传
        }
        stepMap.put("output_summary", truncate(trimmed, 1000));
    }

    private static boolean isResumedCheckpointStep(Map<?, ?> item) {
        if (item == null) {
            return false;
        }
        Object payloadObj = item.get("output_payload");
        if (payloadObj == null) {
            payloadObj = item.get("outputPayload");
        }
        if (payloadObj instanceof Map<?, ?> payloadMap) {
            return parseBoolean(payloadMap.get("resumed_from_checkpoint"), payloadMap.get("skipped_on_resume"), false);
        }
        return false;
    }

    private static String extractConfirmationStepKey(Map<?, ?> pc) {
        if (pc == null) {
            return null;
        }
        String direct = readString(pc.get("step_key"), pc.get("stepKey"));
        if (direct != null) {
            return direct;
        }
        Object argsObj = pc.get("arguments");
        if (argsObj instanceof Map<?, ?> argsMap) {
            return readString(argsMap.get("step_key"), argsMap.get("stepKey"));
        }
        return null;
    }

    private String resolveOutputJson(Map<?, ?> item) {
        String direct = readString(item.get("output_json"), item.get("outputJson"));
        if (direct != null && !direct.isBlank()) {
            return direct;
        }
        String summary = readString(item.get("output_summary"), item.get("outputSummary"));
        Object payloadObj = item.get("output_payload");
        if (payloadObj == null) {
            payloadObj = item.get("outputPayload");
        }
        Map<String, Object> cleanPayload = new LinkedHashMap<>();
        if (payloadObj instanceof Map<?, ?> rawMap) {
            for (Map.Entry<?, ?> entry : rawMap.entrySet()) {
                if (entry.getKey() == null) {
                    continue;
                }
                String key = String.valueOf(entry.getKey());
                if (!TRANSIENT_RESUME_PAYLOAD_KEYS.contains(key)) {
                    cleanPayload.put(key, entry.getValue());
                }
            }
        }
        if (summary != null || !cleanPayload.isEmpty()) {
            Map<String, Object> canonical = new LinkedHashMap<>();
            if (summary != null) {
                canonical.put("output_summary", summary);
            }
            if (!cleanPayload.isEmpty()) {
                canonical.put("output_payload", cleanPayload);
            }
            return safeToJson(canonical);
        }
        Object outputObj = item.get("output");
        if (outputObj == null) {
            outputObj = item.get("result");
        }
        if (outputObj instanceof String str) {
            return str.isBlank() ? null : str.trim();
        }
        if (outputObj != null) {
            return safeToJson(outputObj);
        }
        return null;
    }

    private Long ensureTaskConversationId(UserPrincipal user, AgentTaskEntity task) {
        if (task.getConversationId() != null) {
            return task.getConversationId();
        }
        Conversation conv = new Conversation();
        conv.setUserId(user.userId());
        conv.setTitle(truncate("[Agent] " + task.getGoal(), 64));
        conv = conversationRepository.save(conv);
        task.setConversationId(conv.getId());
        return conv.getId();
    }

    private PendingAction createPendingActionFromRunResult(
            UserPrincipal user,
            AgentTaskEntity task,
            Long conversationId,
            AgentTaskStepEntity linkedStep,
            Map<?, ?> pc
    ) {
        String rawActionId = readString(pc.get("action_id"), pc.get("actionId"));
        String actionKey = (rawActionId != null && !rawActionId.isBlank() && rawActionId.length() <= 32)
                ? rawActionId
                : "agt_" + UUID.randomUUID().toString().replace("-", "").substring(0, 24);
        PendingAction existingByKey = pendingActionRepository.findByActionKey(actionKey).orElse(null);
        if (existingByKey != null) {
            if ("PENDING".equals(existingByKey.getStatus()) && Objects.equals(existingByKey.getUserId(), user.userId())) {
                return existingByKey;
            }
            actionKey = "agt_" + UUID.randomUUID().toString().replace("-", "").substring(0, 24);
        }
        String actionType = truncateNonBlank(
                readString(pc.get("action_type"), pc.get("actionType")),
                "AGENT_STEP_APPROVAL",
                64
        ).toUpperCase(Locale.ROOT);
        String fallbackDesc = linkedStep != null
                ? "Agent 任务步骤需要人工审批：" + linkedStep.getTitle()
                : "Agent 任务需要人工审批";
        String description = truncateNonBlank(readString(pc.get("description"), null), fallbackDesc, 500);

        Map<String, Object> args = new LinkedHashMap<>();
        args.put("taskId", task.getId());
        if (linkedStep != null) {
            args.put("stepKey", linkedStep.getStepKey());
            args.put("title", linkedStep.getTitle());
        }
        Object rawArgs = pc.get("arguments");
        if (rawArgs instanceof Map<?, ?> argMap) {
            Map<String, Object> copiedArgs = new LinkedHashMap<>();
            for (Map.Entry<?, ?> e : argMap.entrySet()) {
                if (e.getKey() != null) {
                    copiedArgs.put(String.valueOf(e.getKey()), e.getValue());
                }
            }
            if (!copiedArgs.isEmpty()) {
                args.put("arguments", copiedArgs);
            }
        }

        PendingAction action = new PendingAction();
        action.setActionKey(actionKey);
        action.setUserId(user.userId());
        action.setConversationId(conversationId);
        action.setActionType(actionType);
        action.setDescription(description);
        action.setArgumentsJson(safeToJson(args));
        action.setStatus("PENDING");
        PendingAction saved = pendingActionRepository.save(action);

        auditService.record(
                user.userId(),
                user.username(),
                "SENSITIVE_ACTION_REQUESTED",
                "SENSITIVE",
                "taskId=" + task.getId()
                        + (linkedStep != null ? ", stepKey=" + linkedStep.getStepKey() : "")
                        + " | " + saved.getActionType() + ": " + saved.getDescription()
        );
        return saved;
    }

    private static String findFirstFailedStepError(List<AgentTaskStepEntity> steps) {
        for (AgentTaskStepEntity step : steps) {
            if ("FAILED".equals(step.getStatus()) && step.getErrorMessage() != null && !step.getErrorMessage().isBlank()) {
                return step.getErrorMessage();
            }
        }
        return null;
    }

    private void recordExecutionUsageLogs(
            Long userId,
            AgentTaskEntity task,
            List<AgentTaskStepEntity> steps,
            List<Map<?, ?>> rawStepResults,
            Map<String, Object> runResp,
            Map<String, Object> requestPayload,
            int measuredLatencyMs
    ) {
        if (modelRoutingService == null || userId == null) {
            return;
        }
        try {
            List<Map<?, ?>> usageLogs = extractMapList(runResp.get("usage_logs"), runResp.get("usageLogs"));
            if (!usageLogs.isEmpty()) {
                for (Map<?, ?> entry : usageLogs) {
                    recordSingleUsageMap(userId, task, entry, requestPayload, measuredLatencyMs);
                }
                return;
            }

            boolean recordedPerStep = false;
            int stepPromptSum = 0;
            int stepCompletionSum = 0;
            int stepTotalSum = 0;
            for (Map<?, ?> stepItem : rawStepResults) {
                if (isResumedCheckpointStep(stepItem)) {
                    continue;
                }
                String stepStatus = readString(stepItem.get("status"), null);
                if (stepStatus != null
                        && ("PENDING".equalsIgnoreCase(stepStatus) || "SKIPPED".equalsIgnoreCase(stepStatus))) {
                    continue;
                }
                Object stepUsage = stepItem.get("usage");
                if (stepUsage == null) {
                    stepUsage = stepItem.get("token_usage");
                }
                if (stepUsage instanceof Map<?, ?> usageMap) {
                    stepPromptSum += parseInt(usageMap.get("prompt_tokens"), usageMap.get("promptTokens"), 0);
                    stepCompletionSum += parseInt(usageMap.get("completion_tokens"), usageMap.get("completionTokens"), 0);
                    stepTotalSum += parseInt(usageMap.get("total_tokens"), usageMap.get("totalTokens"), 0);
                    Map<String, Object> merged = new LinkedHashMap<>();
                    for (Map.Entry<?, ?> e : usageMap.entrySet()) {
                        if (e.getKey() != null) {
                            merged.put(String.valueOf(e.getKey()), e.getValue());
                        }
                    }
                    if ("FAILED".equalsIgnoreCase(stepStatus)) {
                        merged.put("success", false);
                        String stepErr = readString(stepItem.get("error_message"), stepItem.get("errorMessage"));
                        if (stepErr != null) {
                            merged.putIfAbsent("error_message", stepErr);
                        }
                    }
                    merged.putIfAbsent("provider_code", readString(
                            stepItem.get("assigned_provider"),
                            readString(stepItem.get("assigned_provider_code"), stepItem.get("provider"))
                    ));
                    merged.putIfAbsent("model_name", readString(
                            stepItem.get("assigned_model"),
                            readString(stepItem.get("assigned_model_name"), stepItem.get("model"))
                    ));
                    merged.putIfAbsent("scene_key", readString(stepItem.get("model_policy_key"), stepItem.get("scene_key")));
                    if (stepItem.get("latency_ms") != null) {
                        merged.putIfAbsent("latency_ms", stepItem.get("latency_ms"));
                    }
                    if (stepItem.get("output_payload") instanceof Map<?, ?> payloadMap) {
                        String routeNote = readString(payloadMap.get("route_note"), null);
                        if (routeNote != null) {
                            merged.putIfAbsent("route_reason", routeNote);
                        }
                    }
                    recordSingleUsageMap(userId, task, merged, requestPayload, 0);
                    recordedPerStep = true;
                }
            }
            if (recordedPerStep) {
                int diffPrompt = 0;
                int diffCompletion = 0;
                int diffTotal = 0;
                Object explicitCoordUsage = runResp.get("coord_usage");
                if (explicitCoordUsage instanceof Map<?, ?> coordMap) {
                    diffPrompt = Math.max(0, parseInt(coordMap.get("prompt_tokens"), coordMap.get("promptTokens"), 0));
                    diffCompletion = Math.max(0, parseInt(coordMap.get("completion_tokens"), coordMap.get("completionTokens"), 0));
                    diffTotal = Math.max(diffPrompt + diffCompletion,
                            parseInt(coordMap.get("total_tokens"), coordMap.get("totalTokens"), 0));
                }
                if (diffPrompt == 0 && diffCompletion == 0 && diffTotal == 0) {
                    Object topUsage = runResp.get("usage");
                    if (topUsage == null) {
                        topUsage = runResp.get("token_usage");
                    }
                    if (topUsage instanceof Map<?, ?> topMap) {
                        int topPrompt = parseInt(topMap.get("prompt_tokens"), topMap.get("promptTokens"), 0);
                        int topCompletion = parseInt(topMap.get("completion_tokens"), topMap.get("completionTokens"), 0);
                        int topTotal = parseInt(topMap.get("total_tokens"), topMap.get("totalTokens"), 0);
                        diffPrompt = Math.max(0, topPrompt - stepPromptSum);
                        diffCompletion = Math.max(0, topCompletion - stepCompletionSum);
                        diffTotal = Math.max(diffPrompt + diffCompletion, topTotal - stepTotalSum);
                    }
                }
                if (diffPrompt > 0 || diffCompletion > 0 || diffTotal > 0) {
                    String coordProvider = readString(runResp.get("provider"), extractCoordinatorPayloadProvider(requestPayload));
                    String coordModel = readString(runResp.get("model"), extractCoordinatorPayloadModel(requestPayload));
                    Map<String, Object> coordUsage = new LinkedHashMap<>();
                    coordUsage.put("prompt_tokens", diffPrompt);
                    coordUsage.put("completion_tokens", diffCompletion);
                    coordUsage.put("total_tokens", diffTotal);
                    coordUsage.put("provider_code", coordProvider != null ? coordProvider : "UNKNOWN");
                    coordUsage.put("model_name", coordModel != null ? coordModel : "UNKNOWN");
                    coordUsage.put("scene_key", "coordinator_summary");
                    coordUsage.put("route_reason", "多 Agent DAG 协调汇总消耗");
                    recordSingleUsageMap(userId, task, coordUsage, requestPayload, 0);
                }
                return;
            }

            Object topUsage = runResp.get("usage");
            if (topUsage == null) {
                topUsage = runResp.get("token_usage");
            }
            if (topUsage instanceof Map<?, ?> usageMap) {
                Map<String, Object> merged = new LinkedHashMap<>();
                for (Map.Entry<?, ?> e : usageMap.entrySet()) {
                    if (e.getKey() != null) {
                        merged.put(String.valueOf(e.getKey()), e.getValue());
                    }
                }
                merged.putIfAbsent("provider_code", readString(runResp.get("provider"), null));
                merged.putIfAbsent("model_name", readString(runResp.get("model"), null));
                merged.putIfAbsent("route_reason", readString(runResp.get("route_reason"), null));
                recordSingleUsageMap(userId, task, merged, requestPayload, measuredLatencyMs);
                return;
            }

            AgentTaskStepEntity firstExecuted = steps.stream()
                    .filter(s -> "COMPLETED".equals(s.getStatus()) || "FAILED".equals(s.getStatus()))
                    .findFirst()
                    .orElse(null);
            if (firstExecuted != null) {
                String providerCode = firstExecuted.getAssignedProviderCode() != null
                        ? firstExecuted.getAssignedProviderCode()
                        : extractPayloadProvider(requestPayload);
                String modelName = firstExecuted.getAssignedModelName() != null
                        ? firstExecuted.getAssignedModelName()
                        : extractPayloadModel(requestPayload);
                modelRoutingService.recordUsageLog(
                        userId,
                        task.getConversationId(),
                        task.getId(),
                        resolveStepPolicyKey(firstExecuted),
                        providerCode,
                        modelName,
                        "多 Agent DAG 执行汇总",
                        0,
                        0,
                        0,
                        measuredLatencyMs,
                        !"FAILED".equals(task.getStatus()),
                        task.getErrorMessage()
                );
            }
        } catch (Exception ignored) {
            // 记账异常不阻断主流程
        }
    }

    private void recordSingleUsageMap(
            Long userId,
            AgentTaskEntity task,
            Map<?, ?> entry,
            Map<String, Object> requestPayload,
            int fallbackLatencyMs
    ) {
        String sceneKey = truncateNonBlank(
                readString(entry.get("scene_key"), entry.get("sceneKey")),
                "planning",
                48
        );
        String providerCode = truncateNonBlank(
                readString(entry.get("provider_code"), readString(entry.get("providerCode"), entry.get("provider"))),
                extractPayloadProvider(requestPayload),
                32
        );
        String modelName = truncateNonBlank(
                readString(entry.get("model_name"), readString(entry.get("modelName"), entry.get("model"))),
                extractPayloadModel(requestPayload),
                96
        );
        String routeReason = readString(entry.get("route_reason"), entry.get("routeReason"));
        if (routeReason == null) {
            routeReason = "多 Agent DAG 步骤执行";
        }
        routeReason = scrubPayloadSecrets(routeReason, requestPayload);
        int promptTokens = Math.max(0, parseInt(entry.get("prompt_tokens"), entry.get("promptTokens"), 0));
        int completionTokens = Math.max(0, parseInt(entry.get("completion_tokens"), entry.get("completionTokens"), 0));
        int totalTokens = Math.max(0, parseInt(entry.get("total_tokens"), entry.get("totalTokens"), promptTokens + completionTokens));
        int latencyMs = Math.max(0, parseInt(entry.get("latency_ms"), entry.get("latencyMs"), fallbackLatencyMs));
        boolean success = parseBoolean(entry.get("success"), null, true);
        String err = truncateNullable(scrubPayloadSecrets(readString(entry.get("error_message"), entry.get("errorMessage")), requestPayload), 255);

        modelRoutingService.recordUsageLog(
                userId,
                task.getConversationId(),
                task.getId(),
                sceneKey,
                providerCode,
                modelName,
                routeReason,
                promptTokens,
                completionTokens,
                totalTokens,
                latencyMs,
                success,
                err
        );
    }

    private void recordTaskExecutionErrorUsage(
            Long userId,
            Long conversationId,
            Long taskId,
            Map<String, Object> requestPayload,
            int latencyMs,
            Exception ex
    ) {
        if (modelRoutingService == null || userId == null) {
            return;
        }
        try {
            String msg = AiErrorMessageResolver.resolveMessage(ex);
            msg = scrubPayloadSecrets(msg, requestPayload);
            modelRoutingService.recordUsageLog(
                    userId,
                    conversationId,
                    taskId,
                    "planning",
                    extractPayloadProvider(requestPayload),
                    extractPayloadModel(requestPayload),
                    "多 Agent DAG 执行异常",
                    0,
                    0,
                    0,
                    latencyMs,
                    false,
                    truncateNullable(msg, 255)
            );
        } catch (Exception ignored) {
        }
    }

    private void persistTaskMemoriesOnExecution(
            UserPrincipal user,
            AgentTaskEntity task,
            List<AgentTaskStepEntity> steps,
            Map<String, Object> runResp,
            Set<String> executedStepKeys
    ) {
        if (layeredMemoryService == null) {
            return;
        }
        String taskScope = "task:" + task.getId();

        List<Map<?, ?>> workingMemories = extractMapList(
                runResp.get("working_memories"),
                runResp.get("workingMemories")
        );
        for (int i = 0; i < workingMemories.size(); i++) {
            Map<?, ?> wm = workingMemories.get(i);
            String content = readString(wm.get("content"), null);
            if (content == null) {
                continue;
            }
            String memoryKey = truncateNullable(readString(wm.get("memory_key"), wm.get("memoryKey")), 120);
            if (memoryKey == null) {
                memoryKey = "task_" + task.getId() + "_wm_" + (i + 1);
            }
            layeredMemoryService.upsertSystemMemory(
                    user.userId(),
                    user.username(),
                    new LayeredMemoryUpsertRequest(
                            LayeredMemoryService.LAYER_TASK_WORKING,
                            taskScope,
                            memoryKey,
                            truncate(content, 4000),
                            "AGENT",
                            taskScope,
                            null,
                            null
                    )
            );
        }

        String summaryContent = task.getFinalSummary();
        if (summaryContent == null || summaryContent.isBlank()) {
            StringBuilder sb = new StringBuilder();
            for (AgentTaskStepEntity step : steps) {
                if ("COMPLETED".equals(step.getStatus()) && (executedStepKeys.isEmpty() || executedStepKeys.contains(step.getStepKey()))) {
                    if (!sb.isEmpty()) {
                        sb.append("；");
                    }
                    sb.append(step.getTitle());
                    if (step.getOutputJson() != null && !step.getOutputJson().isBlank()) {
                        sb.append(": ").append(truncate(step.getOutputJson(), 200));
                    }
                }
            }
            if (!sb.isEmpty()) {
                summaryContent = sb.toString();
            }
        }
        if (summaryContent != null && !summaryContent.isBlank()) {
            layeredMemoryService.upsertSystemMemory(
                    user.userId(),
                    user.username(),
                    new LayeredMemoryUpsertRequest(
                            LayeredMemoryService.LAYER_TASK_WORKING,
                            taskScope,
                            "task_" + task.getId() + "_summary",
                            truncate(summaryContent, 4000),
                            "AGENT",
                            taskScope,
                            null,
                            null
                    )
            );
        }

        if ("COMPLETED".equals(task.getStatus())) {
            layeredMemoryService.archiveTaskWorkingMemories(user.userId(), task.getId());
        }
    }

    private static String extractCoordinatorPayloadProvider(Map<String, Object> payload) {
        if (payload != null && payload.get("role_model_configs") instanceof Map<?, ?> roleConfigs) {
            Object coordObj = roleConfigs.get("COORDINATOR");
            if (coordObj instanceof Map<?, ?> coordMap
                    && coordMap.get("provider_config") instanceof Map<?, ?> cfg) {
                String code = readString(cfg.get("provider_code"), null);
                if (code != null) {
                    return truncate(code, 32);
                }
            }
        }
        return extractPayloadProvider(payload);
    }

    private static String extractCoordinatorPayloadModel(Map<String, Object> payload) {
        if (payload != null && payload.get("role_model_configs") instanceof Map<?, ?> roleConfigs) {
            Object coordObj = roleConfigs.get("COORDINATOR");
            if (coordObj instanceof Map<?, ?> coordMap
                    && coordMap.get("provider_config") instanceof Map<?, ?> cfg) {
                String model = readString(cfg.get("model_name"), null);
                if (model != null) {
                    return truncate(model, 96);
                }
            }
        }
        return extractPayloadModel(payload);
    }

    private static String extractPayloadProvider(Map<String, Object> payload) {
        if (payload != null && payload.get("provider_config") instanceof Map<?, ?> cfg) {
            String code = readString(cfg.get("provider_code"), null);
            if (code != null) {
                return truncate(code, 32);
            }
        }
        return "UNKNOWN";
    }

    private static String extractPayloadModel(Map<String, Object> payload) {
        if (payload != null && payload.get("provider_config") instanceof Map<?, ?> cfg) {
            String model = readString(cfg.get("model_name"), null);
            if (model != null) {
                return truncate(model, 96);
            }
        }
        return "UNKNOWN";
    }

    public static String scrubPayloadSecrets(String text, Map<String, Object> payload) {
        if (text == null || text.isEmpty()) {
            return text;
        }
        String scrubbed = text;
        if (payload != null && !payload.isEmpty()) {
            Set<String> secretValues = new LinkedHashSet<>();
            collectSecretsFromValue(payload, secretValues);
            List<String> sortedSecrets = new ArrayList<>(secretValues);
            sortedSecrets.sort(Comparator.comparingInt(String::length).reversed());
            for (String secret : sortedSecrets) {
                if (scrubbed.contains(secret)) {
                    scrubbed = scrubbed.replace(secret, "****");
                }
            }
        }
        scrubbed = BEARER_SECRET_PATTERN.matcher(scrubbed).replaceAll("Bearer ****");
        scrubbed = SK_SECRET_PATTERN.matcher(scrubbed).replaceAll("sk-****");
        return scrubbed;
    }

    private static void collectSecretsFromValue(Object value, Set<String> out) {
        if (value instanceof Map<?, ?> map) {
            for (Map.Entry<?, ?> entry : map.entrySet()) {
                Object rawKey = entry.getKey();
                Object rawVal = entry.getValue();
                if (rawVal == null) {
                    continue;
                }
                String keyLower = rawKey != null ? String.valueOf(rawKey).trim().toLowerCase(Locale.ROOT) : "";
                if (!keyLower.isEmpty() && SENSITIVE_SECRET_KEYS.contains(keyLower)) {
                    if (rawVal instanceof CharSequence || rawVal instanceof Number) {
                        String secret = String.valueOf(rawVal).trim();
                        if (secret.length() >= 4) {
                            out.add(secret);
                        }
                    } else {
                        collectSecretsFromValue(rawVal, out);
                    }
                } else {
                    collectSecretsFromValue(rawVal, out);
                }
            }
        } else if (value instanceof Collection<?> col) {
            for (Object item : col) {
                collectSecretsFromValue(item, out);
            }
        }
    }

    private static int elapsedMs(long startNanos) {
        long elapsed = (System.nanoTime() - startNanos) / 1_000_000L;
        return (int) Math.max(0L, Math.min(Integer.MAX_VALUE, elapsed));
    }

    private record ExecutePrep(
            AgentTaskView immediateView,
            Long conversationId,
            Map<String, Object> payload
    ) {}

    private record PlannedStepSpec(
            String stepKey,
            String title,
            String agentRole,
            int priority,
            List<String> dependsOn,
            String conflictKey,
            String modelPolicyKey,
            String assignedProviderCode,
            String assignedModelName,
            boolean requiresApproval,
            int maxAttempts,
            int timeoutSeconds,
            String inputJson,
            Map<String, Object> inputMap
    ) {}
}
