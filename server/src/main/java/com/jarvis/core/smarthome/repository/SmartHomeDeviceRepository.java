package com.jarvis.core.smarthome.repository;

import com.jarvis.core.smarthome.entity.SmartHomeDeviceEntity;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface SmartHomeDeviceRepository extends JpaRepository<SmartHomeDeviceEntity, Long> {
    List<SmartHomeDeviceEntity> findAllByOrderByRoomCodeAscIdAsc();
    List<SmartHomeDeviceEntity> findByFamilyIdOrderByRoomCodeAscIdAsc(Long familyId);
    List<SmartHomeDeviceEntity> findByRoomCodeOrderByIdAsc(String roomCode);
    List<SmartHomeDeviceEntity> findByFamilyIdAndRoomCodeOrderByIdAsc(Long familyId, String roomCode);
    Optional<SmartHomeDeviceEntity> findByDeviceKey(String deviceKey);
    Optional<SmartHomeDeviceEntity> findByFamilyIdAndDeviceKey(Long familyId, String deviceKey);
}
