package com.jarvis.core.repository;

import com.jarvis.core.entity.MemoryItem;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface MemoryItemRepository extends JpaRepository<MemoryItem, Long> {
    List<MemoryItem> findByUserIdOrderByCreatedAtDesc(Long userId);
    Optional<MemoryItem> findByIdAndUserId(Long id, Long userId);
}
