package com.jarvis.core.repository;

import com.jarvis.core.entity.FamilyNotificationEntity;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface FamilyNotificationRepository extends JpaRepository<FamilyNotificationEntity, Long> {
    List<FamilyNotificationEntity> findTop50ByFamilyIdOrderByCreatedAtDescIdDesc(Long familyId);
}
