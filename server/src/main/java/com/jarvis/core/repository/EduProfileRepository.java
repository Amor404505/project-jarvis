package com.jarvis.core.repository;

import com.jarvis.core.entity.EduProfileEntity;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface EduProfileRepository extends JpaRepository<EduProfileEntity, Long> {
    List<EduProfileEntity> findByFamilyIdOrderByIdAsc(Long familyId);
}
