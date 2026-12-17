-- 回滚脚本：仅清理 V20261217_01 新增的 6 张 M07/M08 智能家居与 3D 户型表，绝不触碰既有 17 张核心表。

DROP TABLE IF EXISTS smart_home_state_logs;
DROP TABLE IF EXISTS smart_home_scenes;
DROP TABLE IF EXISTS smart_home_devices;
DROP TABLE IF EXISTS smart_home_rooms;
DROP TABLE IF EXISTS home_floor_plans;
DROP TABLE IF EXISTS smart_home_ha_configs;
