package com.jarvis.core.smarthome.entity;

import jakarta.persistence.*;

import java.time.Instant;

@Entity
@Table(name = "smart_home_scheduled_actions", indexes = {
        @Index(name = "idx_shsa_status_exec", columnList = "status, execute_at"),
        @Index(name = "idx_shsa_family_created", columnList = "family_id, created_at")
})
public class SmartHomeScheduledActionEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "family_id", nullable = false)
    private Long familyId = 1L;

    @Column(name = "user_id", nullable = false)
    private Long userId;

    @Column(nullable = false, length = 64)
    private String username;

    @Column(name = "target_type", nullable = false, length = 16)
    private String targetType = "DEVICE";

    @Column(name = "device_key", length = 64)
    private String deviceKey;

    @Column(name = "scene_key", length = 64)
    private String sceneKey;

    @Column(name = "target_name", nullable = false, length = 120)
    private String targetName;

    @Column(name = "command_json", nullable = false, columnDefinition = "TEXT")
    private String commandJson = "{}";

    @Column(name = "delay_seconds", nullable = false)
    private int delaySeconds;

    @Column(name = "execute_at", nullable = false)
    private Instant executeAt;

    @Column(nullable = false, length = 24)
    private String status = "PENDING";

    @Column(length = 255)
    private String reason;

    @Column(name = "result_message", length = 500)
    private String resultMessage;

    @Column(nullable = false, length = 32)
    private String source = "WEB_UI";

    @Column(name = "created_at", nullable = false)
    private Instant createdAt = Instant.now();

    @Column(name = "executed_at")
    private Instant executedAt;

    @PrePersist
    protected void onCreate() {
        Instant now = Instant.now();
        if (this.familyId == null || this.familyId <= 0) this.familyId = 1L;
        if (this.status == null || this.status.isBlank()) this.status = "PENDING";
        if (this.targetType == null || this.targetType.isBlank()) this.targetType = "DEVICE";
        if (this.commandJson == null || this.commandJson.isBlank()) this.commandJson = "{}";
        if (this.source == null || this.source.isBlank()) this.source = "WEB_UI";
        if (this.createdAt == null) this.createdAt = now;
    }

    public Long getId() { return id; }
    public Long getFamilyId() { return familyId; }
    public void setFamilyId(Long familyId) { this.familyId = (familyId != null && familyId > 0) ? familyId : 1L; }
    public Long getUserId() { return userId; }
    public void setUserId(Long userId) { this.userId = userId; }
    public String getUsername() { return username; }
    public void setUsername(String username) { this.username = username; }
    public String getTargetType() { return targetType; }
    public void setTargetType(String targetType) { this.targetType = targetType; }
    public String getDeviceKey() { return deviceKey; }
    public void setDeviceKey(String deviceKey) { this.deviceKey = deviceKey; }
    public String getSceneKey() { return sceneKey; }
    public void setSceneKey(String sceneKey) { this.sceneKey = sceneKey; }
    public String getTargetName() { return targetName; }
    public void setTargetName(String targetName) { this.targetName = targetName; }
    public String getCommandJson() { return commandJson; }
    public void setCommandJson(String commandJson) { this.commandJson = commandJson; }
    public int getDelaySeconds() { return delaySeconds; }
    public void setDelaySeconds(int delaySeconds) { this.delaySeconds = delaySeconds; }
    public Instant getExecuteAt() { return executeAt; }
    public void setExecuteAt(Instant executeAt) { this.executeAt = executeAt; }
    public String getStatus() { return status; }
    public void setStatus(String status) { this.status = status; }
    public String getReason() { return reason; }
    public void setReason(String reason) { this.reason = reason; }
    public String getResultMessage() { return resultMessage; }
    public void setResultMessage(String resultMessage) { this.resultMessage = resultMessage; }
    public String getSource() { return source; }
    public void setSource(String source) { this.source = source; }
    public Instant getCreatedAt() { return createdAt; }
    public Instant getExecutedAt() { return executedAt; }
    public void setExecutedAt(Instant executedAt) { this.executedAt = executedAt; }
}
