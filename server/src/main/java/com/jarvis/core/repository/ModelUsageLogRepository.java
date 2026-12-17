package com.jarvis.core.repository;

import com.jarvis.core.entity.ModelUsageLogEntity;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.List;

public interface ModelUsageLogRepository extends JpaRepository<ModelUsageLogEntity, Long> {

    @Query("SELECT COALESCE(SUM(m.totalTokens), 0) FROM ModelUsageLogEntity m WHERE m.createdAt >= :since")
    Long sumTotalTokensSince(@Param("since") Instant since);

    @Query("SELECT COALESCE(SUM(m.totalTokens), 0) FROM ModelUsageLogEntity m, AppUser u WHERE u.id = m.userId AND u.familyId = :familyId AND m.createdAt >= :since")
    Long sumFamilyTotalTokensSince(@Param("familyId") Long familyId, @Param("since") Instant since);

    @Query("SELECT COALESCE(SUM(m.totalTokens), 0) FROM ModelUsageLogEntity m WHERE m.userId = :userId AND m.createdAt >= :since")
    Long sumUserTotalTokensSince(@Param("userId") Long userId, @Param("since") Instant since);

    List<ModelUsageLogEntity> findTop50ByUserIdOrderByCreatedAtDescIdDesc(Long userId);

    @Query("""
            SELECT COUNT(m),
                   COALESCE(SUM(CASE WHEN m.success = true THEN 1 ELSE 0 END), 0),
                   COALESCE(SUM(m.promptTokens), 0),
                   COALESCE(SUM(m.completionTokens), 0),
                   COALESCE(SUM(m.totalTokens), 0)
            FROM ModelUsageLogEntity m
            WHERE m.userId = :userId
            """)
    List<Object[]> summarizeByUserId(@Param("userId") Long userId);

    @Query("""
            SELECT m.providerCode,
                   m.modelName,
                   COUNT(m),
                   COALESCE(SUM(CASE WHEN m.success = true THEN 1 ELSE 0 END), 0),
                   COALESCE(SUM(m.promptTokens), 0),
                   COALESCE(SUM(m.completionTokens), 0),
                   COALESCE(SUM(m.totalTokens), 0)
            FROM ModelUsageLogEntity m
            WHERE m.userId = :userId
            GROUP BY m.providerCode, m.modelName
            ORDER BY COALESCE(SUM(m.totalTokens), 0) DESC, COUNT(m) DESC, m.providerCode ASC, m.modelName ASC
            """)
    List<Object[]> summarizeByUserIdGroupByModel(@Param("userId") Long userId);
}
