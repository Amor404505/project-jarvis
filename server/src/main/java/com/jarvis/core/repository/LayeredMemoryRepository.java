package com.jarvis.core.repository;

import com.jarvis.core.entity.LayeredMemoryEntity;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface LayeredMemoryRepository extends JpaRepository<LayeredMemoryEntity, Long> {

    List<LayeredMemoryEntity> findByUserIdAndActiveTrueOrderByUpdatedAtDescIdDesc(Long userId);

    List<LayeredMemoryEntity> findByUserIdAndMemoryLayerAndActiveTrueOrderByUpdatedAtDescIdDesc(
            Long userId,
            String memoryLayer
    );

    List<LayeredMemoryEntity> findByUserIdAndScopeRefAndActiveTrueOrderByUpdatedAtDescIdDesc(
            Long userId,
            String scopeRef
    );

    List<LayeredMemoryEntity> findByUserIdAndMemoryLayerAndScopeRefAndActiveTrueOrderByUpdatedAtDescIdDesc(
            Long userId,
            String memoryLayer,
            String scopeRef
    );

    List<LayeredMemoryEntity> findByUserIdAndMemoryLayerAndMemoryKeyAndActiveTrue(
            Long userId,
            String memoryLayer,
            String memoryKey
    );
}
