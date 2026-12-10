package com.jarvis.core.service;

import com.jarvis.core.dto.ApiDtos.ModelProviderCreateRequest;
import com.jarvis.core.dto.ApiDtos.ModelProviderUpdateRequest;
import com.jarvis.core.dto.ApiDtos.ModelProviderView;
import com.jarvis.core.dto.ApiDtos.ModelTestResultView;
import com.jarvis.core.entity.ModelProviderEntity;
import com.jarvis.core.exception.AiErrorMessageResolver;
import com.jarvis.core.repository.ModelProviderRepository;
import com.jarvis.core.repository.ModelRoutingPolicyRepository;
import com.jarvis.core.security.UserPrincipal;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

@Service
public class ModelManagementService {

    private final ModelProviderRepository modelProviderRepository;
    private final ModelRoutingPolicyRepository modelRoutingPolicyRepository;
    private final ApiKeyCryptoService apiKeyCryptoService;
    private final AiClientService aiClientService;
    private final AuditService auditService;

    public ModelManagementService(
            ModelProviderRepository modelProviderRepository,
            ModelRoutingPolicyRepository modelRoutingPolicyRepository,
            ApiKeyCryptoService apiKeyCryptoService,
            AiClientService aiClientService,
            AuditService auditService
    ) {
        this.modelProviderRepository = modelProviderRepository;
        this.modelRoutingPolicyRepository = modelRoutingPolicyRepository;
        this.apiKeyCryptoService = apiKeyCryptoService;
        this.aiClientService = aiClientService;
        this.auditService = auditService;
    }

    @Transactional(readOnly = true)
    public Map<String, Object> listProviders(UserPrincipal user) {
        List<ModelProviderView> views = modelProviderRepository.findVisibleByUserId(user.userId()).stream()
                .map(this::toView)
                .toList();
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("providers", views);
        result.put("envProviders", aiClientService.listProviders());
        return result;
    }

    @Transactional
    public ModelProviderView createProvider(UserPrincipal user, ModelProviderCreateRequest req) {
        Long ownerUserId;
        if (Boolean.TRUE.equals(req.systemLevel())) {
            if (!"ADMIN".equalsIgnoreCase(user.role())) {
                throw new ResponseStatusException(HttpStatus.FORBIDDEN, "仅管理员可创建系统级模型配置");
            }
            ownerUserId = null;
        } else {
            ownerUserId = user.userId();
        }

        boolean enabled = req.enabled() == null || req.enabled();
        boolean isDefault = Boolean.TRUE.equals(req.isDefault());
        if (isDefault && !enabled) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "禁用的模型配置不能设为默认");
        }

        double temperature = validateTemperature(req.temperature() != null ? req.temperature() : 0.7);
        Integer maxTokens = validateMaxTokens(req.maxTokens());
        int priority = validatePriority(req.priority() != null ? req.priority() : 100);

        ModelProviderEntity entity = new ModelProviderEntity();
        entity.setOwnerUserId(ownerUserId);
        entity.setProviderCode(req.providerCode().trim().toLowerCase());
        entity.setDisplayName(req.displayName().trim());
        entity.setBaseUrl(req.baseUrl().trim());
        entity.setModelName(req.modelName().trim());

        if (req.apiKey() != null && !req.apiKey().isBlank()) {
            String trimmedKey = req.apiKey().trim();
            entity.setApiKeyEncrypted(apiKeyCryptoService.encrypt(trimmedKey));
            entity.setApiKeyMask(apiKeyCryptoService.mask(trimmedKey));
        }

        entity.setTemperature(temperature);
        entity.setMaxTokens(maxTokens);
        entity.setSupportsStreaming(req.supportsStreaming() == null || req.supportsStreaming());
        entity.setSupportsTools(req.supportsTools() == null || req.supportsTools());
        entity.setSupportsVision(Boolean.TRUE.equals(req.supportsVision()));
        entity.setSupportsJson(req.supportsJson() == null || req.supportsJson());
        entity.setEnabled(enabled);
        entity.setDefault(isDefault);
        entity.setPriority(priority);
        entity.setLastCheckStatus("UNKNOWN");

        if (isDefault) {
            clearScopeDefaults(ownerUserId, null);
        }

        ModelProviderEntity saved = modelProviderRepository.save(entity);
        auditService.record(
                user.userId(),
                user.username(),
                "MODEL_PROVIDER_CREATE",
                "LOW",
                saved.getProviderCode() + "/" + saved.getModelName()
        );
        return toView(saved);
    }

    @Transactional
    public ModelProviderView updateProvider(UserPrincipal user, Long id, ModelProviderUpdateRequest req) {
        ModelProviderEntity entity = loadProviderOrThrow(id);
        checkWritePermission(user, entity);

        if (req.providerCode() != null) {
            String code = req.providerCode().trim().toLowerCase();
            if (code.isEmpty()) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "模型提供商标识不能为空");
            }
            entity.setProviderCode(code);
        }
        if (req.displayName() != null) {
            String displayName = req.displayName().trim();
            if (displayName.isEmpty()) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "显示名称不能为空");
            }
            entity.setDisplayName(displayName);
        }
        if (req.baseUrl() != null) {
            String baseUrl = req.baseUrl().trim();
            if (baseUrl.isEmpty()) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "接口地址不能为空");
            }
            entity.setBaseUrl(baseUrl);
        }
        if (req.modelName() != null) {
            String modelName = req.modelName().trim();
            if (modelName.isEmpty()) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "模型名称不能为空");
            }
            entity.setModelName(modelName);
        }

        if (req.apiKey() != null && !req.apiKey().isBlank()) {
            String trimmedKey = req.apiKey().trim();
            entity.setApiKeyEncrypted(apiKeyCryptoService.encrypt(trimmedKey));
            entity.setApiKeyMask(apiKeyCryptoService.mask(trimmedKey));
        } else if (Boolean.TRUE.equals(req.clearApiKey())) {
            entity.setApiKeyEncrypted(null);
            entity.setApiKeyMask(null);
        }

        if (req.temperature() != null) {
            entity.setTemperature(validateTemperature(req.temperature()));
        }
        if (req.maxTokens() != null) {
            entity.setMaxTokens(validateMaxTokens(req.maxTokens()));
        }
        if (req.supportsStreaming() != null) {
            entity.setSupportsStreaming(req.supportsStreaming());
        }
        if (req.supportsTools() != null) {
            entity.setSupportsTools(req.supportsTools());
        }
        if (req.supportsVision() != null) {
            entity.setSupportsVision(req.supportsVision());
        }
        if (req.supportsJson() != null) {
            entity.setSupportsJson(req.supportsJson());
        }
        if (req.priority() != null) {
            entity.setPriority(validatePriority(req.priority()));
        }
        if (req.enabled() != null) {
            entity.setEnabled(req.enabled());
        }

        if (Boolean.TRUE.equals(req.isDefault())) {
            if (!entity.isEnabled()) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "禁用的模型配置不能设为默认");
            }
            clearScopeDefaults(entity.getOwnerUserId(), entity.getId());
            entity.setDefault(true);
        } else if (Boolean.FALSE.equals(req.isDefault())) {
            entity.setDefault(false);
        }

        if (!entity.isEnabled() && entity.isDefault()) {
            entity.setDefault(false);
        }

        entity.setUpdatedAt(Instant.now());
        ModelProviderEntity saved = modelProviderRepository.save(entity);
        auditService.record(
                user.userId(),
                user.username(),
                "MODEL_PROVIDER_UPDATE",
                "LOW",
                saved.getProviderCode() + "/" + saved.getModelName()
        );
        return toView(saved);
    }

    @Transactional
    public ModelProviderView toggleProvider(UserPrincipal user, Long id) {
        ModelProviderEntity entity = loadProviderOrThrow(id);
        checkWritePermission(user, entity);

        boolean nextEnabled = !entity.isEnabled();
        entity.setEnabled(nextEnabled);
        if (!nextEnabled && entity.isDefault()) {
            entity.setDefault(false);
        }
        entity.setUpdatedAt(Instant.now());
        ModelProviderEntity saved = modelProviderRepository.save(entity);
        auditService.record(
                user.userId(),
                user.username(),
                "MODEL_PROVIDER_TOGGLE",
                "LOW",
                saved.getProviderCode() + "/" + saved.getModelName() + " enabled=" + saved.isEnabled()
        );
        return toView(saved);
    }

    @Transactional
    public ModelProviderView setDefaultProvider(UserPrincipal user, Long id) {
        ModelProviderEntity entity = loadProviderOrThrow(id);
        checkWritePermission(user, entity);

        if (!entity.isEnabled()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "请先启用该模型配置后再设为默认");
        }

        clearScopeDefaults(entity.getOwnerUserId(), entity.getId());
        entity.setDefault(true);
        entity.setUpdatedAt(Instant.now());
        ModelProviderEntity saved = modelProviderRepository.save(entity);
        auditService.record(
                user.userId(),
                user.username(),
                "MODEL_PROVIDER_SET_DEFAULT",
                "LOW",
                saved.getProviderCode() + "/" + saved.getModelName()
        );
        return toView(saved);
    }

    @Transactional
    public void deleteProvider(UserPrincipal user, Long id) {
        ModelProviderEntity entity = loadProviderOrThrow(id);
        checkWritePermission(user, entity);

        Instant now = Instant.now();
        modelRoutingPolicyRepository.clearPrimaryProvider(id, now);
        modelRoutingPolicyRepository.clearFallbackProvider(id, now);
        modelProviderRepository.delete(entity);

        auditService.record(
                user.userId(),
                user.username(),
                "MODEL_PROVIDER_DELETE",
                "LOW",
                entity.getProviderCode() + "/" + entity.getModelName()
        );
    }

    @Transactional
    public ModelTestResultView testProvider(UserPrincipal user, Long id) {
        ModelProviderEntity entity = loadProviderOrThrow(id);
        checkWritePermission(user, entity);

        String plainApiKey = apiKeyCryptoService.decrypt(entity.getApiKeyEncrypted());

        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("provider_code", entity.getProviderCode());
        payload.put("base_url", entity.getBaseUrl());
        payload.put("model_name", entity.getModelName());
        if (plainApiKey != null && !plainApiKey.isBlank()) {
            payload.put("api_key", plainApiKey);
        }
        payload.put("require_api_key", resolveRequireApiKey(entity.getProviderCode(), plainApiKey));
        payload.put("temperature", entity.getTemperature());
        payload.put("capabilities", buildCapabilitiesMap(entity));

        boolean healthy = false;
        String message;
        Integer latencyMs = null;

        try {
            Map<String, Object> resp = aiClientService.testModelProvider(payload);
            if (resp != null) {
                Object healthyObj = resp.get("healthy");
                Object okObj = resp.get("ok");
                Object statusObj = resp.get("status");
                healthy = Boolean.TRUE.equals(healthyObj)
                        || Boolean.TRUE.equals(okObj)
                        || "HEALTHY".equalsIgnoreCase(String.valueOf(statusObj))
                        || "ok".equalsIgnoreCase(String.valueOf(statusObj));
                Object msgObj = resp.get("message");
                if (msgObj == null) {
                    msgObj = resp.get("error");
                }
                if (msgObj == null) {
                    msgObj = resp.get("detail");
                }
                message = msgObj != null ? String.valueOf(msgObj) : (healthy ? "模型连接测试成功" : "模型连接测试失败");
                latencyMs = parseLatencyMs(resp.get("latency_ms"), resp.get("latencyMs"));
            } else {
                message = "AI 服务未返回测活结果";
            }
        } catch (Exception ex) {
            healthy = false;
            message = AiErrorMessageResolver.resolveMessage(ex);
        }

        String status = healthy ? "HEALTHY" : "UNREACHABLE";
        String safeMessage = sanitizeMessage(message, plainApiKey);
        Instant checkedAt = Instant.now();

        entity.setLastCheckStatus(status);
        entity.setLastCheckMessage(safeMessage);
        entity.setLastCheckedAt(checkedAt);
        entity.setUpdatedAt(checkedAt);
        ModelProviderEntity saved = modelProviderRepository.save(entity);

        auditService.record(
                user.userId(),
                user.username(),
                "MODEL_PROVIDER_TEST",
                "LOW",
                saved.getProviderCode() + "/" + saved.getModelName() + " -> " + status
        );

        return new ModelTestResultView(
                healthy,
                status,
                safeMessage,
                latencyMs,
                checkedAt,
                toView(saved)
        );
    }

    /**
     * 为对话请求解析库内运行时模型配置（内存解密，仅在未显式指定 mock 时注入）。
     */
    @Transactional(readOnly = true)
    public Optional<Map<String, Object>> resolveRuntimeProviderConfig(
            Long userId,
            Long providerConfigId,
            String requestedProvider
    ) {
        if (requestedProvider != null && "mock".equalsIgnoreCase(requestedProvider.trim())) {
            return Optional.empty();
        }

        ModelProviderEntity target = null;
        if (providerConfigId != null) {
            target = loadProviderOrThrow(providerConfigId);
            if (target.getOwnerUserId() != null && !target.getOwnerUserId().equals(userId)) {
                throw new ResponseStatusException(HttpStatus.FORBIDDEN, "无权使用该模型配置");
            }
            if (!target.isEnabled()) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "指定的模型配置已禁用");
            }
        } else if (requestedProvider == null || requestedProvider.isBlank()) {
            List<ModelProviderEntity> defaults = modelProviderRepository.findEnabledDefaultsVisibleToUser(userId);
            if (!defaults.isEmpty()) {
                target = defaults.get(0);
            }
        } else {
            List<ModelProviderEntity> matched = modelProviderRepository.findEnabledByProviderCodeVisibleToUser(
                    userId,
                    requestedProvider.trim()
            );
            if (!matched.isEmpty()) {
                target = matched.get(0);
            }
        }

        if (target == null) {
            return Optional.empty();
        }

        return Optional.of(buildRuntimePayload(target));
    }

    public Map<String, Object> buildRuntimePayload(ModelProviderEntity target) {
        Map<String, Object> config = new LinkedHashMap<>();
        config.put("id", target.getId());
        config.put("provider_code", target.getProviderCode());
        config.put("display_name", target.getDisplayName());
        config.put("base_url", target.getBaseUrl());
        config.put("model_name", target.getModelName());
        String plainApiKey = apiKeyCryptoService.decrypt(target.getApiKeyEncrypted());
        if (plainApiKey != null && !plainApiKey.isBlank()) {
            config.put("api_key", plainApiKey);
        }
        config.put("require_api_key", resolveRequireApiKey(target.getProviderCode(), plainApiKey));
        config.put("temperature", target.getTemperature());
        if (target.getMaxTokens() != null) {
            config.put("max_tokens", target.getMaxTokens());
        }
        config.put("capabilities", buildCapabilitiesMap(target));
        return config;
    }

    private static Map<String, Object> buildCapabilitiesMap(ModelProviderEntity entity) {
        Map<String, Object> capabilities = new LinkedHashMap<>();
        capabilities.put("streaming", entity.isSupportsStreaming());
        capabilities.put("tools", entity.isSupportsTools());
        capabilities.put("vision", entity.isSupportsVision());
        capabilities.put("json_mode", entity.isSupportsJson());
        return capabilities;
    }

    private static boolean resolveRequireApiKey(String providerCode, String plainApiKey) {
        if (plainApiKey != null && !plainApiKey.isBlank()) {
            return true;
        }
        String normalized = providerCode == null ? "" : providerCode.trim().toLowerCase();
        return !"ollama".equals(normalized)
                && !"mock".equals(normalized)
                && !"openai_compat".equals(normalized);
    }

    public ModelProviderView toView(ModelProviderEntity entity) {
        boolean hasApiKey = entity.getApiKeyEncrypted() != null && !entity.getApiKeyEncrypted().isBlank();
        String mask = entity.getApiKeyMask() != null ? entity.getApiKeyMask() : "";
        return new ModelProviderView(
                entity.getId(),
                entity.getOwnerUserId(),
                entity.getProviderCode(),
                entity.getDisplayName(),
                entity.getBaseUrl(),
                entity.getModelName(),
                hasApiKey,
                mask,
                entity.getTemperature(),
                entity.getMaxTokens(),
                entity.isSupportsStreaming(),
                entity.isSupportsTools(),
                entity.isSupportsVision(),
                entity.isSupportsJson(),
                entity.isEnabled(),
                entity.isDefault(),
                entity.getPriority(),
                entity.getLastCheckStatus(),
                entity.getLastCheckMessage(),
                entity.getLastCheckedAt(),
                entity.getCreatedAt(),
                entity.getUpdatedAt()
        );
    }

    private ModelProviderEntity loadProviderOrThrow(Long id) {
        return modelProviderRepository.findById(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "模型配置不存在"));
    }

    private void checkWritePermission(UserPrincipal user, ModelProviderEntity entity) {
        if (entity.getOwnerUserId() == null) {
            if (!"ADMIN".equalsIgnoreCase(user.role())) {
                throw new ResponseStatusException(HttpStatus.FORBIDDEN, "仅管理员可操作系统级模型配置");
            }
            return;
        }
        if (!entity.getOwnerUserId().equals(user.userId())) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "无权操作其他用户的模型配置");
        }
    }

    private void clearScopeDefaults(Long ownerUserId, Long excludeId) {
        Instant now = Instant.now();
        if (ownerUserId == null) {
            modelProviderRepository.clearDefaultForSystem(excludeId, now);
        } else {
            modelProviderRepository.clearDefaultForUser(ownerUserId, excludeId, now);
        }
    }

    private static double validateTemperature(double temperature) {
        if (Double.isNaN(temperature) || Double.isInfinite(temperature) || temperature < 0.0 || temperature > 2.0) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "temperature 需在 0.0 到 2.0 之间");
        }
        return temperature;
    }

    private static Integer validateMaxTokens(Integer maxTokens) {
        if (maxTokens != null && maxTokens <= 0) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "maxTokens 必须大于 0");
        }
        return maxTokens;
    }

    private static int validatePriority(int priority) {
        if (priority < 0) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "priority 不能为负数");
        }
        return priority;
    }

    private static Integer parseLatencyMs(Object snakeVal, Object camelVal) {
        Object val = snakeVal != null ? snakeVal : camelVal;
        if (val instanceof Number number) {
            return number.intValue();
        }
        if (val instanceof String str && !str.isBlank()) {
            try {
                return Integer.parseInt(str.trim());
            } catch (NumberFormatException ignored) {
                return null;
            }
        }
        return null;
    }

    private static String sanitizeMessage(String rawMessage, String plainApiKey) {
        String msg = rawMessage != null ? rawMessage.trim() : "";
        if (plainApiKey != null && !plainApiKey.isBlank() && msg.contains(plainApiKey)) {
            msg = msg.replace(plainApiKey, "****");
        }
        if (msg.length() > 255) {
            return msg.substring(0, 255);
        }
        return msg;
    }
}
