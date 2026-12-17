package com.jarvis.core.repository;

import com.jarvis.core.entity.FamilyEventEntity;
import org.springframework.data.jpa.repository.JpaRepository;

import java.time.Instant;
import java.util.List;

public interface FamilyEventRepository extends JpaRepository<FamilyEventEntity, Long> {
    List<FamilyEventEntity> findByFamilyIdOrderByEventTimeAscIdAsc(Long familyId);
    List<FamilyEventEntity> findByRemindedFalseAndStatusAndRemindAtLessThanEqual(String status, Instant now);
}
