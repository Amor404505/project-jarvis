-- Project JARVIS M4 增量数据库迁移脚本（MySQL 8.4）
-- 覆盖：预算熔断策略(T-027)、家庭日程与多端通知(T-036)、儿童教育(T-035)、能源历史快照(T-053)、摄像头视觉隐私策略(T-043)、知识库分类标签(T-046)
-- 原则：严禁删除或清空既有数据，所有新增列带安全默认值。

ALTER TABLE knowledge_documents
    ADD COLUMN category VARCHAR(64) NOT NULL DEFAULT 'general' AFTER status,
    ADD COLUMN tags_json VARCHAR(500) NOT NULL DEFAULT '[]' AFTER category;

CREATE TABLE IF NOT EXISTS model_budget_policies (
    id BIGINT NOT NULL AUTO_INCREMENT,
    family_id BIGINT NOT NULL DEFAULT 1,
    scope_key VARCHAR(64) NOT NULL DEFAULT 'global',
    daily_token_limit BIGINT NOT NULL DEFAULT 500000,
    monthly_token_limit BIGINT NOT NULL DEFAULT 10000000,
    daily_cost_limit DOUBLE NOT NULL DEFAULT 20.0,
    monthly_cost_limit DOUBLE NOT NULL DEFAULT 300.0,
    exceed_action VARCHAR(24) NOT NULL DEFAULT 'WARN',
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    updated_by_user_id BIGINT NULL,
    updated_at DATETIME(6) NOT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uk_mbp_family_scope (family_id, scope_key)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS family_events (
    id BIGINT NOT NULL AUTO_INCREMENT,
    family_id BIGINT NOT NULL DEFAULT 1,
    creator_user_id BIGINT NOT NULL,
    title VARCHAR(120) NOT NULL,
    category VARCHAR(32) NOT NULL DEFAULT 'GENERAL',
    event_time DATETIME(6) NOT NULL,
    remind_at DATETIME(6) NULL,
    repeat_rule VARCHAR(24) NOT NULL DEFAULT 'NONE',
    status VARCHAR(24) NOT NULL DEFAULT 'SCHEDULED',
    reminded BOOLEAN NOT NULL DEFAULT FALSE,
    notes VARCHAR(500) NULL,
    created_at DATETIME(6) NOT NULL,
    updated_at DATETIME(6) NOT NULL,
    PRIMARY KEY (id),
    KEY idx_fe_family_time (family_id, event_time, status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS family_notifications (
    id BIGINT NOT NULL AUTO_INCREMENT,
    family_id BIGINT NOT NULL DEFAULT 1,
    target_user_id BIGINT NULL,
    title VARCHAR(120) NOT NULL,
    content VARCHAR(500) NOT NULL,
    channel VARCHAR(32) NOT NULL DEFAULT 'IN_APP',
    level VARCHAR(24) NOT NULL DEFAULT 'INFO',
    read_flag BOOLEAN NOT NULL DEFAULT FALSE,
    created_at DATETIME(6) NOT NULL,
    PRIMARY KEY (id),
    KEY idx_fn_family_read (family_id, read_flag, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS edu_profiles (
    id BIGINT NOT NULL AUTO_INCREMENT,
    family_id BIGINT NOT NULL DEFAULT 1,
    user_id BIGINT NOT NULL,
    child_name VARCHAR(64) NOT NULL,
    age_years INT NOT NULL DEFAULT 8,
    grade_level VARCHAR(32) NOT NULL DEFAULT '三年级',
    daily_limit_minutes INT NOT NULL DEFAULT 45,
    used_today_minutes INT NOT NULL DEFAULT 0,
    safe_mode_enforced BOOLEAN NOT NULL DEFAULT TRUE,
    created_at DATETIME(6) NOT NULL,
    updated_at DATETIME(6) NOT NULL,
    PRIMARY KEY (id),
    KEY idx_ep_family_user (family_id, user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS edu_exercises (
    id BIGINT NOT NULL AUTO_INCREMENT,
    family_id BIGINT NOT NULL DEFAULT 1,
    profile_id BIGINT NOT NULL,
    subject VARCHAR(32) NOT NULL,
    grade_level VARCHAR(32) NOT NULL,
    question TEXT NOT NULL,
    reference_hint VARCHAR(500) NOT NULL,
    expected_answer VARCHAR(255) NOT NULL,
    student_answer VARCHAR(255) NULL,
    is_correct BOOLEAN NULL,
    feedback VARCHAR(500) NULL,
    status VARCHAR(24) NOT NULL DEFAULT 'ASSIGNED',
    created_at DATETIME(6) NOT NULL,
    graded_at DATETIME(6) NULL,
    PRIMARY KEY (id),
    KEY idx_ee_profile_status (profile_id, status, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS edu_mistakes (
    id BIGINT NOT NULL AUTO_INCREMENT,
    family_id BIGINT NOT NULL DEFAULT 1,
    profile_id BIGINT NOT NULL,
    exercise_id BIGINT NOT NULL,
    subject VARCHAR(32) NOT NULL,
    question VARCHAR(500) NOT NULL,
    student_answer VARCHAR(255) NOT NULL,
    guidance_note VARCHAR(500) NOT NULL,
    mastered BOOLEAN NOT NULL DEFAULT FALSE,
    created_at DATETIME(6) NOT NULL,
    PRIMARY KEY (id),
    KEY idx_em_profile_mastered (profile_id, mastered)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS smart_home_energy_snapshots (
    id BIGINT NOT NULL AUTO_INCREMENT,
    family_id BIGINT NOT NULL DEFAULT 1,
    total_watts DOUBLE NOT NULL,
    voltage DOUBLE NOT NULL DEFAULT 220.4,
    current_amps DOUBLE NOT NULL DEFAULT 0.0,
    estimated_kwh DOUBLE NOT NULL DEFAULT 0.0,
    is_simulated BOOLEAN NOT NULL DEFAULT TRUE,
    recorded_at DATETIME(6) NOT NULL,
    PRIMARY KEY (id),
    KEY idx_shes_family_time (family_id, recorded_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS camera_vision_policies (
    id BIGINT NOT NULL AUTO_INCREMENT,
    family_id BIGINT NOT NULL DEFAULT 1,
    device_key VARCHAR(64) NOT NULL,
    protocol VARCHAR(24) NOT NULL DEFAULT 'RTSP',
    stream_endpoint VARCHAR(255) NULL,
    authorized BOOLEAN NOT NULL DEFAULT FALSE,
    privacy_mode BOOLEAN NOT NULL DEFAULT TRUE,
    retention_days INT NOT NULL DEFAULT 3,
    enabled BOOLEAN NOT NULL DEFAULT FALSE,
    updated_by_user_id BIGINT NULL,
    updated_at DATETIME(6) NOT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uk_cvp_family_device (family_id, device_key)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
