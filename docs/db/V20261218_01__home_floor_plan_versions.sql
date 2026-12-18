-- Project JARVIS P-HOME-3D 户型版本历史与防并发覆盖增量迁移脚本（MySQL 8.4）
-- 原则：严禁修改、删除或重命名现有表结构与数据；仅增量创建历史快照表。

CREATE TABLE IF NOT EXISTS home_floor_plan_versions (
    id BIGINT NOT NULL AUTO_INCREMENT,
    floor_plan_id BIGINT NOT NULL,
    plan_key VARCHAR(64) NOT NULL,
    version_no INT NOT NULL,
    name VARCHAR(80) NOT NULL,
    change_summary VARCHAR(255) NOT NULL DEFAULT '',
    source_type VARCHAR(32) NOT NULL DEFAULT 'CUSTOM_JSON',
    width_meters DOUBLE NOT NULL DEFAULT 13.6,
    depth_meters DOUBLE NOT NULL DEFAULT 13.4,
    style_preset VARCHAR(32) NOT NULL DEFAULT 'modern_warm',
    layout_json LONGTEXT NOT NULL,
    created_by_user_id BIGINT NULL,
    created_at DATETIME(6) NOT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uk_hfpv_plan_ver (floor_plan_id, version_no),
    INDEX idx_hfpv_key_ver (plan_key, version_no)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
