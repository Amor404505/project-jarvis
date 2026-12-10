-- Project JARVIS M2.5 增量数据库回滚脚本（MySQL 8.4）
-- 安全约定：严格仅删除本次 M2.5 新增的 10 张增量表（按外键逆序），绝对不触碰原有 7 张核心表。

DROP TABLE IF EXISTS layered_memories;
DROP TABLE IF EXISTS agent_tool_configs;
DROP TABLE IF EXISTS agent_task_steps;
DROP TABLE IF EXISTS agent_tasks;
DROP TABLE IF EXISTS knowledge_chunks;
DROP TABLE IF EXISTS knowledge_documents;
DROP TABLE IF EXISTS knowledge_bases;
DROP TABLE IF EXISTS model_usage_logs;
DROP TABLE IF EXISTS model_routing_policies;
DROP TABLE IF EXISTS model_providers;
