package com.jarvis.core.smarthome.repository;

import com.jarvis.core.smarthome.entity.SmartHomeStateLogEntity;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface SmartHomeStateLogRepository extends JpaRepository<SmartHomeStateLogEntity, Long> {
    List<SmartHomeStateLogEntity> findTop60ByOrderByCreatedAtDesc();
    List<SmartHomeStateLogEntity> findTop30ByDeviceKeyOrderByCreatedAtDesc(String deviceKey);
}
