package com.jarvis.core.service;

import com.jarvis.core.entity.AuditLog;
import com.jarvis.core.repository.AuditLogRepository;
import org.springframework.stereotype.Service;

import java.util.List;

@Service
public class AuditService {

    private final AuditLogRepository auditLogRepository;

    public AuditService(AuditLogRepository auditLogRepository) {
        this.auditLogRepository = auditLogRepository;
    }

    public void record(Long userId, String username, String action, String riskLevel, String detail) {
        AuditLog log = new AuditLog();
        log.setUserId(userId);
        log.setUsername(username);
        log.setAction(action);
        log.setRiskLevel(riskLevel != null ? riskLevel : "LOW");
        log.setDetail(detail != null && detail.length() > 950 ? detail.substring(0, 950) : detail);
        auditLogRepository.save(log);
    }

    public List<AuditLog> recentForUser(Long userId) {
        return auditLogRepository.findTop50ByUserIdOrderByCreatedAtDesc(userId);
    }
}
