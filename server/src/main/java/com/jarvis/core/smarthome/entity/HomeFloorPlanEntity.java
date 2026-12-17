package com.jarvis.core.smarthome.entity;

import jakarta.persistence.*;
import java.time.Instant;

@Entity
@Table(
        name = "home_floor_plans",
        indexes = {
                @Index(name = "idx_hfp_active", columnList = "is_active, version_no")
        },
        uniqueConstraints = {
                @UniqueConstraint(name = "uk_hfp_plan_key", columnNames = "plan_key")
        }
)
public class HomeFloorPlanEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "plan_key", nullable = false, length = 64)
    private String planKey;

    @Column(name = "name", nullable = false, length = 80)
    private String name;

    @Column(name = "description", nullable = false, length = 255)
    private String description = "";

    @Column(name = "source_type", nullable = false, length = 32)
    private String sourceType = "SAMPLE_TEMPLATE";

    @Column(name = "image_ref", length = 255)
    private String imageRef;

    @Column(name = "is_sample", nullable = false)
    private boolean sample = true;

    @Column(name = "is_active", nullable = false)
    private boolean active = false;

    @Column(name = "version_no", nullable = false)
    private int versionNo = 1;

    @Column(name = "width_meters", nullable = false)
    private double widthMeters = 13.6;

    @Column(name = "depth_meters", nullable = false)
    private double depthMeters = 11.4;

    @Column(name = "style_preset", nullable = false, length = 32)
    private String stylePreset = "modern_warm";

    @Lob
    @Column(name = "layout_json", nullable = false, columnDefinition = "LONGTEXT")
    private String layoutJson = "{}";

    @Column(name = "created_by_user_id")
    private Long createdByUserId;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt = Instant.now();

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt = Instant.now();

    @PrePersist
    protected void onCreate() {
        Instant now = Instant.now();
        if (this.description == null) this.description = "";
        if (this.sourceType == null || this.sourceType.isBlank()) this.sourceType = "SAMPLE_TEMPLATE";
        if (this.stylePreset == null || this.stylePreset.isBlank()) this.stylePreset = "modern_warm";
        if (this.layoutJson == null || this.layoutJson.isBlank()) this.layoutJson = "{}";
        if (this.createdAt == null) this.createdAt = now;
        if (this.updatedAt == null) this.updatedAt = now;
    }

    @PreUpdate
    protected void onUpdate() {
        this.updatedAt = Instant.now();
    }

    public Long getId() { return id; }
    public String getPlanKey() { return planKey; }
    public void setPlanKey(String planKey) { this.planKey = planKey; }
    public String getName() { return name; }
    public void setName(String name) { this.name = name; }
    public String getDescription() { return description; }
    public void setDescription(String description) { this.description = description; }
    public String getSourceType() { return sourceType; }
    public void setSourceType(String sourceType) { this.sourceType = sourceType; }
    public String getImageRef() { return imageRef; }
    public void setImageRef(String imageRef) { this.imageRef = imageRef; }
    public boolean isSample() { return sample; }
    public void setSample(boolean sample) { this.sample = sample; }
    public boolean isActive() { return active; }
    public void setActive(boolean active) { this.active = active; }
    public int getVersionNo() { return versionNo; }
    public void setVersionNo(int versionNo) { this.versionNo = versionNo; }
    public double getWidthMeters() { return widthMeters; }
    public void setWidthMeters(double widthMeters) { this.widthMeters = widthMeters; }
    public double getDepthMeters() { return depthMeters; }
    public void setDepthMeters(double depthMeters) { this.depthMeters = depthMeters; }
    public String getStylePreset() { return stylePreset; }
    public void setStylePreset(String stylePreset) { this.stylePreset = stylePreset; }
    public String getLayoutJson() { return layoutJson; }
    public void setLayoutJson(String layoutJson) { this.layoutJson = layoutJson; }
    public Long getCreatedByUserId() { return createdByUserId; }
    public void setCreatedByUserId(Long createdByUserId) { this.createdByUserId = createdByUserId; }
    public Instant getCreatedAt() { return createdAt; }
    public void setCreatedAt(Instant createdAt) { this.createdAt = createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(Instant updatedAt) { this.updatedAt = updatedAt; }
}
