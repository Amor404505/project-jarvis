package com.jarvis.core.dto;

import com.fasterxml.jackson.annotation.JsonAlias;
import com.fasterxml.jackson.annotation.JsonCreator;
import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

import java.time.Instant;
import java.util.List;
import java.util.Map;

public final class ApiDtos {

    private ApiDtos() {}

    public record RegisterRequest(
            @NotBlank(message = "用户名不能为空")
            @Size(min = 2, max = 32, message = "用户名长度需在 2 到 32 个字符之间")
            String username,
            @NotBlank(message = "密码不能为空")
            @Size(min = 6, max = 64, message = "密码长度需在 6 到 64 个字符之间")
            String password,
            @Size(max = 64, message = "昵称长度不能超过 64 个字符")
            String displayName
    ) {}

    @JsonIgnoreProperties(ignoreUnknown = true)
    public record LoginRequest(
            @NotBlank(message = "用户名不能为空") String username,
            @NotBlank(message = "密码不能为空") String password,
            String deviceId,
            String deviceName,
            String platform,
            String appVersion
    ) {
        @JsonCreator
        public LoginRequest {}

        public LoginRequest(String username, String password) {
            this(username, password, null, null, null, null);
        }
    }

    public record RefreshTokenRequest(
            @NotBlank(message = "refreshToken 不能为空") String refreshToken,
            String deviceId
    ) {}

    public record DeviceSessionView(
            Long id,
            String deviceId,
            String deviceName,
            String platform,
            String appVersion,
            boolean revoked,
            Instant lastSeenAt,
            Instant expiresAt
    ) {}

    public record UserInfo(Long id, String username, String displayName, String role) {}

    public record AuthResponse(String token, UserInfo user, String refreshToken, Long sessionId) {
        public AuthResponse(String token, UserInfo user) {
            this(token, user, null, null);
        }
    }

    public record ChatSendRequest(
            Long conversationId,
            @NotBlank(message = "消息内容不能为空") String message,
            String provider,
            String model,
            Long providerConfigId,
            String sceneKey,
            List<Long> kbIds,
            String executionMode
    ) {
        @JsonCreator
        public ChatSendRequest {}

        public ChatSendRequest(Long conversationId, String message, String provider, String model) {
            this(conversationId, message, provider, model, null, null, null, null);
        }

        public ChatSendRequest(Long conversationId, String message, String provider, String model, Long providerConfigId) {
            this(conversationId, message, provider, model, providerConfigId, null, null, null);
        }

        public ChatSendRequest(
                Long conversationId,
                String message,
                String provider,
                String model,
                Long providerConfigId,
                String sceneKey
        ) {
            this(conversationId, message, provider, model, providerConfigId, sceneKey, null, null);
        }
    }

    public record TodoCreateRequest(
            @NotBlank(message = "待办标题不能为空")
            @Size(max = 255, message = "待办标题长度不能超过 255 个字符")
            String title,
            String priority
    ) {}

    public record MemoryCreateRequest(
            @NotBlank(message = "记忆内容不能为空")
            @Size(max = 1000, message = "记忆内容长度不能超过 1000 个字符")
            String content,
            String category
    ) {}

    public record ActionResolveRequest(boolean approve) {}

    public record AiToolCall(
            String tool_name,
            String risk_level,
            Map<String, Object> arguments,
            String status,
            String result_summary
    ) {}

    public record AiSideEffect(
            String action_type,
            Map<String, Object> payload
    ) {}

    public record AiPendingConfirmation(
            String action_id,
            String action_type,
            String description,
            Map<String, Object> arguments
    ) {}

    @JsonIgnoreProperties(ignoreUnknown = true)
    public record AiTokenUsage(
            Integer prompt_tokens,
            Integer completion_tokens,
            Integer total_tokens
    ) {}

    @JsonIgnoreProperties(ignoreUnknown = true)
    public record AiChatResponse(
            String reply,
            String provider,
            String model,
            List<AiToolCall> tool_calls,
            List<AiSideEffect> side_effects,
            List<AiPendingConfirmation> pending_confirmations,
            AiTokenUsage usage,
            String route_reason,
            Integer latency_ms,
            Boolean fallback_used,
            List<KnowledgeCitationView> citations,
            Map<String, Object> agent_task
    ) {
        @JsonCreator
        public AiChatResponse {}

        public AiChatResponse(
                String reply,
                String provider,
                String model,
                List<AiToolCall> tool_calls,
                List<AiSideEffect> side_effects,
                List<AiPendingConfirmation> pending_confirmations,
                AiTokenUsage usage,
                String route_reason,
                Integer latency_ms,
                Boolean fallback_used
        ) {
            this(
                    reply,
                    provider,
                    model,
                    tool_calls,
                    side_effects,
                    pending_confirmations,
                    usage,
                    route_reason,
                    latency_ms,
                    fallback_used,
                    null,
                    null
            );
        }

        public AiChatResponse(
                String reply,
                String provider,
                String model,
                List<AiToolCall> tool_calls,
                List<AiSideEffect> side_effects,
                List<AiPendingConfirmation> pending_confirmations,
                AiTokenUsage usage,
                String route_reason,
                Integer latency_ms
        ) {
            this(reply, provider, model, tool_calls, side_effects, pending_confirmations, usage, route_reason, latency_ms, null, null, null);
        }

        public AiChatResponse(
                String reply,
                String provider,
                String model,
                List<AiToolCall> tool_calls,
                List<AiSideEffect> side_effects,
                List<AiPendingConfirmation> pending_confirmations
        ) {
            this(reply, provider, model, tool_calls, side_effects, pending_confirmations, null, null, null, null, null, null);
        }
    }

    public record ChatSendResponse(
            Long conversationId,
            String conversationTitle,
            String reply,
            String provider,
            String model,
            List<AiToolCall> toolCalls,
            List<Map<String, Object>> pendingActions,
            List<KnowledgeCitationView> citations,
            Map<String, Object> agentTask
    ) {
        public ChatSendResponse(
                Long conversationId,
                String conversationTitle,
                String reply,
                String provider,
                String model,
                List<AiToolCall> toolCalls,
                List<Map<String, Object>> pendingActions
        ) {
            this(conversationId, conversationTitle, reply, provider, model, toolCalls, pendingActions, List.of(), null);
        }
    }

    public record WsTicketResponse(String ticket, long expiresInSeconds) {}

    public record ModelProviderCreateRequest(
            @NotBlank(message = "模型提供商标识不能为空")
            @Size(max = 32, message = "模型提供商标识长度不能超过 32 个字符")
            String providerCode,
            @NotBlank(message = "显示名称不能为空")
            @Size(max = 64, message = "显示名称长度不能超过 64 个字符")
            String displayName,
            @NotBlank(message = "接口地址不能为空")
            @Size(max = 255, message = "接口地址长度不能超过 255 个字符")
            String baseUrl,
            @NotBlank(message = "模型名称不能为空")
            @Size(max = 96, message = "模型名称长度不能超过 96 个字符")
            String modelName,
            @Size(max = 512, message = "API Key 长度不能超过 512 个字符")
            String apiKey,
            Double temperature,
            Integer maxTokens,
            Boolean supportsStreaming,
            Boolean supportsTools,
            Boolean supportsVision,
            Boolean supportsJson,
            Boolean enabled,
            Boolean isDefault,
            Integer priority,
            Boolean systemLevel
    ) {}

    public record ModelProviderUpdateRequest(
            @Size(max = 32, message = "模型提供商标识长度不能超过 32 个字符")
            String providerCode,
            @Size(max = 64, message = "显示名称长度不能超过 64 个字符")
            String displayName,
            @Size(max = 255, message = "接口地址长度不能超过 255 个字符")
            String baseUrl,
            @Size(max = 96, message = "模型名称长度不能超过 96 个字符")
            String modelName,
            @Size(max = 512, message = "API Key 长度不能超过 512 个字符")
            String apiKey,
            Boolean clearApiKey,
            Double temperature,
            Integer maxTokens,
            Boolean supportsStreaming,
            Boolean supportsTools,
            Boolean supportsVision,
            Boolean supportsJson,
            Boolean enabled,
            Boolean isDefault,
            Integer priority
    ) {}

    public record ModelProviderView(
            Long id,
            Long ownerUserId,
            String providerCode,
            String displayName,
            String baseUrl,
            String modelName,
            boolean hasApiKey,
            String apiKeyMask,
            double temperature,
            Integer maxTokens,
            boolean supportsStreaming,
            boolean supportsTools,
            boolean supportsVision,
            boolean supportsJson,
            boolean enabled,
            boolean isDefault,
            int priority,
            String lastCheckStatus,
            String lastCheckMessage,
            Instant lastCheckedAt,
            Instant createdAt,
            Instant updatedAt
    ) {}

    public record ModelTestResultView(
            boolean healthy,
            String status,
            String message,
            Integer latencyMs,
            Instant checkedAt,
            ModelProviderView provider
    ) {}

    public record ModelRoutingPolicyUpdateRequest(
            @Size(max = 160, message = "策略说明长度不能超过 160 个字符")
            String description,
            Long primaryProviderId,
            Long fallbackProviderId,
            Boolean requireTools,
            Integer maxRetries,
            Boolean enabled
    ) {}

    public record ModelRoutingPolicyView(
            String sceneKey,
            String description,
            Long primaryProviderId,
            Long fallbackProviderId,
            ModelProviderView primaryProvider,
            ModelProviderView fallbackProvider,
            boolean requireTools,
            int maxRetries,
            boolean enabled,
            Long updatedByUserId,
            Instant updatedAt
    ) {}

    public record ModelRoutingOverview(
            List<ModelRoutingPolicyView> policies,
            List<String> standardScenes
    ) {}

    public record ModelUsageBreakdownView(
            String providerCode,
            String modelName,
            long requestCount,
            long successCount,
            long promptTokens,
            long completionTokens,
            long totalTokens
    ) {}

    public record ModelUsageLogView(
            Long id,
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
            String errorMessage,
            Instant createdAt
    ) {}

    public record ModelUsageOverview(
            long totalRequests,
            long successRequests,
            long totalPromptTokens,
            long totalCompletionTokens,
            long totalTokens,
            List<ModelUsageBreakdownView> byModel,
            List<ModelUsageLogView> recentLogs
    ) {}

    public record KnowledgeBaseCreateRequest(
            @NotBlank(message = "知识库名称不能为空")
            @Size(max = 80, message = "知识库名称长度不能超过 80 个字符")
            String name,
            @Size(max = 255, message = "知识库描述长度不能超过 255 个字符")
            String description,
            @Size(max = 24, message = "知识库作用域长度不能超过 24 个字符")
            String scopeType,
            @Size(max = 32, message = "向量模型提供商长度不能超过 32 个字符")
            String embeddingProvider,
            @Size(max = 96, message = "向量模型名称长度不能超过 96 个字符")
            String embeddingModel
    ) {}

    public record KnowledgeBaseView(
            Long id,
            String scopeType,
            String name,
            String description,
            String embeddingProvider,
            String embeddingModel,
            long documentCount,
            long totalChunks,
            Instant createdAt,
            Instant updatedAt
    ) {}

    public record KnowledgeDocumentView(
            Long id,
            Long kbId,
            String filename,
            String fileExt,
            long fileSize,
            String sha256,
            String status,
            int chunkCount,
            String errorMessage,
            Instant createdAt,
            Instant updatedAt
    ) {}

    public record KnowledgeSearchRequest(
            @NotBlank(message = "检索问题不能为空")
            @Size(max = 1000, message = "检索问题长度不能超过 1000 个字符")
            String query,
            Integer topK,
            Double scoreThreshold
    ) {}

    @JsonIgnoreProperties(ignoreUnknown = true)
    public record KnowledgeCitationView(
            @JsonAlias("kb_id") Long kbId,
            @JsonAlias("kb_name") String kbName,
            @JsonAlias("doc_id") Long docId,
            String filename,
            @JsonAlias("chunk_index") int chunkIndex,
            double score,
            String snippet
    ) {}

    public record KnowledgeSearchResponse(
            String query,
            List<KnowledgeCitationView> citations,
            String wrappedContext
    ) {}

    public record AgentTaskCreateRequest(
            @NotBlank(message = "任务目标不能为空")
            @Size(max = 4000, message = "任务目标长度不能超过 4000 个字符")
            String goal,
            Long conversationId,
            @Size(max = 64, message = "回合标识长度不能超过 64 个字符")
            String turnId,
            @Size(max = 24, message = "入口渠道长度不能超过 24 个字符")
            String entryChannel,
            @Size(max = 16, message = "执行模式长度不能超过 16 个字符")
            String executionMode,
            Integer maxSteps,
            Integer timeoutSeconds,
            List<Long> kbIds,
            String provider,
            String model,
            Long providerConfigId,
            String sceneKey
    ) {}

    public record AgentTaskStepView(
            Long id,
            Long taskId,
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
            Long pendingActionId,
            String status,
            int attemptCount,
            int maxAttempts,
            int timeoutSeconds,
            String inputJson,
            String outputJson,
            String errorMessage,
            Instant createdAt,
            Instant updatedAt
    ) {}

    public record AgentTaskView(
            Long id,
            Long userId,
            Long conversationId,
            String turnId,
            String entryChannel,
            String goal,
            String intentType,
            String executionMode,
            String status,
            int maxSteps,
            int timeoutSeconds,
            String planJson,
            String finalSummary,
            String errorMessage,
            Instant createdAt,
            Instant updatedAt,
            Instant completedAt,
            List<AgentTaskStepView> steps
    ) {}

    public record AgentToolConfigView(
            Long id,
            String toolName,
            String displayName,
            String description,
            String riskLevel,
            boolean enabled,
            int timeoutSeconds,
            Long updatedByUserId,
            Instant createdAt,
            Instant updatedAt
    ) {}

    public record AgentToolUpdateRequest(
            @Size(max = 80, message = "工具显示名称长度不能超过 80 个字符")
            String displayName,
            @Size(max = 255, message = "工具描述长度不能超过 255 个字符")
            String description,
            @Size(max = 24, message = "工具风险等级长度不能超过 24 个字符")
            String riskLevel,
            Boolean enabled,
            Integer timeoutSeconds
    ) {}

    public record AgentTaskExecuteRequest(
            List<Long> kbIds
    ) {}

    public record LayeredMemoryUpsertRequest(
            @NotBlank(message = "记忆层级不能为空")
            @Size(max = 24, message = "记忆层级长度不能超过 24 个字符")
            String memoryLayer,
            @Size(max = 64, message = "作用域标识长度不能超过 64 个字符")
            String scopeRef,
            @Size(max = 120, message = "记忆键长度不能超过 120 个字符")
            String memoryKey,
            @NotBlank(message = "记忆内容不能为空")
            @Size(max = 4000, message = "记忆内容长度不能超过 4000 个字符")
            String content,
            @Size(max = 32, message = "来源类型长度不能超过 32 个字符")
            String sourceType,
            @Size(max = 120, message = "来源引用长度不能超过 120 个字符")
            String sourceRef,
            Double confidence,
            Instant expiresAt
    ) {}

    public record LayeredMemoryView(
            Long id,
            Long userId,
            String memoryLayer,
            String scopeRef,
            String memoryKey,
            String content,
            String sourceType,
            String sourceRef,
            double confidence,
            Instant expiresAt,
            boolean active,
            Instant createdAt,
            Instant updatedAt
    ) {}
}
