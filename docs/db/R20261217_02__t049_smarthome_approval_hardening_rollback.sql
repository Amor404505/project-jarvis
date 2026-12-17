-- Project JARVIS T-049 增量数据库迁移回滚脚本（MySQL 8.4）
-- 说明：仅撤销 V20261217_02__t049_smarthome_approval_hardening.sql 新增字段与索引，不删除既有业务表数据。

ALTER TABLE smart_home_ha_configs
    DROP INDEX idx_shhc_family,
    DROP COLUMN family_id;

ALTER TABLE smart_home_scenes
    DROP INDEX idx_shs_family,
    DROP COLUMN family_id;

ALTER TABLE smart_home_devices
    DROP INDEX idx_shd_family_room,
    DROP COLUMN device_status,
    DROP COLUMN family_id;

ALTER TABLE smart_home_rooms
    DROP INDEX idx_shr_family_sort,
    DROP COLUMN family_id;

ALTER TABLE pending_actions
    DROP INDEX idx_pa_family_device_status,
    DROP INDEX idx_pa_family_status,
    DROP COLUMN execution_result,
    DROP COLUMN approved_by_username,
    DROP COLUMN approved_by_user_id,
    DROP COLUMN version,
    DROP COLUMN expires_at,
    DROP COLUMN target_device_key,
    DROP COLUMN family_id;

ALTER TABLE users
    DROP INDEX idx_users_family,
    DROP COLUMN family_id;
