package com.jarvis.core.service;

import com.jarvis.core.dto.ApiDtos.ModelProviderView;
import com.jarvis.core.dto.ApiDtos.ModelRoutingOverview;
import com.jarvis.core.dto.ApiDtos.ModelRoutingPolicyUpdateRequest;
import com.jarvis.core.dto.ApiDtos.ModelRoutingPolicyView;
import com.jarvis.core.dto.ApiDtos.ModelUsageBreakdownView;
import com.jarvis.core.dto.ApiDtos.ModelUsageLogView;
import com.jarvis.core.dto.ApiDtos.ModelUsageOverview;
import com.jarvis.core.entity.ModelProviderEntity;
import com.jarvis.core.entity.ModelRoutingPolicyEntity;
import com.jarvis.core.entity.ModelUsageLogEntity;
import com.jarvis.core.repository.ModelProviderRepository;
import com.jarvis.core.repository.ModelRoutingPolicyRepository;
import com.jarvis.core.repository.ModelUsageLogRepository;
import com.jarvis.core.security.UserPrincipal;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;

@Service
public class ModelRoutingService {

    public static final Map<String, String> STANDARD_SCENES;

    static {
        Map<String, String> scenes = new LinkedHashMap<>();
        scenes.put("chat_default", "日常对话默认路由");
        scenes.put("complex_reasoning", "复杂推理与深度分析");
        scenes.put("coding", "代码生成与调试");
        scenes.put("planning", "多步规划与任务拆解");
        scenes.put("voice", "全双工语音交互");
        STANDARD_SCENES = Map.copyOf(scenes);
    }

    private static final List<String> STANDARD_SCENE_ORDER = List.of(
            "chat_default", "complex_reasoning", "coding", "planning", "voice"
    );

    private final ModelRoutingPolicyRepository modelRoutingPolicyRepository;
    private final ModelProviderRepository modelProviderRepository;
    private final ModelUsageLogRepository modelUsageLogRepository;
    private final ModelManagementService modelManagementService;
    private final AuditService auditService;

    public ModelRoutingService(
            ModelRoutingPolicyRepository modelRoutingPolicyRepository,
            ModelProviderRepository modelProviderRepository,
            ModelUsageLogRepository modelUsageLogRepository,
            ModelManagementService modelManagementService,
            AuditService auditService
    ) {
        this.modelRoutingPolicyRepository = modelRoutingPolicyRepository;
        this.modelProviderRepository = modelProviderRepository;
        this.modelUsageLogRepository = modelUsageLogRepository;
        this.modelManagementService = modelManagementService;
        this.auditService = auditService;
    }

    @Transactional(readOnly = true)
    public ModelRoutingOverview getRoutingOverview() {
        List<ModelRoutingPolicyEntity> allPolicies = modelRoutingPolicyRepository.findAll();
        Map<String, ModelRoutingPolicyEntity> byScene = new LinkedHashMap<>();
        Set<Long> providerIds = new HashSet<>();
        for (ModelRoutingPolicyEntity p : allPolicies) {
            if (p.getSceneKey() != null) {
                byScene.put(p.getSceneKey().trim().toLowerCase(), p);
            }
            if (p.getPrimaryProviderId() != null) {
                providerIds.add(p.getPrimaryProviderId());
            }
            if (p.getFallbackProviderId() != null) {
                providerIds.add(p.getFallbackProviderId());
            }
        }

        Map<Long, ModelProviderEntity> providerMap = new HashMap<>();
        if (!providerIds.isEmpty()) {
            for (ModelProviderEntity entity : modelProviderRepository.findAllById(providerIds)) {
                providerMap.put(entity.getId(), entity);
            }
        }

        List<ModelRoutingPolicyView> views = new ArrayList<>();
        Set<String> emittedScenes = new HashSet<>();

        for (String sceneKey : STANDARD_SCENE_ORDER) {
            emittedScenes.add(sceneKey);
            ModelRoutingPolicyEntity entity = byScene.get(sceneKey);
            if (entity != null) {
                views.add(toView(entity, providerMap));
            } else {
                views.add(new ModelRoutingPolicyView(
                        sceneKey,
                        STANDARD_SCENES.get(sceneKey),
                        null,
                        null,
                        null,
                        null,
                        false,
                        1,
                        true,
                        null,
                        null
                ));
            }
        }

        for (Map.Entry<String, ModelRoutingPolicyEntity> entry : byScene.entrySet()) {
            if (!emittedScenes.contains(entry.getKey())) {
                views.add(toView(entry.getValue(), providerMap));
            }
        }

        return new ModelRoutingOverview(views, STANDARD_SCENE_ORDER);
    }

    @Transactional
    public ModelRoutingPolicyView updateRoutingPolicy(
            UserPrincipal user,
            String sceneKey,
            ModelRoutingPolicyUpdateRequest req
    ) {
        if (user == null || !"ADMIN".equalsIgnoreCase(user.role())) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "仅管理员可修改全局模型路由策略");
        }
        if (sceneKey == null || sceneKey.isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "场景标识不能为空");
        }
        String normalizedScene = sceneKey.trim().toLowerCase();
        if (normalizedScene.length() > 48 || !normalizedScene.matches("^[a-z0-9_-]+$")) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "场景标识格式不合法");
        }

        Long primaryId = req.primaryProviderId();
        Long fallbackId = req.fallbackProviderId();
        if (primaryId != null && primaryId.equals(fallbackId)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "主模型与备用降级模型不能相同");
        }

        ModelProviderEntity primary = null;
        if (primaryId != null) {
            primary = modelProviderRepository.findById(primaryId)
                    .orElseThrow(() -> new ResponseStatusException(HttpStatus.BAD_REQUEST, "指定的主模型配置不存在"));
            if (primary.getOwnerUserId() != null && !primary.getOwnerUserId().equals(user.userId())) {
                throw new ResponseStatusException(HttpStatus.FORBIDDEN, "无权绑定其他用户的私有模型配置");
            }
            if (!primary.isEnabled()) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "主模型配置已禁用，无法绑定路由策略");
            }
        }

        ModelProviderEntity fallback = null;
        if (fallbackId != null) {
            fallback = modelProviderRepository.findById(fallbackId)
                    .orElseThrow(() -> new ResponseStatusException(HttpStatus.BAD_REQUEST, "指定的备用模型配置不存在"));
            if (fallback.getOwnerUserId() != null && !fallback.getOwnerUserId().equals(user.userId())) {
                throw new ResponseStatusException(HttpStatus.FORBIDDEN, "无权绑定其他用户的私有模型配置");
            }
            if (!fallback.isEnabled()) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "备用模型配置已禁用，无法绑定路由策略");
            }
        }

        ModelRoutingPolicyEntity existing = modelRoutingPolicyRepository.findBySceneKey(normalizedScene).orElse(null);

        boolean requireTools = req.requireTools() != null
                ? req.requireTools()
                : (existing != null && existing.isRequireTools());
        if (requireTools) {
            if (primary != null && !primary.isSupportsTools()) {
                throw new ResponseStatusException(
                        HttpStatus.BAD_REQUEST,
                        "当前场景要求支持工具调用（requireTools=true），所选主模型不支持工具调用"
                );
            }
            if (fallback != null && !fallback.isSupportsTools()) {
                throw new ResponseStatusException(
                        HttpStatus.BAD_REQUEST,
                        "当前场景要求支持工具调用（requireTools=true），所选备用模型不支持工具调用"
                );
            }
        }

        int maxRetries = req.maxRetries() != null
                ? req.maxRetries()
                : (existing != null ? existing.getMaxRetries() : 1);
        if (maxRetries < 0 || maxRetries > 2) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "maxRetries 必须在 0 到 2 之间");
        }

        boolean enabled = req.enabled() != null
                ? req.enabled()
                : (existing == null || existing.isEnabled());

        String description;
        if (req.description() != null && !req.description().isBlank()) {
            description = truncate(req.description().trim(), 160);
        } else if (existing != null && existing.getDescription() != null && !existing.getDescription().isBlank()) {
            description = existing.getDescription();
        } else {
            description = STANDARD_SCENES.getOrDefault(normalizedScene, normalizedScene);
        }

        ModelRoutingPolicyEntity policy = existing != null ? existing : new ModelRoutingPolicyEntity();
        policy.setSceneKey(normalizedScene);
        policy.setDescription(description);
        policy.setPrimaryProviderId(primaryId);
        policy.setFallbackProviderId(fallbackId);
        policy.setRequireTools(requireTools);
        policy.setMaxRetries(maxRetries);
        policy.setEnabled(enabled);
        policy.setUpdatedByUserId(user.userId());
        policy.setUpdatedAt(Instant.now());

        ModelRoutingPolicyEntity saved = modelRoutingPolicyRepository.save(policy);
        auditService.record(
                user.userId(),
                user.username(),
                "MODEL_ROUTING_UPDATE",
                "LOW",
                normalizedScene
                        + " primary=" + primaryId
                        + " fallback=" + fallbackId
                        + " requireTools=" + requireTools
                        + " maxRetries=" + maxRetries
                        + " enabled=" + enabled
        );

        Map<Long, ModelProviderEntity> providerMap = new HashMap<>();
        if (primary != null) {
            providerMap.put(primary.getId(), primary);
        }
        if (fallback != null) {
            providerMap.put(fallback.getId(), fallback);
        }
        return toView(saved, providerMap);
    }

    @Transactional(readOnly = true)
    public ResolvedRoute resolveSceneRoute(
            Long userId,
            Long providerConfigId,
            String requestedProvider,
            String sceneKey
    ) {
        boolean explicitScene = sceneKey != null && !sceneKey.isBlank();
        String normalizedScene = explicitScene ? sceneKey.trim().toLowerCase() : "chat_default";

        if (requestedProvider != null && "mock".equalsIgnoreCase(requestedProvider.trim())) {
            return new ResolvedRoute(normalizedScene, null, null, "显式指定 mock 提供商，跳过库内模型路由", 0);
        }

        if (providerConfigId != null) {
            ModelProviderEntity target = modelProviderRepository.findById(providerConfigId)
                    .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "模型配置不存在"));
            if (target.getOwnerUserId() != null && !target.getOwnerUserId().equals(userId)) {
                throw new ResponseStatusException(HttpStatus.FORBIDDEN, "无权使用该模型配置");
            }
            if (!target.isEnabled()) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "指定的模型配置已禁用");
            }
            Map<String, Object> primaryPayload = modelManagementService.buildRuntimePayload(target);
            String reason = "用户显式指定模型配置#" + target.getId()
                    + "(" + target.getProviderCode() + "/" + target.getModelName() + ")";
            return new ResolvedRoute(normalizedScene, primaryPayload, null, truncate(reason, 255), null);
        }

        if (!explicitScene && requestedProvider != null && !requestedProvider.isBlank()) {
            Optional<Map<String, Object>> byCode = modelManagementService.resolveRuntimeProviderConfig(
                    userId, null, requestedProvider
            );
            if (byCode.isPresent()) {
                Map<String, Object> cfg = byCode.get();
                String reason = "按请求指定提供商匹配库内配置("
                        + cfg.get("provider_code") + "/" + cfg.get("model_name") + ")";
                return new ResolvedRoute(normalizedScene, cfg, null, truncate(reason, 255), null);
            }
            String reason = "按请求指定提供商回退环境变量配置(" + requestedProvider.trim() + ")";
            return new ResolvedRoute(normalizedScene, null, null, truncate(reason, 255), null);
        }

        boolean requireTools = false;
        Optional<ModelRoutingPolicyEntity> policyOpt = modelRoutingPolicyRepository.findBySceneKey(normalizedScene);
        if (policyOpt.isPresent() && policyOpt.get().isEnabled()) {
            ModelRoutingPolicyEntity policy = policyOpt.get();
            requireTools = policy.isRequireTools();
            ModelProviderEntity primary = policy.getPrimaryProviderId() != null
                    ? modelProviderRepository.findById(policy.getPrimaryProviderId()).orElse(null)
                    : null;
            ModelProviderEntity fallback = policy.getFallbackProviderId() != null
                    ? modelProviderRepository.findById(policy.getFallbackProviderId()).orElse(null)
                    : null;

            boolean primaryUsable = isProviderUsableForPolicy(primary, userId, requireTools);
            boolean fallbackUsable = isProviderUsableForPolicy(fallback, userId, requireTools);
            int maxRetries = Math.max(0, Math.min(2, policy.getMaxRetries()));

            if (primaryUsable) {
                Map<String, Object> primaryPayload = modelManagementService.buildRuntimePayload(primary);
                Map<String, Object> fallbackPayload = (fallbackUsable && !fallback.getId().equals(primary.getId()))
                        ? modelManagementService.buildRuntimePayload(fallback)
                        : null;
                String reason = "命中场景路由[" + normalizedScene + "] 主模型="
                        + primary.getProviderCode() + "/" + primary.getModelName()
                        + (fallbackPayload != null
                        ? " 备用=" + fallback.getProviderCode() + "/" + fallback.getModelName()
                        : "");
                return new ResolvedRoute(normalizedScene, primaryPayload, fallbackPayload, truncate(reason, 255), maxRetries, requireTools);
            }

            if (fallbackUsable) {
                Map<String, Object> fallbackPayload = modelManagementService.buildRuntimePayload(fallback);
                String reason = "场景路由[" + normalizedScene + "]主模型不可用，切换备用="
                        + fallback.getProviderCode() + "/" + fallback.getModelName();
                return new ResolvedRoute(normalizedScene, fallbackPayload, null, truncate(reason, 255), maxRetries, requireTools);
            }
        }

        Optional<Map<String, Object>> defaultCfg = modelManagementService.resolveRuntimeProviderConfig(
                userId, null, requestedProvider
        );
        if (defaultCfg.isPresent()) {
            Map<String, Object> cfg = defaultCfg.get();
            String reason = "场景[" + normalizedScene + "]未命中可用策略，使用默认模型配置("
                    + cfg.get("provider_code") + "/" + cfg.get("model_name") + ")";
            return new ResolvedRoute(normalizedScene, cfg, null, truncate(reason, 255), null, requireTools);
        }

        String reason = "场景[" + normalizedScene + "]未配置库内模型，回退AI服务默认提供商";
        return new ResolvedRoute(normalizedScene, null, null, truncate(reason, 255), null, requireTools);
    }

    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public ModelUsageLogEntity recordUsageLog(
            Long userId,
            Long conversationId,
            Long agentTaskId,
            String sceneKey,
            String providerCode,
            String modelName,
            String routeReason,
            int promptTokens,
            int completionTokens,
            int totalTokens,
            int latencyMs,
            boolean success,
            String errorMessage
    ) {
        if (userId == null) {
            return null;
        }
        ModelUsageLogEntity entity = new ModelUsageLogEntity();
        entity.setUserId(userId);
        entity.setConversationId(conversationId);
        entity.setAgentTaskId(agentTaskId);
        entity.setSceneKey(truncateNonBlank(sceneKey, "chat_default", 48));
        entity.setProviderCode(truncateNonBlank(providerCode, "unknown", 32));
        entity.setModelName(truncateNonBlank(modelName, "unknown", 96));
        entity.setRouteReason(routeReason != null ? truncate(routeReason, 255) : "");
        entity.setPromptTokens(Math.max(0, promptTokens));
        entity.setCompletionTokens(Math.max(0, completionTokens));
        int resolvedTotal = totalTokens > 0 ? totalTokens : Math.max(0, promptTokens) + Math.max(0, completionTokens);
        entity.setTotalTokens(Math.max(0, resolvedTotal));
        entity.setLatencyMs(Math.max(0, latencyMs));
        entity.setSuccess(success);
        entity.setErrorMessage(errorMessage != null ? truncate(errorMessage, 255) : null);
        entity.setCreatedAt(Instant.now());
        return modelUsageLogRepository.save(entity);
    }

    @Transactional(readOnly = true)
    public ModelUsageOverview getUserUsageOverview(Long userId) {
        long totalRequests = 0L;
        long successRequests = 0L;
        long totalPromptTokens = 0L;
        long totalCompletionTokens = 0L;
        long totalTokens = 0L;

        List<Object[]> summaryRows = modelUsageLogRepository.summarizeByUserId(userId);
        if (!summaryRows.isEmpty() && summaryRows.get(0) != null) {
            Object[] row = summaryRows.get(0);
            totalRequests = toLong(row[0]);
            successRequests = toLong(row[1]);
            totalPromptTokens = toLong(row[2]);
            totalCompletionTokens = toLong(row[3]);
            totalTokens = toLong(row[4]);
        }

        List<ModelUsageBreakdownView> byModel = modelUsageLogRepository.summarizeByUserIdGroupByModel(userId).stream()
                .map(row -> new ModelUsageBreakdownView(
                        String.valueOf(row[0]),
                        String.valueOf(row[1]),
                        toLong(row[2]),
                        toLong(row[3]),
                        toLong(row[4]),
                        toLong(row[5]),
                        toLong(row[6])
                ))
                .toList();

        List<ModelUsageLogView> recentLogs = modelUsageLogRepository.findTop50ByUserIdOrderByCreatedAtDescIdDesc(userId)
                .stream()
                .map(log -> new ModelUsageLogView(
                        log.getId(),
                        log.getConversationId(),
                        log.getAgentTaskId(),
                        log.getSceneKey(),
                        log.getProviderCode(),
                        log.getModelName(),
                        log.getRouteReason(),
                        log.getPromptTokens(),
                        log.getCompletionTokens(),
                        log.getTotalTokens(),
                        log.getLatencyMs(),
                        log.isSuccess(),
                        log.getErrorMessage(),
                        log.getCreatedAt()
                ))
                .toList();

        return new ModelUsageOverview(
                totalRequests,
                successRequests,
                totalPromptTokens,
                totalCompletionTokens,
                totalTokens,
                byModel,
                recentLogs
        );
    }

    private ModelRoutingPolicyView toView(
            ModelRoutingPolicyEntity entity,
            Map<Long, ModelProviderEntity> providerMap
    ) {
        String normalizedScene = entity.getSceneKey() != null ? entity.getSceneKey().trim().toLowerCase() : "";
        String desc = (entity.getDescription() != null && !entity.getDescription().isBlank())
                ? entity.getDescription()
                : STANDARD_SCENES.getOrDefault(normalizedScene, normalizedScene);

        ModelProviderView primaryView = resolveProviderView(entity.getPrimaryProviderId(), providerMap);
        ModelProviderView fallbackView = resolveProviderView(entity.getFallbackProviderId(), providerMap);

        return new ModelRoutingPolicyView(
                normalizedScene,
                desc,
                entity.getPrimaryProviderId(),
                entity.getFallbackProviderId(),
                primaryView,
                fallbackView,
                entity.isRequireTools(),
                entity.getMaxRetries(),
                entity.isEnabled(),
                entity.getUpdatedByUserId(),
                entity.getUpdatedAt()
        );
    }

    private ModelProviderView resolveProviderView(Long providerId, Map<Long, ModelProviderEntity> providerMap) {
        if (providerId == null) {
            return null;
        }
        ModelProviderEntity entity = providerMap.get(providerId);
        if (entity == null) {
            return null;
        }
        return modelManagementService.toView(entity);
    }

    private static boolean isProviderUsableForPolicy(ModelProviderEntity provider, Long userId, boolean requireTools) {
        if (provider == null || !provider.isEnabled()) {
            return false;
        }
        boolean visible = provider.getOwnerUserId() == null || provider.getOwnerUserId().equals(userId);
        if (!visible) {
            return false;
        }
        return !requireTools || provider.isSupportsTools();
    }

    private static long toLong(Object value) {
        if (value instanceof Number number) {
            return number.longValue();
        }
        return 0L;
    }

    private static String truncateNonBlank(String value, String fallback, int maxLen) {
        String trimmed = (value != null && !value.isBlank()) ? value.trim() : fallback;
        return truncate(trimmed, maxLen);
    }

    private static String truncate(String value, int maxLen) {
        if (value == null) {
            return "";
        }
        return value.length() > maxLen ? value.substring(0, maxLen) : value;
    }

    public record ResolvedRoute(
            String sceneKey,
            Map<String, Object> providerConfig,
            Map<String, Object> fallbackProviderConfig,
            String routeReason,
            Integer maxRetries,
            boolean requireTools
    ) {
        public ResolvedRoute(
                String sceneKey,
                Map<String, Object> providerConfig,
                Map<String, Object> fallbackProviderConfig,
                String routeReason,
                Integer maxRetries
        ) {
            this(sceneKey, providerConfig, fallbackProviderConfig, routeReason, maxRetries, false);
        }
    }
}
