-- Project JARVIS M7 增量数据库迁移脚本（MySQL 8.4）
-- 覆盖：多用户多家庭隔离架构（families / family_members / family_invites）与模块化插件注册中心（jarvis_plugins）
-- 原则：不清空或破坏既有表，按 family_id 隔离配置与成员权限。

CREATE TABLE IF NOT EXISTS families (
    id BIGINT NOT NULL AUTO_INCREMENT,
    family_name VARCHAR(96) NOT NULL,
    owner_user_id BIGINT NULL,
    deployment_tier VARCHAR(32) NOT NULL DEFAULT 'HOME_PRIVATE',
    created_at DATETIME(6) NOT NULL,
    PRIMARY KEY (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS family_members (
    id BIGINT NOT NULL AUTO_INCREMENT,
    family_id BIGINT NOT NULL,
    user_id BIGINT NOT NULL,
    role VARCHAR(24) NOT NULL DEFAULT 'MEMBER',
    nickname VARCHAR(64) NOT NULL DEFAULT '',
    joined_at DATETIME(6) NOT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uk_fm_family_user (family_id, user_id),
    KEY idx_fm_user (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS family_invites (
    id BIGINT NOT NULL AUTO_INCREMENT,
    family_id BIGINT NOT NULL,
    invite_code VARCHAR(48) NOT NULL,
    target_role VARCHAR(24) NOT NULL DEFAULT 'MEMBER',
    created_by_user_id BIGINT NOT NULL,
    used_by_user_id BIGINT NULL,
    used BOOLEAN NOT NULL DEFAULT FALSE,
    expires_at DATETIME(6) NOT NULL,
    created_at DATETIME(6) NOT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uk_fi_code (invite_code),
    KEY idx_fi_family (family_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS jarvis_plugins (
    id BIGINT NOT NULL AUTO_INCREMENT,
    family_id BIGINT NOT NULL DEFAULT 1,
    plugin_key VARCHAR(64) NOT NULL,
    display_name VARCHAR(96) NOT NULL,
    category VARCHAR(48) NOT NULL DEFAULT 'EXTENSION',
    version VARCHAR(32) NOT NULL DEFAULT '1.0.0',
    description VARCHAR(500) NOT NULL DEFAULT '',
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    builtin BOOLEAN NOT NULL DEFAULT FALSE,
    permissions_json VARCHAR(1000) NOT NULL DEFAULT '[]',
    tools_json VARCHAR(1000) NOT NULL DEFAULT '[]',
    config_json VARCHAR(2000) NOT NULL DEFAULT '{}',
    updated_by_user_id BIGINT NULL,
    updated_at DATETIME(6) NOT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uk_jp_family_key (family_id, plugin_key)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
