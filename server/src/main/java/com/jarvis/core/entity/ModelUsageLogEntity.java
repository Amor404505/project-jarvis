package com.jarvis.core.entity;

import jakarta.persistence.*;

import java.time.Instant;

@Entity
@Table(
        name = "model_usage_logs",
        indexes = {
                @Index(name = "idx_mul_user_time", columnList = "user_id, created_at"),
                @Index(name = "idx_mul_task", columnList = "agent_task_id")
        }
)
public class ModelUsageLogEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "user_id", nullable = false)
    private Long userId;

    @Column(name = "conversation_id")
    private Long conversationId;

    @Column(name = "agent_task_id")
    private Long agentTaskId;

    @Column(name = "scene_key", nullable = false, length = 48)
    private String sceneKey = "chat_default";

    @Column(name = "provider_code", nullable = false, length = 32)
    private String providerCode;

    @Column(name = "model_name", nullable = false, length = 96)
    private String modelName;

    @Column(name = "route_reason", nullable = false, length = 255)
    private String routeReason = "";

    @Column(name = "prompt_tokens", nullable = false)
    private int promptTokens = 0;

    @Column(name = "completion_tokens", nullable = false)
    private int completionTokens = 0;

    @Column(name = "total_tokens", nullable = false)
    private int totalTokens = 0;

    @Column(name = "latency_ms", nullable = false)
    private int latencyMs = 0;

    @Column(name = "success", nullable = false)
    private boolean success = true;

    @Column(name = "error_message", length = 255)
    private String errorMessage;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt = Instant.now();

    @PrePersist
    protected void onCreate() {
        if (this.sceneKey == null || this.sceneKey.isBlank()) {
            this.sceneKey = "chat_default";
        }
        if (this.routeReason == null) {
            this.routeReason = "";
        }
        if (this.createdAt == null) {
            this.createdAt = Instant.now();
        }
    }

    public Long getId() { return id; }
    public Long getUserId() { return userId; }
    public void setUserId(Long userId) { this.userId = userId; }
    public Long getConversationId() { return conversationId; }
    public void setConversationId(Long conversationId) { this.conversationId = conversationId; }
    public Long getAgentTaskId() { return agentTaskId; }
    public void setAgentTaskId(Long agentTaskId) { this.agentTaskId = agentTaskId; }
    public String getSceneKey() { return sceneKey; }
    public void setSceneKey(String sceneKey) { this.sceneKey = sceneKey; }
    public String getProviderCode() { return providerCode; }
    public void setProviderCode(String providerCode) { this.providerCode = providerCode; }
    public String getModelName() { return modelName; }
    public void setModelName(String modelName) { this.modelName = modelName; }
    public String getRouteReason() { return routeReason; }
    public void setRouteReason(String routeReason) { this.routeReason = routeReason; }
    public int getPromptTokens() { return promptTokens; }
    public void setPromptTokens(int promptTokens) { this.promptTokens = promptTokens; }
    public int getCompletionTokens() { return completionTokens; }
    public void setCompletionTokens(int completionTokens) { this.completionTokens = completionTokens; }
    public int getTotalTokens() { return totalTokens; }
    public void setTotalTokens(int totalTokens) { this.totalTokens = totalTokens; }
    public int getLatencyMs() { return latencyMs; }
    public void setLatencyMs(int latencyMs) { this.latencyMs = latencyMs; }
    public boolean isSuccess() { return success; }
    public void setSuccess(boolean success) { this.success = success; }
    public String getErrorMessage() { return errorMessage; }
    public void setErrorMessage(String errorMessage) { this.errorMessage = errorMessage; }
    public Instant getCreatedAt() { return createdAt; }
    public void setCreatedAt(Instant createdAt) { this.createdAt = createdAt; }
}
