package com.jarvis.core.entity;

import jakarta.persistence.*;

import java.time.Instant;

@Entity
@Table(name = "edu_profiles", indexes = {
        @Index(name = "idx_ep_family_user", columnList = "family_id, user_id")
})
public class EduProfileEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "family_id", nullable = false)
    private Long familyId = 1L;

    @Column(name = "user_id", nullable = false)
    private Long userId;

    @Column(name = "child_name", nullable = false, length = 64)
    private String childName;

    @Column(name = "age_years", nullable = false)
    private int ageYears = 8;

    @Column(name = "grade_level", nullable = false, length = 32)
    private String gradeLevel = "三年级";

    @Column(name = "semester", nullable = false, length = 16)
    private String semester = "UPPER";

    @Column(name = "daily_limit_minutes", nullable = false)
    private int dailyLimitMinutes = 45;

    @Column(name = "used_today_minutes", nullable = false)
    private int usedTodayMinutes = 0;

    @Column(name = "safe_mode_enforced", nullable = false)
    private boolean safeModeEnforced = true;

    @Column(name = "pet_stars", nullable = false)
    private int petStars = 0;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt = Instant.now();

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt = Instant.now();

    @PrePersist
    protected void onCreate() {
        Instant now = Instant.now();
        if (this.familyId == null || this.familyId <= 0) this.familyId = 1L;
        if (this.semester == null || this.semester.isBlank()) this.semester = "UPPER";
        if (this.createdAt == null) this.createdAt = now;
        if (this.updatedAt == null) this.updatedAt = now;
    }

    @PreUpdate
    protected void onUpdate() {
        this.updatedAt = Instant.now();
    }

    public Long getId() { return id; }
    public Long getFamilyId() { return familyId; }
    public void setFamilyId(Long familyId) { this.familyId = (familyId != null && familyId > 0) ? familyId : 1L; }
    public Long getUserId() { return userId; }
    public void setUserId(Long userId) { this.userId = userId; }
    public String getChildName() { return childName; }
    public void setChildName(String childName) { this.childName = childName; }
    public int getAgeYears() { return ageYears; }
    public void setAgeYears(int ageYears) { this.ageYears = ageYears; }
    public String getGradeLevel() { return gradeLevel; }
    public void setGradeLevel(String gradeLevel) { this.gradeLevel = gradeLevel; }
    public String getSemester() { return semester; }
    public void setSemester(String semester) { this.semester = (semester != null && !semester.isBlank()) ? semester : "UPPER"; }
    public int getDailyLimitMinutes() { return dailyLimitMinutes; }
    public void setDailyLimitMinutes(int dailyLimitMinutes) { this.dailyLimitMinutes = dailyLimitMinutes; }
    public int getUsedTodayMinutes() { return usedTodayMinutes; }
    public void setUsedTodayMinutes(int usedTodayMinutes) { this.usedTodayMinutes = usedTodayMinutes; }
    public boolean isSafeModeEnforced() { return safeModeEnforced; }
    public void setSafeModeEnforced(boolean safeModeEnforced) { this.safeModeEnforced = safeModeEnforced; }
    public int getPetStars() { return petStars; }
    public void setPetStars(int petStars) { this.petStars = Math.max(0, petStars); }
    public Instant getCreatedAt() { return createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }
}
