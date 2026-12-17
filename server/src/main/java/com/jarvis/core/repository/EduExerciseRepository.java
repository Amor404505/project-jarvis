package com.jarvis.core.repository;

import com.jarvis.core.entity.EduExerciseEntity;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface EduExerciseRepository extends JpaRepository<EduExerciseEntity, Long> {
    List<EduExerciseEntity> findByProfileIdOrderByCreatedAtDescIdDesc(Long profileId);
}
