package com.jarvis.core.entity;

import jakarta.persistence.*;

import java.time.Instant;

@Entity
@Table(
        name = "agent_task_steps",
        uniqueConstraints = @UniqueConstraint(name = "uk_ats_task_step", columnNames = {"task_id", "step_key"}),
        indexes = {
                @Index(name = "idx_ats_task_status", columnList = "task_id, status")
        }
)
public class AgentTaskStepEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "task_id", nullable = false)
    private Long taskId;

    @Column(name = "step_key", nullable = false, length = 48)
    private String stepKey;

    @Column(name = "title", nullable = false, length = 160)
    private String title;

    @Column(name = "agent_role", nullable = false, length = 24)
    private String agentRole = "EXECUTOR";

    @Column(name = "priority", nullable = false)
    private int priority = 100;

    @Lob
    @Column(name = "depends_on_json", nullable = false, columnDefinition = "TEXT")
    private String dependsOnJson = "[]";

    @Column(name = "conflict_key", length = 96)
    private String conflictKey;

    @Column(name = "model_policy_key", nullable = false, length = 48)
    private String modelPolicyKey = "chat_default";

    @Column(name = "assigned_provider_code", length = 32)
    private String assignedProviderCode;

    @Column(name = "assigned_model_name", length = 96)
    private String assignedModelName;

    @Column(name = "requires_approval", nullable = false)
    private boolean requiresApproval = false;

    @Column(name = "pending_action_id")
    private Long pendingActionId;

    @Column(name = "status", nullable = false, length = 24)
    private String status = "PENDING";

    @Column(name = "attempt_count", nullable = false)
    private int attemptCount = 0;

    @Column(name = "max_attempts", nullable = false)
    private int maxAttempts = 2;

    @Column(name = "timeout_seconds", nullable = false)
    private int timeoutSeconds = 45;

    @Lob
    @Column(name = "input_json", columnDefinition = "LONGTEXT")
    private String inputJson;

    @Lob
    @Column(name = "output_json", columnDefinition = "LONGTEXT")
    private String outputJson;

    @Column(name = "error_message", length = 500)
    private String errorMessage;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt = Instant.now();

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt = Instant.now();

    @PrePersist
    protected void onCreate() {
        Instant now = Instant.now();
        if (this.agentRole == null || this.agentRole.isBlank()) {
            this.agentRole = "EXECUTOR";
        }
        if (this.dependsOnJson == null || this.dependsOnJson.isBlank()) {
            this.dependsOnJson = "[]";
        }
        if (this.modelPolicyKey == null || this.modelPolicyKey.isBlank()) {
            this.modelPolicyKey = "chat_default";
        }
        if (this.status == null || this.status.isBlank()) {
            this.status = "PENDING";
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
    public Long getTaskId() { return taskId; }
    public void setTaskId(Long taskId) { this.taskId = taskId; }
    public String getStepKey() { return stepKey; }
    public void setStepKey(String stepKey) { this.stepKey = stepKey; }
    public String getTitle() { return title; }
    public void setTitle(String title) { this.title = title; }
    public String getAgentRole() { return agentRole; }
    public void setAgentRole(String agentRole) { this.agentRole = agentRole; }
    public int getPriority() { return priority; }
    public void setPriority(int priority) { this.priority = priority; }
    public String getDependsOnJson() { return dependsOnJson; }
    public void setDependsOnJson(String dependsOnJson) { this.dependsOnJson = dependsOnJson; }
    public String getConflictKey() { return conflictKey; }
    public void setConflictKey(String conflictKey) { this.conflictKey = conflictKey; }
    public String getModelPolicyKey() { return modelPolicyKey; }
    public void setModelPolicyKey(String modelPolicyKey) { this.modelPolicyKey = modelPolicyKey; }
    public String getAssignedProviderCode() { return assignedProviderCode; }
    public void setAssignedProviderCode(String assignedProviderCode) { this.assignedProviderCode = assignedProviderCode; }
    public String getAssignedModelName() { return assignedModelName; }
    public void setAssignedModelName(String assignedModelName) { this.assignedModelName = assignedModelName; }
    public boolean isRequiresApproval() { return requiresApproval; }
    public void setRequiresApproval(boolean requiresApproval) { this.requiresApproval = requiresApproval; }
    public Long getPendingActionId() { return pendingActionId; }
    public void setPendingActionId(Long pendingActionId) { this.pendingActionId = pendingActionId; }
    public String getStatus() { return status; }
    public void setStatus(String status) { this.status = status; }
    public int getAttemptCount() { return attemptCount; }
    public void setAttemptCount(int attemptCount) { this.attemptCount = attemptCount; }
    public int getMaxAttempts() { return maxAttempts; }
    public void setMaxAttempts(int maxAttempts) { this.maxAttempts = maxAttempts; }
    public int getTimeoutSeconds() { return timeoutSeconds; }
    public void setTimeoutSeconds(int timeoutSeconds) { this.timeoutSeconds = timeoutSeconds; }
    public String getInputJson() { return inputJson; }
    public void setInputJson(String inputJson) { this.inputJson = inputJson; }
    public String getOutputJson() { return outputJson; }
    public void setOutputJson(String outputJson) { this.outputJson = outputJson; }
    public String getErrorMessage() { return errorMessage; }
    public void setErrorMessage(String errorMessage) { this.errorMessage = errorMessage; }
    public Instant getCreatedAt() { return createdAt; }
    public void setCreatedAt(Instant createdAt) { this.createdAt = createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(Instant updatedAt) { this.updatedAt = updatedAt; }
}
