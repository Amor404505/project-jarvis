package com.jarvis.core.entity;

import jakarta.persistence.*;
import java.time.Instant;

@Entity
@Table(
        name = "family_invites",
        uniqueConstraints = {
                @UniqueConstraint(name = "uk_fi_code", columnNames = {"invite_code"})
        }
)
public class FamilyInviteEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "family_id", nullable = false)
    private Long familyId;

    @Column(name = "invite_code", nullable = false, length = 48)
    private String inviteCode;

    @Column(name = "target_role", nullable = false, length = 24)
    private String targetRole = "MEMBER";

    @Column(name = "created_by_user_id", nullable = false)
    private Long createdByUserId;

    @Column(name = "used_by_user_id")
    private Long usedByUserId;

    @Column(name = "used", nullable = false)
    private boolean used = false;

    @Column(name = "expires_at", nullable = false)
    private Instant expiresAt = Instant.now();

    @Column(name = "created_at", nullable = false)
    private Instant createdAt = Instant.now();

    public Long getId() { return id; }
    public Long getFamilyId() { return familyId; }
    public void setFamilyId(Long familyId) { this.familyId = familyId; }
    public String getInviteCode() { return inviteCode; }
    public void setInviteCode(String inviteCode) { this.inviteCode = inviteCode; }
    public String getTargetRole() { return targetRole; }
    public void setTargetRole(String targetRole) { this.targetRole = targetRole; }
    public Long getCreatedByUserId() { return createdByUserId; }
    public void setCreatedByUserId(Long createdByUserId) { this.createdByUserId = createdByUserId; }
    public Long getUsedByUserId() { return usedByUserId; }
    public void setUsedByUserId(Long usedByUserId) { this.usedByUserId = usedByUserId; }
    public boolean isUsed() { return used; }
    public void setUsed(boolean used) { this.used = used; }
    public Instant getExpiresAt() { return expiresAt; }
    public void setExpiresAt(Instant expiresAt) { this.expiresAt = expiresAt; }
    public Instant getCreatedAt() { return createdAt; }
    public void setCreatedAt(Instant createdAt) { this.createdAt = createdAt; }
}
