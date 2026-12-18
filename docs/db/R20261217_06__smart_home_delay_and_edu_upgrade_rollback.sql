-- 回滚脚本：V20261217_06__smart_home_delay_and_edu_upgrade.sql
DROP TABLE IF EXISTS edu_chat_messages;

ALTER TABLE edu_profiles
    DROP COLUMN pet_stars,
    DROP COLUMN semester;

DROP TABLE IF EXISTS smart_home_scheduled_actions;
