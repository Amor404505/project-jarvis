package com.jarvis.core.repository;

import com.jarvis.core.entity.TodoItem;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface TodoItemRepository extends JpaRepository<TodoItem, Long> {
    List<TodoItem> findByUserIdOrderByCreatedAtDesc(Long userId);
    Optional<TodoItem> findByIdAndUserId(Long id, Long userId);
}
