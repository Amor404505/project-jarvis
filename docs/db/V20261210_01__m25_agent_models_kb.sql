-- Project JARVIS M2.5 增量数据库迁移脚本（MySQL 8.4）
-- 设计原则：
-- 1. 严格仅做增量 CREATE TABLE IF NOT EXISTS，严禁修改、删除或重命名现有 7 张表及任何已有数据。
-- 2. 所有新增表均有明确主键、查询索引与时间戳，配套回滚脚本见 R20261210_01__m25_agent_models_kb_rollback.sql。

-- ==================== 1. 多模型服务系统 ====================

CREATE TABLE IF NOT EXISTS model_providers (
    id BIGINT NOT NULL AUTO_INCREMENT,
    owner_user_id BIGINT NULL COMMENT 'NULL 表示系统可见配置；非空表示用户级模型配置',
    provider_code VARCHAR(32) NOT NULL COMMENT 'deepseek / openai / ollama / mock / openai_compat',
    display_name VARCHAR(64) NOT NULL,
    base_url VARCHAR(255) NOT NULL,
    model_name VARCHAR(96) NOT NULL,
    api_key_encrypted TEXT NULL COMMENT 'AES-GCM 密文；不得以明文返回前端',
    api_key_mask VARCHAR(32) NULL COMMENT '脱敏展示，如 sk-****1234',
    temperature DOUBLE NOT NULL DEFAULT 0.7,
    max_tokens INT NULL,
    supports_streaming BOOLEAN NOT NULL DEFAULT TRUE,
    supports_tools BOOLEAN NOT NULL DEFAULT TRUE,
    supports_vision BOOLEAN NOT NULL DEFAULT FALSE,
    supports_json BOOLEAN NOT NULL DEFAULT TRUE,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    is_default BOOLEAN NOT NULL DEFAULT FALSE,
    priority INT NOT NULL DEFAULT 100,
    last_check_status VARCHAR(24) NOT NULL DEFAULT 'UNKNOWN' COMMENT 'UNKNOWN / HEALTHY / UNREACHABLE',
    last_check_message VARCHAR(255) NULL,
    last_checked_at DATETIME(6) NULL,
    created_at DATETIME(6) NOT NULL,
    updated_at DATETIME(6) NOT NULL,
    PRIMARY KEY (id),
    INDEX idx_mp_owner_enabled (owner_user_id, enabled, priority),
    INDEX idx_mp_code_default (provider_code, is_default)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS model_routing_policies (
    id BIGINT NOT NULL AUTO_INCREMENT,
    scene_key VARCHAR(48) NOT NULL COMMENT 'chat_default / complex_reasoning / coding / planning / voice',
    description VARCHAR(160) NOT NULL,
    primary_provider_id BIGINT NULL,
    fallback_provider_id BIGINT NULL,
    require_tools BOOLEAN NOT NULL DEFAULT FALSE,
    max_retries INT NOT NULL DEFAULT 1,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    updated_by_user_id BIGINT NULL,
    created_at DATETIME(6) NOT NULL,
    updated_at DATETIME(6) NOT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uk_mrp_scene_key (scene_key),
    INDEX idx_mrp_primary (primary_provider_id),
    INDEX idx_mrp_fallback (fallback_provider_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS model_usage_logs (
    id BIGINT NOT NULL AUTO_INCREMENT,
    user_id BIGINT NOT NULL,
    conversation_id BIGINT NULL,
    agent_task_id BIGINT NULL,
    scene_key VARCHAR(48) NOT NULL DEFAULT 'chat_default',
    provider_code VARCHAR(32) NOT NULL,
    model_name VARCHAR(96) NOT NULL,
    route_reason VARCHAR(255) NOT NULL DEFAULT '',
    prompt_tokens INT NOT NULL DEFAULT 0,
    completion_tokens INT NOT NULL DEFAULT 0,
    total_tokens INT NOT NULL DEFAULT 0,
    latency_ms INT NOT NULL DEFAULT 0,
    success BOOLEAN NOT NULL DEFAULT TRUE,
    error_message VARCHAR(255) NULL,
    created_at DATETIME(6) NOT NULL,
    PRIMARY KEY (id),
    INDEX idx_mul_user_time (user_id, created_at),
    INDEX idx_mul_task (agent_task_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ==================== 2. 知识库与 RAG 系统 ====================

CREATE TABLE IF NOT EXISTS knowledge_bases (
    id BIGINT NOT NULL AUTO_INCREMENT,
    owner_user_id BIGINT NOT NULL,
    scope_type VARCHAR(24) NOT NULL DEFAULT 'PERSONAL' COMMENT 'PERSONAL / PROJECT / FAMILY',
    name VARCHAR(80) NOT NULL,
    description VARCHAR(255) NOT NULL DEFAULT '',
    embedding_provider VARCHAR(32) NOT NULL DEFAULT 'local_hybrid' COMMENT 'openai_compat / local_hybrid',
    embedding_model VARCHAR(96) NOT NULL DEFAULT 'hybrid-bm25-v1',
    created_at DATETIME(6) NOT NULL,
    updated_at DATETIME(6) NOT NULL,
    PRIMARY KEY (id),
    INDEX idx_kb_owner_scope (owner_user_id, scope_type)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS knowledge_documents (
    id BIGINT NOT NULL AUTO_INCREMENT,
    kb_id BIGINT NOT NULL,
    owner_user_id BIGINT NOT NULL,
    filename VARCHAR(180) NOT NULL,
    file_ext VARCHAR(16) NOT NULL,
    file_size BIGINT NOT NULL DEFAULT 0,
    storage_rel_path VARCHAR(255) NOT NULL,
    sha256 VARCHAR(64) NOT NULL,
    status VARCHAR(24) NOT NULL DEFAULT 'UPLOADED' COMMENT 'UPLOADED / PARSING / INDEXED / FAILED',
    chunk_count INT NOT NULL DEFAULT 0,
    error_message VARCHAR(500) NULL,
    created_at DATETIME(6) NOT NULL,
    updated_at DATETIME(6) NOT NULL,
    PRIMARY KEY (id),
    INDEX idx_kdoc_kb_status (kb_id, status),
    INDEX idx_kdoc_owner (owner_user_id),
    CONSTRAINT fk_kdoc_kb FOREIGN KEY (kb_id) REFERENCES knowledge_bases (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS knowledge_chunks (
    id BIGINT NOT NULL AUTO_INCREMENT,
    kb_id BIGINT NOT NULL,
    doc_id BIGINT NOT NULL,
    owner_user_id BIGINT NOT NULL,
    chunk_index INT NOT NULL,
    content LONGTEXT NOT NULL,
    char_len INT NOT NULL DEFAULT 0,
    metadata_json TEXT NULL,
    created_at DATETIME(6) NOT NULL,
    PRIMARY KEY (id),
    INDEX idx_kchunk_kb_doc (kb_id, doc_id, chunk_index),
    INDEX idx_kchunk_owner (owner_user_id),
    CONSTRAINT fk_kchunk_doc FOREIGN KEY (doc_id) REFERENCES knowledge_documents (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ==================== 3. Agent 核心引擎、DAG 调度、工具配置与分层记忆 ====================

CREATE TABLE IF NOT EXISTS agent_tasks (
    id BIGINT NOT NULL AUTO_INCREMENT,
    user_id BIGINT NOT NULL,
    conversation_id BIGINT NULL,
    turn_id VARCHAR(64) NULL,
    entry_channel VARCHAR(24) NOT NULL DEFAULT 'WEB_CHAT' COMMENT 'WEB_CHAT / VOICE_WS / API',
    goal TEXT NOT NULL,
    intent_type VARCHAR(32) NOT NULL DEFAULT 'GENERAL_CHAT' COMMENT 'GENERAL_CHAT / TOOL_SINGLE / KNOWLEDGE_QA / COMPLEX_DAG',
    execution_mode VARCHAR(16) NOT NULL DEFAULT 'FAST' COMMENT 'FAST / DAG',
    status VARCHAR(24) NOT NULL DEFAULT 'PLANNING' COMMENT 'PLANNING / RUNNING / PAUSED / WAITING_APPROVAL / COMPLETED / FAILED / CANCELLED',
    max_steps INT NOT NULL DEFAULT 12,
    timeout_seconds INT NOT NULL DEFAULT 120,
    plan_json LONGTEXT NULL,
    final_summary LONGTEXT NULL,
    error_message VARCHAR(500) NULL,
    created_at DATETIME(6) NOT NULL,
    updated_at DATETIME(6) NOT NULL,
    completed_at DATETIME(6) NULL,
    PRIMARY KEY (id),
    INDEX idx_at_user_status (user_id, status, created_at),
    INDEX idx_at_conv (conversation_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS agent_task_steps (
    id BIGINT NOT NULL AUTO_INCREMENT,
    task_id BIGINT NOT NULL,
    step_key VARCHAR(48) NOT NULL,
    title VARCHAR(160) NOT NULL,
    agent_role VARCHAR(24) NOT NULL DEFAULT 'EXECUTOR' COMMENT 'PLANNER / RESEARCHER / EXECUTOR / VERIFIER / COORDINATOR',
    priority INT NOT NULL DEFAULT 100,
    depends_on_json TEXT NOT NULL,
    conflict_key VARCHAR(96) NULL COMMENT '同 conflict_key 不允许并行执行',
    model_policy_key VARCHAR(48) NOT NULL DEFAULT 'chat_default',
    assigned_provider_code VARCHAR(32) NULL,
    assigned_model_name VARCHAR(96) NULL,
    requires_approval BOOLEAN NOT NULL DEFAULT FALSE,
    pending_action_id BIGINT NULL,
    status VARCHAR(24) NOT NULL DEFAULT 'PENDING' COMMENT 'PENDING / READY / RUNNING / WAITING_APPROVAL / COMPLETED / FAILED / SKIPPED / CANCELLED',
    attempt_count INT NOT NULL DEFAULT 0,
    max_attempts INT NOT NULL DEFAULT 2,
    timeout_seconds INT NOT NULL DEFAULT 45,
    input_json LONGTEXT NULL,
    output_json LONGTEXT NULL,
    error_message VARCHAR(500) NULL,
    created_at DATETIME(6) NOT NULL,
    updated_at DATETIME(6) NOT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uk_ats_task_step (task_id, step_key),
    INDEX idx_ats_task_status (task_id, status),
    CONSTRAINT fk_ats_task FOREIGN KEY (task_id) REFERENCES agent_tasks (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS agent_tool_configs (
    id BIGINT NOT NULL AUTO_INCREMENT,
    tool_name VARCHAR(64) NOT NULL,
    display_name VARCHAR(80) NOT NULL,
    description VARCHAR(255) NOT NULL,
    risk_level VARCHAR(24) NOT NULL DEFAULT 'READ_ONLY' COMMENT 'READ_ONLY / SIDE_EFFECT / SENSITIVE',
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    timeout_seconds INT NOT NULL DEFAULT 20,
    updated_by_user_id BIGINT NULL,
    created_at DATETIME(6) NOT NULL,
    updated_at DATETIME(6) NOT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uk_atc_tool_name (tool_name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS layered_memories (
    id BIGINT NOT NULL AUTO_INCREMENT,
    user_id BIGINT NOT NULL,
    memory_layer VARCHAR(24) NOT NULL COMMENT 'CONVERSATION_SUMMARY / USER_FACT / TASK_WORKING / TASK_ARCHIVE',
    scope_ref VARCHAR(64) NULL COMMENT '如 conversation:12 或 task:5',
    memory_key VARCHAR(120) NULL COMMENT '同 key 更新冲突覆盖使用',
    content TEXT NOT NULL,
    source_type VARCHAR(32) NOT NULL DEFAULT 'AGENT' COMMENT 'USER / AGENT / TOOL / KNOWLEDGE',
    source_ref VARCHAR(120) NULL,
    confidence DOUBLE NOT NULL DEFAULT 1.0,
    expires_at DATETIME(6) NULL,
    active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at DATETIME(6) NOT NULL,
    updated_at DATETIME(6) NOT NULL,
    PRIMARY KEY (id),
    INDEX idx_lm_user_layer_active (user_id, memory_layer, active, updated_at),
    INDEX idx_lm_scope (user_id, scope_ref),
    INDEX idx_lm_key (user_id, memory_key)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
