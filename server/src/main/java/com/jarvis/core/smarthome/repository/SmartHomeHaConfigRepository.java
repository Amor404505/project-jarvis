package com.jarvis.core.smarthome.repository;

import com.jarvis.core.smarthome.entity.SmartHomeHaConfigEntity;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Optional;

public interface SmartHomeHaConfigRepository extends JpaRepository<SmartHomeHaConfigEntity, Long> {
    Optional<SmartHomeHaConfigEntity> findTopByOrderByIdAsc();
    Optional<SmartHomeHaConfigEntity> findFirstByFamilyIdOrderByIdAsc(Long familyId);
}
