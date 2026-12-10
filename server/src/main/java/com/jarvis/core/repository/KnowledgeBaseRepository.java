package com.jarvis.core.repository;

import com.jarvis.core.entity.KnowledgeBaseEntity;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface KnowledgeBaseRepository extends JpaRepository<KnowledgeBaseEntity, Long> {
    List<KnowledgeBaseEntity> findByOwnerUserIdOrderByUpdatedAtDescIdDesc(Long ownerUserId);
}
