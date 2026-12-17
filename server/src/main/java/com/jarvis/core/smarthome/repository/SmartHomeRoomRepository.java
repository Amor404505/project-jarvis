package com.jarvis.core.smarthome.repository;

import com.jarvis.core.smarthome.entity.SmartHomeRoomEntity;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface SmartHomeRoomRepository extends JpaRepository<SmartHomeRoomEntity, Long> {
    List<SmartHomeRoomEntity> findAllByOrderBySortOrderAscIdAsc();
    List<SmartHomeRoomEntity> findByFamilyIdOrderBySortOrderAscIdAsc(Long familyId);
    Optional<SmartHomeRoomEntity> findByCode(String code);
    Optional<SmartHomeRoomEntity> findByFamilyIdAndCode(Long familyId, String code);
}
