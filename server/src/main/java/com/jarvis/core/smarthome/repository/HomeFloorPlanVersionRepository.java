package com.jarvis.core.smarthome.repository;

import com.jarvis.core.smarthome.entity.HomeFloorPlanVersionEntity;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface HomeFloorPlanVersionRepository extends JpaRepository<HomeFloorPlanVersionEntity, Long> {
    List<HomeFloorPlanVersionEntity> findByFloorPlanIdOrderByVersionNoDesc(Long floorPlanId);
    Optional<HomeFloorPlanVersionEntity> findByFloorPlanIdAndVersionNo(Long floorPlanId, int versionNo);
}
