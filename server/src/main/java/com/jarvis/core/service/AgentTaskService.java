package com.jarvis.core.service;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.jarvis.core.dto.ApiDtos.AgentTaskCreateRequest;
import com.jarvis.core.dto.ApiDtos.AgentTaskStepView;
import com.jarvis.core.dto.ApiDtos.AgentTaskView;
import com.jarvis.core.entity.AgentTaskEntity;
import com.jarvis.core.entity.AgentTaskStepEntity;
import com.jarvis.core.entity.Conversation;
import com.jarvis.core.entity.KnowledgeBaseEntity;
import com.jarvis.core.entity.PendingAction;
import com.jarvis.core.repository.AgentTaskRepository;
import com.jarvis.core.repository.AgentTaskStepRepository;
import com.jarvis.core.repository.ConversationRepository;
import com.jarvis.core.repository.KnowledgeBaseRepository;
import com.jarvis.core.repository.PendingActionRepository;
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

@Service
public class AgentTaskService {

    private static final Set<String> ALLOWED_ENTRY_CHANNELS = Set.of("WEB_CHAT", "VOICE_WS", "API");
    private static final Set<String> ALLOWED_EXECUTION_MODES = Set.of("FAST", "DAG");
    private static final Set<String> ALLOWED_AGENT_ROLES = Set.of("PLANNER", "RESEARCHER", "EXECUTOR", "VERIFIER", "COORDINATOR");
    private static final Set<String> PAUSABLE_TASK_STATUSES = Set.of("PLANNING", "RUNNING", "WAITING_APPROVAL");
    private static final Set<String> TERMINAL_TASK_STATUSES = Set.of("COMPLETED", "FAILED", "CANCELLED");
    private static final Set<String> TERMINAL_STEP_STATUSES = Set.of("COMPLETED", "FAILED", "SKIPPED", "CANCELLED");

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
            TransactionTemplate transactionTemplate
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
