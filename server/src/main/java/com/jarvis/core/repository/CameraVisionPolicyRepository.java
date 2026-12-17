package com.jarvis.core.repository;

import com.jarvis.core.entity.CameraVisionPolicyEntity;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface CameraVisionPolicyRepository extends JpaRepository<CameraVisionPolicyEntity, Long> {
    Optional<CameraVisionPolicyEntity> findFirstByFamilyIdAndDeviceKey(Long familyId, String deviceKey);
    List<CameraVisionPolicyEntity> findByFamilyIdOrderByDeviceKeyAsc(Long familyId);
}
