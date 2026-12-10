package com.jarvis.core.repository;

import com.jarvis.core.entity.ModelRoutingPolicyEntity;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.Optional;

public interface ModelRoutingPolicyRepository extends JpaRepository<ModelRoutingPolicyEntity, Long> {

    Optional<ModelRoutingPolicyEntity> findBySceneKey(String sceneKey);

    @Modifying
    @Query("""
            UPDATE ModelRoutingPolicyEntity p
            SET p.primaryProviderId = null, p.updatedAt = :now
            WHERE p.primaryProviderId = :providerId
            """)
    int clearPrimaryProvider(@Param("providerId") Long providerId, @Param("now") Instant now);

    @Modifying
    @Query("""
            UPDATE ModelRoutingPolicyEntity p
            SET p.fallbackProviderId = null, p.updatedAt = :now
            WHERE p.fallbackProviderId = :providerId
            """)
    int clearFallbackProvider(@Param("providerId") Long providerId, @Param("now") Instant now);
}
