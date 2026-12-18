-- Project JARVIS 功能补充增量数据库迁移脚本（MySQL 8.4）
-- 覆盖：智能家居延时控制队列、儿童档案学期/宠物星星奖励、儿童专属 AI 对话记录
-- 原则：严禁删除或清空既有数据，所有新增列带安全默认值。

CREATE TABLE IF NOT EXISTS smart_home_scheduled_actions (
    id BIGINT NOT NULL AUTO_INCREMENT,
    family_id BIGINT NOT NULL DEFAULT 1,
    user_id BIGINT NOT NULL,
    username VARCHAR(64) NOT NULL,
    target_type VARCHAR(16) NOT NULL DEFAULT 'DEVICE',
    device_key VARCHAR(64) NULL,
    scene_key VARCHAR(64) NULL,
    target_name VARCHAR(120) NOT NULL,
    command_json TEXT NOT NULL,
    delay_seconds INT NOT NULL,
    execute_at DATETIME(6) NOT NULL,
    status VARCHAR(24) NOT NULL DEFAULT 'PENDING',
    reason VARCHAR(255) NULL,
    result_message VARCHAR(500) NULL,
    source VARCHAR(32) NOT NULL DEFAULT 'WEB_UI',
    created_at DATETIME(6) NOT NULL,
    executed_at DATETIME(6) NULL,
    PRIMARY KEY (id),
    KEY idx_shsa_status_exec (status, execute_at),
    KEY idx_shsa_family_created (family_id, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

ALTER TABLE edu_profiles
    ADD COLUMN semester VARCHAR(16) NOT NULL DEFAULT 'UPPER' AFTER grade_level,
    ADD COLUMN pet_stars INT NOT NULL DEFAULT 0 AFTER safe_mode_enforced;

CREATE TABLE IF NOT EXISTS edu_chat_messages (
    id BIGINT NOT NULL AUTO_INCREMENT,
    family_id BIGINT NOT NULL DEFAULT 1,
    profile_id BIGINT NOT NULL,
    role VARCHAR(16) NOT NULL,
    content TEXT NOT NULL,
    provider VARCHAR(64) NULL,
    model VARCHAR(128) NULL,
    created_at DATETIME(6) NOT NULL,
    PRIMARY KEY (id),
    KEY idx_ecm_profile_created (profile_id, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
