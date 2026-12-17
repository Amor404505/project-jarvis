-- Project JARVIS M4 增量迁移回滚脚本（MySQL 8.4）

DROP TABLE IF EXISTS camera_vision_policies;
DROP TABLE IF EXISTS smart_home_energy_snapshots;
DROP TABLE IF EXISTS edu_mistakes;
DROP TABLE IF EXISTS edu_exercises;
DROP TABLE IF EXISTS edu_profiles;
DROP TABLE IF EXISTS family_notifications;
DROP TABLE IF EXISTS family_events;
DROP TABLE IF EXISTS model_budget_policies;

ALTER TABLE knowledge_documents
    DROP COLUMN tags_json,
    DROP COLUMN category;
