-- Project JARVIS T-049 智能家居安全审批、过期控制、并发乐观锁与家庭隔离增量迁移脚本（MySQL 8.4）
-- 设计原则：
-- 1. 严格仅做增量 ALTER TABLE / UPDATE 历史兼容回填，严禁删除任何历史审批或设备记录。
-- 2. 所有既有数据默认归属 family_id = 1（单家庭模式 A），兼容后续 B 架构多家庭隔离。
-- 3. 配套回滚脚本见 R20261217_02__t049_smarthome_approval_hardening_rollback.sql。

ALTER TABLE users
    ADD COLUMN family_id BIGINT NOT NULL DEFAULT 1 AFTER role,
    ADD INDEX idx_users_family (family_id);

ALTER TABLE pending_actions
    ADD COLUMN family_id BIGINT NOT NULL DEFAULT 1 AFTER user_id,
    ADD COLUMN target_device_key VARCHAR(64) NULL AFTER action_key,
    ADD COLUMN expires_at DATETIME(6) NULL AFTER created_at,
    ADD COLUMN version BIGINT NOT NULL DEFAULT 0 AFTER status,
    ADD COLUMN approved_by_user_id BIGINT NULL AFTER resolved_at,
    ADD COLUMN approved_by_username VARCHAR(64) NULL AFTER approved_by_user_id,
    ADD COLUMN execution_result VARCHAR(500) NULL AFTER approved_by_username,
    ADD INDEX idx_pa_family_status (family_id, status, created_at),
    ADD INDEX idx_pa_family_device_status (family_id, target_device_key, status);

-- 兼容历史审批记录：补充默认 15 分钟过期时间戳，并把已过期但仍滞留 PENDING 的历史记录安全收敛为 EXPIRED
UPDATE pending_actions
SET expires_at = DATE_ADD(created_at, INTERVAL 15 MINUTE)
WHERE expires_at IS NULL;

UPDATE pending_actions
SET status = 'EXPIRED',
    resolved_at = COALESCE(resolved_at, UTC_TIMESTAMP(6)),
    execution_result = '历史遗留待审批记录已超过有效期，系统自动标记过期'
WHERE status = 'PENDING'
  AND expires_at <= UTC_TIMESTAMP(6);

ALTER TABLE smart_home_rooms
    ADD COLUMN family_id BIGINT NOT NULL DEFAULT 1 AFTER id,
    ADD INDEX idx_shr_family_sort (family_id, sort_order);

ALTER TABLE smart_home_devices
    ADD COLUMN family_id BIGINT NOT NULL DEFAULT 1 AFTER id,
    ADD COLUMN device_status VARCHAR(24) NOT NULL DEFAULT 'ONLINE' AFTER online,
    ADD INDEX idx_shd_family_room (family_id, room_code, enabled);

UPDATE smart_home_devices
SET device_status = CASE WHEN online = FALSE THEN 'OFFLINE' ELSE 'ONLINE' END;

ALTER TABLE smart_home_scenes
    ADD COLUMN family_id BIGINT NOT NULL DEFAULT 1 AFTER id,
    ADD INDEX idx_shs_family (family_id);

ALTER TABLE smart_home_ha_configs
    ADD COLUMN family_id BIGINT NOT NULL DEFAULT 1 AFTER id,
    ADD INDEX idx_shhc_family (family_id);
