package com.jarvis.core.smarthome.repository;

import com.jarvis.core.smarthome.entity.SmartHomeScheduledActionEntity;
import org.springframework.data.jpa.repository.JpaRepository;

import java.time.Instant;
import java.util.List;

public interface SmartHomeScheduledActionRepository extends JpaRepository<SmartHomeScheduledActionEntity, Long> {

    List<SmartHomeScheduledActionEntity> findTop50ByFamilyIdOrderByCreatedAtDescIdDesc(Long familyId);

    List<SmartHomeScheduledActionEntity> findByFamilyIdAndStatusOrderByExecuteAtAscIdAsc(Long familyId, String status);

    List<SmartHomeScheduledActionEntity> findByStatusAndExecuteAtLessThanEqualOrderByExecuteAtAscIdAsc(String status, Instant now);
}
