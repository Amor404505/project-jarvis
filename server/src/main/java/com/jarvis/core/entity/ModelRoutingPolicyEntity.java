package com.jarvis.core.entity;

import jakarta.persistence.*;

import java.time.Instant;

@Entity
@Table(
        name = "model_routing_policies",
        uniqueConstraints = @UniqueConstraint(name = "uk_mrp_scene_key", columnNames = "scene_key"),
        indexes = {
                @Index(name = "idx_mrp_primary", columnList = "primary_provider_id"),
                @Index(name = "idx_mrp_fallback", columnList = "fallback_provider_id")
        }
)
public class ModelRoutingPolicyEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "scene_key", nullable = false, length = 48)
    private String sceneKey;

    @Column(name = "description", nullable = false, length = 160)
    private String description;

    @Column(name = "primary_provider_id")
    private Long primaryProviderId;

    @Column(name = "fallback_provider_id")
    private Long fallbackProviderId;

    @Column(name = "require_tools", nullable = false)
    private boolean requireTools = false;

    @Column(name = "max_retries", nullable = false)
    private int maxRetries = 1;

    @Column(name = "enabled", nullable = false)
    private boolean enabled = true;

    @Column(name = "updated_by_user_id")
    private Long updatedByUserId;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt = Instant.now();

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt = Instant.now();

    @PrePersist
    protected void onCreate() {
        Instant now = Instant.now();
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
    public String getSceneKey() { return sceneKey; }
    public void setSceneKey(String sceneKey) { this.sceneKey = sceneKey; }
    public String getDescription() { return description; }
    public void setDescription(String description) { this.description = description; }
    public Long getPrimaryProviderId() { return primaryProviderId; }
    public void setPrimaryProviderId(Long primaryProviderId) { this.primaryProviderId = primaryProviderId; }
    public Long getFallbackProviderId() { return fallbackProviderId; }
    public void setFallbackProviderId(Long fallbackProviderId) { this.fallbackProviderId = fallbackProviderId; }
    public boolean isRequireTools() { return requireTools; }
    public void setRequireTools(boolean requireTools) { this.requireTools = requireTools; }
    public int getMaxRetries() { return maxRetries; }
    public void setMaxRetries(int maxRetries) { this.maxRetries = maxRetries; }
    public boolean isEnabled() { return enabled; }
    public void setEnabled(boolean enabled) { this.enabled = enabled; }
    public Long getUpdatedByUserId() { return updatedByUserId; }
    public void setUpdatedByUserId(Long updatedByUserId) { this.updatedByUserId = updatedByUserId; }
    public Instant getCreatedAt() { return createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(Instant updatedAt) { this.updatedAt = updatedAt; }
}
