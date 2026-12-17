package com.jarvis.core.repository;

import com.jarvis.core.entity.UserDeviceSessionEntity;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface UserDeviceSessionRepository extends JpaRepository<UserDeviceSessionEntity, Long> {
    Optional<UserDeviceSessionEntity> findByUserIdAndDeviceId(Long userId, String deviceId);

    Optional<UserDeviceSessionEntity> findByRefreshTokenHash(String refreshTokenHash);

    List<UserDeviceSessionEntity> findByUserIdOrderByLastSeenAtDesc(Long userId);
}
