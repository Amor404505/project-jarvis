package com.jarvis.core.repository;

import com.jarvis.core.entity.PendingAction;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface PendingActionRepository extends JpaRepository<PendingAction, Long> {
    List<PendingAction> findByUserIdAndStatusOrderByCreatedAtDesc(Long userId, String status);
    Optional<PendingAction> findByIdAndUserId(Long id, Long userId);
    Optional<PendingAction> findByActionKey(String actionKey);
}
