package com.jarvis.core.entity;

import jakarta.persistence.*;

import java.time.Instant;

@Entity
@Table(
        name = "agent_tasks",
        indexes = {
                @Index(name = "idx_at_user_status", columnList = "user_id, status, created_at"),
                @Index(name = "idx_at_conv", columnList = "conversation_id")
        }
)
public class AgentTaskEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "user_id", nullable = false)
    private Long userId;

    @Column(name = "conversation_id")
    private Long conversationId;

    @Column(name = "turn_id", length = 64)
    private String turnId;

    @Column(name = "entry_channel", nullable = false, length = 24)
    private String entryChannel = "WEB_CHAT";

    @Lob
    @Column(name = "goal", nullable = false, columnDefinition = "TEXT")
    private String goal;

    @Column(name = "intent_type", nullable = false, length = 32)
    private String intentType = "GENERAL_CHAT";

    @Column(name = "execution_mode", nullable = false, length = 16)
    private String executionMode = "FAST";

    @Column(name = "status", nullable = false, length = 24)
    private String status = "PLANNING";

    @Column(name = "max_steps", nullable = false)
    private int maxSteps = 12;

    @Column(name = "timeout_seconds", nullable = false)
    private int timeoutSeconds = 120;

    @Lob
    @Column(name = "plan_json", columnDefinition = "LONGTEXT")
    private String planJson;

    @Lob
    @Column(name = "final_summary", columnDefinition = "LONGTEXT")
    private String finalSummary;

    @Column(name = "error_message", length = 500)
    private String errorMessage;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt = Instant.now();

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt = Instant.now();

    @Column(name = "completed_at")
    private Instant completedAt;

    @PrePersist
    protected void onCreate() {
        Instant now = Instant.now();
        if (this.entryChannel == null || this.entryChannel.isBlank()) {
            this.entryChannel = "WEB_CHAT";
        }
        if (this.intentType == null || this.intentType.isBlank()) {
            this.intentType = "GENERAL_CHAT";
        }
        if (this.executionMode == null || this.executionMode.isBlank()) {
            this.executionMode = "FAST";
        }
        if (this.status == null || this.status.isBlank()) {
            this.status = "PLANNING";
        }
        if (this.createdAt == null) {
            this.createdAt = now;
        }
        if (this.updatedAt == null) {
            this.updatedAt = now;
        }
    }

    @PreUpdate
    protected void onUpdate() {
        this.updatedAt = Instant.now();
    }

    public Long getId() { return id; }
    public Long getUserId() { return userId; }
    public void setUserId(Long userId) { this.userId = userId; }
    public Long getConversationId() { return conversationId; }
    public void setConversationId(Long conversationId) { this.conversationId = conversationId; }
    public String getTurnId() { return turnId; }
    public void setTurnId(String turnId) { this.turnId = turnId; }
    public String getEntryChannel() { return entryChannel; }
    public void setEntryChannel(String entryChannel) { this.entryChannel = entryChannel; }
    public String getGoal() { return goal; }
    public void setGoal(String goal) { this.goal = goal; }
    public String getIntentType() { return intentType; }
    public void setIntentType(String intentType) { this.intentType = intentType; }
    public String getExecutionMode() { return executionMode; }
    public void setExecutionMode(String executionMode) { this.executionMode = executionMode; }
    public String getStatus() { return status; }
    public void setStatus(String status) { this.status = status; }
    public int getMaxSteps() { return maxSteps; }
    public void setMaxSteps(int maxSteps) { this.maxSteps = maxSteps; }
    public int getTimeoutSeconds() { return timeoutSeconds; }
    public void setTimeoutSeconds(int timeoutSeconds) { this.timeoutSeconds = timeoutSeconds; }
    public String getPlanJson() { return planJson; }
    public void setPlanJson(String planJson) { this.planJson = planJson; }
    public String getFinalSummary() { return finalSummary; }
    public void setFinalSummary(String finalSummary) { this.finalSummary = finalSummary; }
    public String getErrorMessage() { return errorMessage; }
    public void setErrorMessage(String errorMessage) { this.errorMessage = errorMessage; }
    public Instant getCreatedAt() { return createdAt; }
    public void setCreatedAt(Instant createdAt) { this.createdAt = createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(Instant updatedAt) { this.updatedAt = updatedAt; }
    public Instant getCompletedAt() { return completedAt; }
    public void setCompletedAt(Instant completedAt) { this.completedAt = completedAt; }
}
