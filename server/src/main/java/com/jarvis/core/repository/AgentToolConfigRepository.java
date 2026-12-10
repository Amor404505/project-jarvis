package com.jarvis.core.repository;

import com.jarvis.core.entity.AgentToolConfigEntity;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface AgentToolConfigRepository extends JpaRepository<AgentToolConfigEntity, Long> {

    List<AgentToolConfigEntity> findAllByOrderByIdAsc();

    Optional<AgentToolConfigEntity> findByToolName(String toolName);
}
