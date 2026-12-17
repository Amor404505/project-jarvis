package com.jarvis.core.smarthome.repository;

import com.jarvis.core.smarthome.entity.HomeFloorPlanEntity;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface HomeFloorPlanRepository extends JpaRepository<HomeFloorPlanEntity, Long> {
    List<HomeFloorPlanEntity> findAllByOrderByActiveDescVersionNoDescIdDesc();
    Optional<HomeFloorPlanEntity> findByPlanKey(String planKey);
    Optional<HomeFloorPlanEntity> findFirstByActiveTrueOrderByUpdatedAtDesc();
}
