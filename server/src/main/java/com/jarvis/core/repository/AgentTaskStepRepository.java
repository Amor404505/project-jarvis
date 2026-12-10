package com.jarvis.core.repository;

import com.jarvis.core.entity.AgentTaskStepEntity;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface AgentTaskStepRepository extends JpaRepository<AgentTaskStepEntity, Long> {

    List<AgentTaskStepEntity> findByTaskIdOrderByPriorityAscIdAsc(Long taskId);

    Optional<AgentTaskStepEntity> findByTaskIdAndStepKey(Long taskId, String stepKey);

    List<AgentTaskStepEntity> findByPendingActionId(Long pendingActionId);
}
