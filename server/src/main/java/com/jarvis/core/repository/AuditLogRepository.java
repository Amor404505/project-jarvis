package com.jarvis.core.repository;

import com.jarvis.core.entity.AuditLog;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface AuditLogRepository extends JpaRepository<AuditLog, Long> {
    List<AuditLog> findTop50ByUserIdOrderByCreatedAtDesc(Long userId);
}
