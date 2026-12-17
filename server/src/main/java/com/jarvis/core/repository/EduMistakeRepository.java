package com.jarvis.core.repository;

import com.jarvis.core.entity.EduMistakeEntity;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface EduMistakeRepository extends JpaRepository<EduMistakeEntity, Long> {
    List<EduMistakeEntity> findByProfileIdOrderByCreatedAtDescIdDesc(Long profileId);
}
