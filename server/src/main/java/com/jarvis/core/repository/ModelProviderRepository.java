package com.jarvis.core.repository;

import com.jarvis.core.entity.ModelProviderEntity;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.List;

public interface ModelProviderRepository extends JpaRepository<ModelProviderEntity, Long> {

    @Query("""
            SELECT m FROM ModelProviderEntity m
            WHERE m.ownerUserId IS NULL OR m.ownerUserId = :userId
            ORDER BY m.priority ASC, m.id ASC
            """)
    List<ModelProviderEntity> findVisibleByUserId(@Param("userId") Long userId);

    @Query("""
            SELECT m FROM ModelProviderEntity m
            WHERE (m.ownerUserId IS NULL OR m.ownerUserId = :userId)
              AND m.enabled = true
              AND m.isDefault = true
            ORDER BY CASE WHEN m.ownerUserId IS NOT NULL THEN 0 ELSE 1 END, m.priority ASC, m.id ASC
            """)
    List<ModelProviderEntity> findEnabledDefaultsVisibleToUser(@Param("userId") Long userId);

    @Query("""
            SELECT m FROM ModelProviderEntity m
            WHERE (m.ownerUserId IS NULL OR m.ownerUserId = :userId)
              AND m.enabled = true
              AND LOWER(m.providerCode) = LOWER(:providerCode)
            ORDER BY CASE WHEN m.ownerUserId IS NOT NULL THEN 0 ELSE 1 END,
                     CASE WHEN m.isDefault = true THEN 0 ELSE 1 END,
                     m.priority ASC, m.id ASC
            """)
    List<ModelProviderEntity> findEnabledByProviderCodeVisibleToUser(
            @Param("userId") Long userId,
            @Param("providerCode") String providerCode
    );

    @Modifying
    @Query("""
            UPDATE ModelProviderEntity m
            SET m.isDefault = false, m.updatedAt = :now
            WHERE m.ownerUserId = :ownerUserId AND m.isDefault = true
              AND (:excludeId IS NULL OR m.id <> :excludeId)
            """)
    int clearDefaultForUser(
            @Param("ownerUserId") Long ownerUserId,
            @Param("excludeId") Long excludeId,
            @Param("now") Instant now
    );

    @Modifying
    @Query("""
            UPDATE ModelProviderEntity m
            SET m.isDefault = false, m.updatedAt = :now
            WHERE m.ownerUserId IS NULL AND m.isDefault = true
              AND (:excludeId IS NULL OR m.id <> :excludeId)
            """)
    int clearDefaultForSystem(@Param("excludeId") Long excludeId, @Param("now") Instant now);
}
