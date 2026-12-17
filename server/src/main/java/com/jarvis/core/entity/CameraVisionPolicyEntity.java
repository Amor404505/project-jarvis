package com.jarvis.core.entity;

import jakarta.persistence.*;

import java.time.Instant;

@Entity
@Table(name = "camera_vision_policies", uniqueConstraints = {
        @UniqueConstraint(name = "uk_cvp_family_device", columnNames = {"family_id", "device_key"})
})
public class CameraVisionPolicyEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "family_id", nullable = false)
    private Long familyId = 1L;

    @Column(name = "device_key", nullable = false, length = 64)
    private String deviceKey;

    @Column(name = "protocol", nullable = false, length = 24)
    private String protocol = "RTSP";

    @Column(name = "stream_endpoint", length = 255)
    private String streamEndpoint;

    @Column(name = "authorized", nullable = false)
    private boolean authorized = false;

    @Column(name = "privacy_mode", nullable = false)
    private boolean privacyMode = true;

    @Column(name = "retention_days", nullable = false)
    private int retentionDays = 3;

    @Column(name = "enabled", nullable = false)
    private boolean enabled = false;

    @Column(name = "updated_by_user_id")
    private Long updatedByUserId;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt = Instant.now();

    @PrePersist
    @PreUpdate
    protected void onSave() {
        if (this.familyId == null || this.familyId <= 0) this.familyId = 1L;
        if (this.protocol == null || this.protocol.isBlank()) this.protocol = "RTSP";
        this.updatedAt = Instant.now();
    }

    public Long getId() { return id; }
    public Long getFamilyId() { return familyId; }
    public void setFamilyId(Long familyId) { this.familyId = (familyId != null && familyId > 0) ? familyId : 1L; }
    public String getDeviceKey() { return deviceKey; }
    public void setDeviceKey(String deviceKey) { this.deviceKey = deviceKey; }
    public String getProtocol() { return protocol; }
    public void setProtocol(String protocol) { this.protocol = protocol; }
    public String getStreamEndpoint() { return streamEndpoint; }
    public void setStreamEndpoint(String streamEndpoint) { this.streamEndpoint = streamEndpoint; }
    public boolean isAuthorized() { return authorized; }
    public void setAuthorized(boolean authorized) { this.authorized = authorized; }
    public boolean isPrivacyMode() { return privacyMode; }
    public void setPrivacyMode(boolean privacyMode) { this.privacyMode = privacyMode; }
    public int getRetentionDays() { return retentionDays; }
    public void setRetentionDays(int retentionDays) { this.retentionDays = retentionDays; }
    public boolean isEnabled() { return enabled; }
    public void setEnabled(boolean enabled) { this.enabled = enabled; }
    public Long getUpdatedByUserId() { return updatedByUserId; }
    public void setUpdatedByUserId(Long updatedByUserId) { this.updatedByUserId = updatedByUserId; }
    public Instant getUpdatedAt() { return updatedAt; }
}
