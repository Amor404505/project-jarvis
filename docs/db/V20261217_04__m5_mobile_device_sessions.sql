-- Project JARVIS M5 增量数据库迁移脚本（MySQL 8.4）
-- 覆盖：统一多端设备会话与 Refresh Token 持久化（T-037 Android / T-054 iOS / T-047 玄关中控屏 / 桌面端）
-- 原则：不改动现有用户与业务表，仅新增设备会话表。

CREATE TABLE IF NOT EXISTS user_device_sessions (
    id BIGINT NOT NULL AUTO_INCREMENT,
    user_id BIGINT NOT NULL,
    family_id BIGINT NOT NULL DEFAULT 1,
    device_id VARCHAR(96) NOT NULL,
    device_name VARCHAR(120) NOT NULL DEFAULT 'JARVIS Client',
    platform VARCHAR(24) NOT NULL DEFAULT 'WEB',
    app_version VARCHAR(32) NOT NULL DEFAULT '1.0.0',
    refresh_token_hash VARCHAR(64) NOT NULL,
    revoked BOOLEAN NOT NULL DEFAULT FALSE,
    last_seen_at DATETIME(6) NOT NULL,
    expires_at DATETIME(6) NOT NULL,
    created_at DATETIME(6) NOT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uk_uds_user_device (user_id, device_id),
    KEY idx_uds_refresh_hash (refresh_token_hash),
    KEY idx_uds_family_user (family_id, user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
