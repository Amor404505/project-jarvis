package com.jarvis.core.repository;

import com.jarvis.core.entity.PendingAction;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.List;
import java.util.Optional;

public interface PendingActionRepository extends JpaRepository<PendingAction, Long> {
    List<PendingAction> findByUserIdAndStatusOrderByCreatedAtDesc(Long userId, String status);
    List<PendingAction> findByFamilyIdAndStatusOrderByCreatedAtDesc(Long familyId, String status);
    List<PendingAction> findByFamilyIdAndTargetDeviceKeyAndStatusOrderByCreatedAtDesc(Long familyId, String targetDeviceKey, String status);
    List<PendingAction> findByStatusOrderByCreatedAtDesc(String status);
    Optional<PendingAction> findByIdAndUserId(Long id, Long userId);
    Optional<PendingAction> findByActionKey(String actionKey);

    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Transactional
    @Query("""
            UPDATE PendingAction p
               SET p.status = 'EXECUTING',
                   p.approvedByUserId = :approverId,
                   p.approvedByUsername = :approverUsername,
                   p.version = p.version + 1
             WHERE p.id = :id
               AND p.status = 'PENDING'
               AND (p.expiresAt IS NULL OR p.expiresAt > :now)
            """)
    int claimForExecution(
            @Param("id") Long id,
            @Param("approverId") Long approverId,
            @Param("approverUsername") String approverUsername,
            @Param("now") Instant now
    );

    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Transactional
    @Query("""
            UPDATE PendingAction p
               SET p.status = 'APPROVED',
                   p.resolvedAt = :now,
                   p.approvedByUserId = :approverId,
                   p.approvedByUsername = :approverUsername,
                   p.executionResult = '审批通过并已执行',
                   p.version = p.version + 1
             WHERE p.id = :id
               AND p.status = 'PENDING'
               AND (p.expiresAt IS NULL OR p.expiresAt > :now)
            """)
    int claimForDirectApproval(
            @Param("id") Long id,
            @Param("approverId") Long approverId,
            @Param("approverUsername") String approverUsername,
            @Param("now") Instant now
    );

    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Transactional
    @Query("""
            UPDATE PendingAction p
               SET p.status = 'REJECTED',
                   p.resolvedAt = :now,
                   p.approvedByUserId = :approverId,
                   p.approvedByUsername = :approverUsername,
                   p.executionResult = :reason,
                   p.version = p.version + 1
             WHERE p.id = :id
               AND p.status = 'PENDING'
               AND (p.expiresAt IS NULL OR p.expiresAt > :now)
            """)
    int claimForRejection(
            @Param("id") Long id,
            @Param("approverId") Long approverId,
            @Param("approverUsername") String approverUsername,
            @Param("now") Instant now,
            @Param("reason") String reason
    );

    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Transactional
    @Query("""
            UPDATE PendingAction p
               SET p.status = 'EXPIRED',
                   p.resolvedAt = :now,
                   p.executionResult = :reason,
                   p.version = p.version + 1
             WHERE p.id = :id
               AND p.status = 'PENDING'
               AND p.expiresAt IS NOT NULL
               AND p.expiresAt <= :now
            """)
    int markExpiredIfPending(
            @Param("id") Long id,
            @Param("now") Instant now,
            @Param("reason") String reason
    );

    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Transactional
    @Query("""
            UPDATE PendingAction p
               SET p.status = 'EXPIRED',
                   p.resolvedAt = :now,
                   p.executionResult = :reason,
                   p.version = p.version + 1
             WHERE p.familyId = :familyId
               AND p.status = 'PENDING'
               AND p.expiresAt IS NOT NULL
               AND p.expiresAt <= :now
            """)
    int markOverduePendingAsExpiredForFamily(
            @Param("familyId") Long familyId,
            @Param("now") Instant now,
            @Param("reason") String reason
    );
}
