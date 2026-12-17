package com.jarvis.core.repository;

import com.jarvis.core.entity.JarvisPluginEntity;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface JarvisPluginRepository extends JpaRepository<JarvisPluginEntity, Long> {
    List<JarvisPluginEntity> findByFamilyIdOrderByBuiltinDescPluginKeyAsc(Long familyId);
    Optional<JarvisPluginEntity> findByFamilyIdAndPluginKey(Long familyId, String pluginKey);
}
