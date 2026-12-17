package com.jarvis.core.entity;

import jakarta.persistence.*;
import java.time.Instant;

@Entity
@Table(name = "pending_actions", indexes = @Index(name = "idx_action_user", columnList = "userId"))
public class PendingAction {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, length = 32)
    private String actionKey;

    @Column(nullable = false)
    private Long userId;

    @Column(name = "family_id", nullable = false)
    private Long familyId = 1L;

    @Column(name = "target_device_key", length = 64)
    private String targetDeviceKey;

    @Column(nullable = false)
    private Long conversationId;

    @Column(nullable = false, length = 64)
    private String actionType;

    @Column(nullable = false, length = 500)
    private String description;

    @Lob
    @Column(columnDefinition = "TEXT")
    private String argumentsJson;

    @Column(nullable = false, length = 24)
    private String status = "PENDING";

    @Version
    @Column(nullable = false)
    private Long version = 0L;

    @Column(nullable = false)
    private Instant createdAt = Instant.now();

    @Column(name = "expires_at")
    private Instant expiresAt;

    private Instant resolvedAt;

    @Column(name = "approved_by_user_id")
    private Long approvedByUserId;

    @Column(name = "approved_by_username", length = 64)
    private String approvedByUsername;

    @Column(name = "execution_result", length = 500)
    private String executionResult;

    @PrePersist
    protected void onCreate() {
        Instant now = Instant.now();
        if (this.createdAt == null) this.createdAt = now;
        if (this.familyId == null || this.familyId <= 0) this.familyId = 1L;
        if (this.version == null) this.version = 0L;
        if (this.expiresAt == null) this.expiresAt = this.createdAt.plusSeconds(900L);
    }

    public Long getId() { return id; }
    public String getActionKey() { return actionKey; }
    public void setActionKey(String actionKey) { this.actionKey = actionKey; }
    public Long getUserId() { return userId; }
    public void setUserId(Long userId) { this.userId = userId; }
    public Long getFamilyId() { return familyId != null && familyId > 0 ? familyId : 1L; }
    public void setFamilyId(Long familyId) { this.familyId = (familyId != null && familyId > 0) ? familyId : 1L; }
    public String getTargetDeviceKey() { return targetDeviceKey; }
    public void setTargetDeviceKey(String targetDeviceKey) { this.targetDeviceKey = targetDeviceKey; }
    public Long getConversationId() { return conversationId; }
    public void setConversationId(Long conversationId) { this.conversationId = conversationId; }
    public String getActionType() { return actionType; }
    public void setActionType(String actionType) { this.actionType = actionType; }
    public String getDescription() { return description; }
    public void setDescription(String description) { this.description = description; }
    public String getArgumentsJson() { return argumentsJson; }
    public void setArgumentsJson(String argumentsJson) { this.argumentsJson = argumentsJson; }
    public String getStatus() { return status; }
    public void setStatus(String status) { this.status = status; }
    public Long getVersion() { return version; }
    public void setVersion(Long version) { this.version = version; }
    public Instant getCreatedAt() { return createdAt; }
    public void setCreatedAt(Instant createdAt) { this.createdAt = createdAt; }
    public Instant getExpiresAt() { return expiresAt; }
    public void setExpiresAt(Instant expiresAt) { this.expiresAt = expiresAt; }
    public Instant getResolvedAt() { return resolvedAt; }
    public void setResolvedAt(Instant resolvedAt) { this.resolvedAt = resolvedAt; }
    public Long getApprovedByUserId() { return approvedByUserId; }
    public void setApprovedByUserId(Long approvedByUserId) { this.approvedByUserId = approvedByUserId; }
    public String getApprovedByUsername() { return approvedByUsername; }
    public void setApprovedByUsername(String approvedByUsername) { this.approvedByUsername = approvedByUsername; }
    public String getExecutionResult() { return executionResult; }
    public void setExecutionResult(String executionResult) { this.executionResult = executionResult; }
}
