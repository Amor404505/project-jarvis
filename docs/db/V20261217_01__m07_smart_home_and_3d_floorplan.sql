-- Project JARVIS M07/M08 智能家居与 3D 家庭数字孪生增量数据库迁移脚本（MySQL 8.4）
-- 设计原则：
-- 1. 严格仅做增量 CREATE TABLE IF NOT EXISTS，严禁修改、删除或重命名现有 17 张表及任何已有数据。
-- 2. 所有新增表均有明确主键、查询索引与时间戳，配套回滚脚本见 R20261217_01__m07_smart_home_and_3d_floorplan_rollback.sql。

CREATE TABLE IF NOT EXISTS smart_home_rooms (
    id BIGINT NOT NULL AUTO_INCREMENT,
    code VARCHAR(48) NOT NULL,
    name VARCHAR(64) NOT NULL,
    room_type VARCHAR(32) NOT NULL DEFAULT 'room',
    floor_level INT NOT NULL DEFAULT 1,
    area_sqm DOUBLE NOT NULL DEFAULT 12.0,
    layout_json LONGTEXT NULL,
    sort_order INT NOT NULL DEFAULT 100,
    created_at DATETIME(6) NOT NULL,
    updated_at DATETIME(6) NOT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uk_shr_code (code),
    INDEX idx_shr_sort (sort_order)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS smart_home_devices (
    id BIGINT NOT NULL AUTO_INCREMENT,
    device_key VARCHAR(64) NOT NULL,
    name VARCHAR(80) NOT NULL,
    device_type VARCHAR(32) NOT NULL COMMENT 'LIGHT / AC / CURTAIN / FAN / TV / WASHER / PC_STATION / SWITCH / PLUG / SENSOR / CAMERA / POWER_METER / DOOR_LOCK',
    room_code VARCHAR(48) NOT NULL,
    adapter_type VARCHAR(24) NOT NULL DEFAULT 'VIRTUAL' COMMENT 'VIRTUAL / HOME_ASSISTANT',
    ha_entity_id VARCHAR(128) NULL,
    online BOOLEAN NOT NULL DEFAULT TRUE,
    power_watts DOUBLE NOT NULL DEFAULT 0.0,
    state_json LONGTEXT NOT NULL,
    capabilities_json LONGTEXT NOT NULL,
    sensitive_control BOOLEAN NOT NULL DEFAULT FALSE,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    position_3d_json TEXT NULL,
    created_at DATETIME(6) NOT NULL,
    updated_at DATETIME(6) NOT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uk_shd_device_key (device_key),
    INDEX idx_shd_room (room_code, enabled),
    INDEX idx_shd_type (device_type, adapter_type)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS smart_home_scenes (
    id BIGINT NOT NULL AUTO_INCREMENT,
    scene_key VARCHAR(48) NOT NULL,
    name VARCHAR(64) NOT NULL,
    description VARCHAR(255) NOT NULL DEFAULT '',
    icon VARCHAR(32) NOT NULL DEFAULT 'sparkles',
    actions_json LONGTEXT NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    system_preset BOOLEAN NOT NULL DEFAULT FALSE,
    created_at DATETIME(6) NOT NULL,
    updated_at DATETIME(6) NOT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uk_shs_scene_key (scene_key)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS smart_home_state_logs (
    id BIGINT NOT NULL AUTO_INCREMENT,
    device_id BIGINT NOT NULL,
    device_key VARCHAR(64) NOT NULL,
    user_id BIGINT NULL,
    username VARCHAR(64) NULL,
    source VARCHAR(32) NOT NULL COMMENT 'WEB_UI / 3D_HOME / AGENT_TOOL / SCENE / HA_SYNC / APPROVAL',
    command VARCHAR(160) NOT NULL,
    prev_state_json LONGTEXT NULL,
    next_state_json LONGTEXT NULL,
    power_watts DOUBLE NOT NULL DEFAULT 0.0,
    created_at DATETIME(6) NOT NULL,
    PRIMARY KEY (id),
    INDEX idx_shl_device_time (device_key, created_at),
    INDEX idx_shl_created (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS home_floor_plans (
    id BIGINT NOT NULL AUTO_INCREMENT,
    plan_key VARCHAR(64) NOT NULL,
    name VARCHAR(80) NOT NULL,
    description VARCHAR(255) NOT NULL DEFAULT '',
    source_type VARCHAR(32) NOT NULL DEFAULT 'SAMPLE_TEMPLATE' COMMENT 'SAMPLE_TEMPLATE / UPLOADED_IMAGE / CUSTOM_JSON',
    image_ref VARCHAR(255) NULL,
    is_sample BOOLEAN NOT NULL DEFAULT TRUE,
    is_active BOOLEAN NOT NULL DEFAULT FALSE,
    version_no INT NOT NULL DEFAULT 1,
    width_meters DOUBLE NOT NULL DEFAULT 13.6,
    depth_meters DOUBLE NOT NULL DEFAULT 11.4,
    style_preset VARCHAR(32) NOT NULL DEFAULT 'modern_warm',
    layout_json LONGTEXT NOT NULL,
    created_by_user_id BIGINT NULL,
    created_at DATETIME(6) NOT NULL,
    updated_at DATETIME(6) NOT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uk_hfp_plan_key (plan_key),
    INDEX idx_hfp_active (is_active, version_no)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS smart_home_ha_configs (
    id BIGINT NOT NULL AUTO_INCREMENT,
    base_url VARCHAR(255) NOT NULL DEFAULT '',
    token_encrypted TEXT NULL,
    token_mask VARCHAR(32) NULL,
    enabled BOOLEAN NOT NULL DEFAULT FALSE,
    verify_ssl BOOLEAN NOT NULL DEFAULT TRUE,
    sync_interval_sec INT NOT NULL DEFAULT 30,
    last_sync_status VARCHAR(24) NOT NULL DEFAULT 'NOT_CONFIGURED',
    last_sync_message VARCHAR(255) NULL,
    last_synced_at DATETIME(6) NULL,
    updated_by_user_id BIGINT NULL,
    created_at DATETIME(6) NOT NULL,
    updated_at DATETIME(6) NOT NULL,
    PRIMARY KEY (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
