package com.jarvis.core.smarthome.entity;

import jakarta.persistence.*;
import java.time.Instant;

@Entity
@Table(
        name = "smart_home_scenes",
        uniqueConstraints = {
                @UniqueConstraint(name = "uk_shs_scene_key", columnNames = "scene_key")
        }
)
public class SmartHomeSceneEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "family_id", nullable = false)
    private Long familyId = 1L;

    @Column(name = "scene_key", nullable = false, length = 48)
    private String sceneKey;

    @Column(name = "name", nullable = false, length = 64)
    private String name;

    @Column(name = "description", nullable = false, length = 255)
    private String description = "";

    @Column(name = "icon", nullable = false, length = 32)
    private String icon = "sparkles";

    @Lob
    @Column(name = "actions_json", nullable = false, columnDefinition = "LONGTEXT")
    private String actionsJson = "[]";

    @Column(name = "enabled", nullable = false)
    private boolean enabled = true;

    @Column(name = "system_preset", nullable = false)
    private boolean systemPreset = false;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt = Instant.now();

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt = Instant.now();

    @PrePersist
    protected void onCreate() {
        Instant now = Instant.now();
        if (this.familyId == null || this.familyId <= 0) this.familyId = 1L;
        if (this.description == null) this.description = "";
        if (this.icon == null || this.icon.isBlank()) this.icon = "sparkles";
        if (this.actionsJson == null || this.actionsJson.isBlank()) this.actionsJson = "[]";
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
    public String getSceneKey() { return sceneKey; }
    public void setSceneKey(String sceneKey) { this.sceneKey = sceneKey; }
    public String getName() { return name; }
    public void setName(String name) { this.name = name; }
    public String getDescription() { return description; }
    public void setDescription(String description) { this.description = description; }
    public String getIcon() { return icon; }
    public void setIcon(String icon) { this.icon = icon; }
    public String getActionsJson() { return actionsJson; }
    public void setActionsJson(String actionsJson) { this.actionsJson = actionsJson; }
    public boolean isEnabled() { return enabled; }
    public void setEnabled(boolean enabled) { this.enabled = enabled; }
    public boolean isSystemPreset() { return systemPreset; }
    public void setSystemPreset(boolean systemPreset) { this.systemPreset = systemPreset; }
    public Instant getCreatedAt() { return createdAt; }
    public void setCreatedAt(Instant createdAt) { this.createdAt = createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(Instant updatedAt) { this.updatedAt = updatedAt; }
}
