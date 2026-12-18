package com.jarvis.core.smarthome.entity;

import jakarta.persistence.*;
import java.time.Instant;

/**
 * 户型不可变历史版本快照实体，支持历史查看、一键恢复与并发版本防覆盖校验。
 */
@Entity
@Table(
        name = "home_floor_plan_versions",
        indexes = {
                @Index(name = "idx_hfpv_key_ver", columnList = "plan_key, version_no")
        },
        uniqueConstraints = {
                @UniqueConstraint(name = "uk_hfpv_plan_ver", columnNames = {"floor_plan_id", "version_no"})
        }
)
public class HomeFloorPlanVersionEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "floor_plan_id", nullable = false)
    private Long floorPlanId;

    @Column(name = "plan_key", nullable = false, length = 64)
    private String planKey;

    @Column(name = "version_no", nullable = false)
    private int versionNo;

    @Column(name = "name", nullable = false, length = 80)
    private String name;

    @Column(name = "change_summary", nullable = false, length = 255)
    private String changeSummary = "";

    @Column(name = "source_type", nullable = false, length = 32)
    private String sourceType = "CUSTOM_JSON";

    @Column(name = "width_meters", nullable = false)
    private double widthMeters = 13.6;

    @Column(name = "depth_meters", nullable = false)
    private double depthMeters = 13.4;

    @Column(name = "style_preset", nullable = false, length = 32)
    private String stylePreset = "modern_warm";

    @Lob
    @Column(name = "layout_json", nullable = false, columnDefinition = "LONGTEXT")
    private String layoutJson = "{}";

    @Column(name = "created_by_user_id")
    private Long createdByUserId;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt = Instant.now();

    @PrePersist
    protected void onCreate() {
        if (this.changeSummary == null) this.changeSummary = "";
        if (this.sourceType == null || this.sourceType.isBlank()) this.sourceType = "CUSTOM_JSON";
        if (this.stylePreset == null || this.stylePreset.isBlank()) this.stylePreset = "modern_warm";
        if (this.layoutJson == null || this.layoutJson.isBlank()) this.layoutJson = "{}";
        if (this.createdAt == null) this.createdAt = Instant.now();
    }

    public Long getId() { return id; }
    public Long getFloorPlanId() { return floorPlanId; }
    public void setFloorPlanId(Long floorPlanId) { this.floorPlanId = floorPlanId; }
    public String getPlanKey() { return planKey; }
    public void setPlanKey(String planKey) { this.planKey = planKey; }
    public int getVersionNo() { return versionNo; }
    public void setVersionNo(int versionNo) { this.versionNo = versionNo; }
    public String getName() { return name; }
    public void setName(String name) { this.name = name; }
    public String getChangeSummary() { return changeSummary; }
    public void setChangeSummary(String changeSummary) { this.changeSummary = changeSummary; }
    public String getSourceType() { return sourceType; }
    public void setSourceType(String sourceType) { this.sourceType = sourceType; }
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
}
