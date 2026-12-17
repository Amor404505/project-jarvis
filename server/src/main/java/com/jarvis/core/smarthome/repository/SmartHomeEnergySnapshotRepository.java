package com.jarvis.core.smarthome.repository;

import com.jarvis.core.smarthome.entity.SmartHomeEnergySnapshotEntity;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface SmartHomeEnergySnapshotRepository extends JpaRepository<SmartHomeEnergySnapshotEntity, Long> {
    List<SmartHomeEnergySnapshotEntity> findTop48ByFamilyIdOrderByRecordedAtDescIdDesc(Long familyId);
}
