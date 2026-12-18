package com.jarvis.core.repository;

import com.jarvis.core.entity.EduChatMessageEntity;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface EduChatMessageRepository extends JpaRepository<EduChatMessageEntity, Long> {

    List<EduChatMessageEntity> findTop40ByProfileIdOrderByCreatedAtAscIdAsc(Long profileId);
}
