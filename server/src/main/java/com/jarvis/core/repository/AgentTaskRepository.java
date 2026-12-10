package com.jarvis.core.repository;

import com.jarvis.core.entity.AgentTaskEntity;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface AgentTaskRepository extends JpaRepository<AgentTaskEntity, Long> {

    List<AgentTaskEntity> findByUserIdOrderByCreatedAtDescIdDesc(Long userId);

    Optional<AgentTaskEntity> findByIdAndUserId(Long id, Long userId);
}
