package com.jarvis.core.smarthome.entity;

import jakarta.persistence.*;
import java.time.Instant;

@Entity
@Table(
        name = "smart_home_rooms",
        indexes = {
                @Index(name = "idx_shr_sort", columnList = "sort_order")
        },
        uniqueConstraints = {
                @UniqueConstraint(name = "uk_shr_code", columnNames = "code")
        }
)
public class SmartHomeRoomEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "family_id", nullable = false)
    private Long familyId = 1L;

    @Column(name = "code", nullable = false, length = 48)
    private String code;

    @Column(name = "name", nullable = false, length = 64)
    private String name;

    @Column(name = "room_type", nullable = false, length = 32)
    private String roomType = "room";

    @Column(name = "floor_level", nullable = false)
    private int floorLevel = 1;

    @Column(name = "area_sqm", nullable = false)
    private double areaSqm = 12.0;

    @Lob
    @Column(name = "layout_json", columnDefinition = "LONGTEXT")
    private String layoutJson;

    @Column(name = "sort_order", nullable = false)
    private int sortOrder = 100;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt = Instant.now();

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt = Instant.now();

    @PrePersist
    protected void onCreate() {
        Instant now = Instant.now();
        if (this.familyId == null || this.familyId <= 0) this.familyId = 1L;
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
    public String getCode() { return code; }
    public void setCode(String code) { this.code = code; }
    public String getName() { return name; }
    public void setName(String name) { this.name = name; }
    public String getRoomType() { return roomType; }
    public void setRoomType(String roomType) { this.roomType = roomType; }
    public int getFloorLevel() { return floorLevel; }
    public void setFloorLevel(int floorLevel) { this.floorLevel = floorLevel; }
    public double getAreaSqm() { return areaSqm; }
    public void setAreaSqm(double areaSqm) { this.areaSqm = areaSqm; }
    public String getLayoutJson() { return layoutJson; }
    public void setLayoutJson(String layoutJson) { this.layoutJson = layoutJson; }
    public int getSortOrder() { return sortOrder; }
    public void setSortOrder(int sortOrder) { this.sortOrder = sortOrder; }
    public Instant getCreatedAt() { return createdAt; }
    public void setCreatedAt(Instant createdAt) { this.createdAt = createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(Instant updatedAt) { this.updatedAt = updatedAt; }
}
