package com.jarvis.core.entity;

import jakarta.persistence.*;

import java.time.Instant;

@Entity
@Table(
        name = "model_budget_policies",
        uniqueConstraints = {
                @UniqueConstraint(name = "uk_mbp_family_scope", columnNames = {"family_id", "scope_key"})
        }
)
public class ModelBudgetPolicyEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "family_id", nullable = false)
    private Long familyId = 1L;

    @Column(name = "scope_key", nullable = false, length = 64)
    private String scopeKey = "global";

    @Column(name = "daily_token_limit", nullable = false)
    private long dailyTokenLimit = 500_000L;

    @Column(name = "monthly_token_limit", nullable = false)
    private long monthlyTokenLimit = 10_000_000L;

    @Column(name = "daily_cost_limit", nullable = false)
    private double dailyCostLimit = 20.0;

    @Column(name = "monthly_cost_limit", nullable = false)
    private double monthlyCostLimit = 300.0;

    @Column(name = "exceed_action", nullable = false, length = 24)
    private String exceedAction = "WARN";

    @Column(name = "enabled", nullable = false)
    private boolean enabled = true;

    @Column(name = "updated_by_user_id")
    private Long updatedByUserId;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt = Instant.now();

    @PrePersist
    @PreUpdate
    protected void onSave() {
        if (this.familyId == null || this.familyId <= 0) this.familyId = 1L;
        if (this.scopeKey == null || this.scopeKey.isBlank()) this.scopeKey = "global";
        if (this.exceedAction == null || this.exceedAction.isBlank()) this.exceedAction = "WARN";
        this.updatedAt = Instant.now();
    }

    public Long getId() { return id; }
    public Long getFamilyId() { return familyId; }
    public void setFamilyId(Long familyId) { this.familyId = (familyId != null && familyId > 0) ? familyId : 1L; }
    public String getScopeKey() { return scopeKey; }
    public void setScopeKey(String scopeKey) { this.scopeKey = scopeKey; }
    public long getDailyTokenLimit() { return dailyTokenLimit; }
    public void setDailyTokenLimit(long dailyTokenLimit) { this.dailyTokenLimit = dailyTokenLimit; }
    public long getMonthlyTokenLimit() { return monthlyTokenLimit; }
    public void setMonthlyTokenLimit(long monthlyTokenLimit) { this.monthlyTokenLimit = monthlyTokenLimit; }
    public double getDailyCostLimit() { return dailyCostLimit; }
    public void setDailyCostLimit(double dailyCostLimit) { this.dailyCostLimit = dailyCostLimit; }
    public double getMonthlyCostLimit() { return monthlyCostLimit; }
    public void setMonthlyCostLimit(double monthlyCostLimit) { this.monthlyCostLimit = monthlyCostLimit; }
    public String getExceedAction() { return exceedAction; }
    public void setExceedAction(String exceedAction) { this.exceedAction = exceedAction; }
    public boolean isEnabled() { return enabled; }
    public void setEnabled(boolean enabled) { this.enabled = enabled; }
    public Long getUpdatedByUserId() { return updatedByUserId; }
    public void setUpdatedByUserId(Long updatedByUserId) { this.updatedByUserId = updatedByUserId; }
    public Instant getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(Instant updatedAt) { this.updatedAt = updatedAt; }
}
