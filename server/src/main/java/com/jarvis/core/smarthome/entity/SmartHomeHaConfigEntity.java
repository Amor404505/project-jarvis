package com.jarvis.core.smarthome.entity;

import jakarta.persistence.*;
import java.time.Instant;

@Entity
@Table(name = "smart_home_ha_configs")
public class SmartHomeHaConfigEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "family_id", nullable = false)
    private Long familyId = 1L;

    @Column(name = "base_url", nullable = false, length = 255)
    private String baseUrl = "";

    @Lob
    @Column(name = "token_encrypted", columnDefinition = "TEXT")
    private String tokenEncrypted;

    @Column(name = "token_mask", length = 32)
    private String tokenMask;

    @Column(name = "enabled", nullable = false)
    private boolean enabled = false;

    @Column(name = "verify_ssl", nullable = false)
    private boolean verifySsl = true;

    @Column(name = "sync_interval_sec", nullable = false)
    private int syncIntervalSec = 30;

    @Column(name = "last_sync_status", nullable = false, length = 24)
    private String lastSyncStatus = "NOT_CONFIGURED";

    @Column(name = "last_sync_message", length = 255)
    private String lastSyncMessage;

    @Column(name = "last_synced_at")
    private Instant lastSyncedAt;

    @Column(name = "updated_by_user_id")
    private Long updatedByUserId;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt = Instant.now();

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt = Instant.now();

    @PrePersist
    protected void onCreate() {
        Instant now = Instant.now();
        if (this.familyId == null || this.familyId <= 0) this.familyId = 1L;
        if (this.baseUrl == null) this.baseUrl = "";
        if (this.lastSyncStatus == null || this.lastSyncStatus.isBlank()) this.lastSyncStatus = "NOT_CONFIGURED";
        if (this.createdAt == null) this.createdAt = now;
        if (this.updatedAt == null) this.updatedAt = now;
    }

    @PreUpdate
    protected void onUpdate() {
        this.updatedAt = Instant.now();
    }

    public Long getId() { return id; }
    public Long getFamilyId() { return familyId != null && familyId > 0 ? familyId : 1L; }
    public void setFamilyId(Long familyId) { this.familyId = (familyId != null && familyId > 0) ? familyId : 1L; }
    public String getBaseUrl() { return baseUrl; }
    public void setBaseUrl(String baseUrl) { this.baseUrl = baseUrl; }
    public String getTokenEncrypted() { return tokenEncrypted; }
    public void setTokenEncrypted(String tokenEncrypted) { this.tokenEncrypted = tokenEncrypted; }
    public String getTokenMask() { return tokenMask; }
    public void setTokenMask(String tokenMask) { this.tokenMask = tokenMask; }
    public boolean isEnabled() { return enabled; }
    public void setEnabled(boolean enabled) { this.enabled = enabled; }
    public boolean isVerifySsl() { return verifySsl; }
    public void setVerifySsl(boolean verifySsl) { this.verifySsl = verifySsl; }
    public int getSyncIntervalSec() { return syncIntervalSec; }
    public void setSyncIntervalSec(int syncIntervalSec) { this.syncIntervalSec = syncIntervalSec; }
    public String getLastSyncStatus() { return lastSyncStatus; }
    public void setLastSyncStatus(String lastSyncStatus) { this.lastSyncStatus = lastSyncStatus; }
    public String getLastSyncMessage() { return lastSyncMessage; }
    public void setLastSyncMessage(String lastSyncMessage) { this.lastSyncMessage = lastSyncMessage; }
    public Instant getLastSyncedAt() { return lastSyncedAt; }
    public void setLastSyncedAt(Instant lastSyncedAt) { this.lastSyncedAt = lastSyncedAt; }
    public Long getUpdatedByUserId() { return updatedByUserId; }
    public void setUpdatedByUserId(Long updatedByUserId) { this.updatedByUserId = updatedByUserId; }
    public Instant getCreatedAt() { return createdAt; }
    public void setCreatedAt(Instant createdAt) { this.createdAt = createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(Instant updatedAt) { this.updatedAt = updatedAt; }
}
