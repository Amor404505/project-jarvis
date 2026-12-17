package com.jarvis.core.smarthome.repository;

import com.jarvis.core.smarthome.entity.SmartHomeSceneEntity;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface SmartHomeSceneRepository extends JpaRepository<SmartHomeSceneEntity, Long> {
    List<SmartHomeSceneEntity> findAllByOrderBySystemPresetDescIdAsc();
    List<SmartHomeSceneEntity> findByFamilyIdOrderBySystemPresetDescIdAsc(Long familyId);
    Optional<SmartHomeSceneEntity> findBySceneKey(String sceneKey);
    Optional<SmartHomeSceneEntity> findByFamilyIdAndSceneKey(Long familyId, String sceneKey);
}
