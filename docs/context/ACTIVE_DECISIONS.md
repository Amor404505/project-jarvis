# Project JARVIS｜有效工程决策（ACTIVE_DECISIONS）

> L1 热启动文件。仅记录当前持续生效的架构、环境与边界决策；历史明细见 [archive/TASKS_HISTORY_T001_T022.md](./archive/TASKS_HISTORY_T001_T022.md)。

## 1. 研发协同与交付策略
- **2026-12-10 策略**：项目进度优先；AI 研发团队负责分析、调研、架构、编码、测试与独立验收；Human Supervisor 掌管需求确认、方案批准、高危授权、Git 审批与最终验收；过程技术沉淀持续写入 `docs/learning/`。
- **协议与技能**：总规范见 [../../GEMINI.md](../../GEMINI.md)，完整流程见 [../多智能体研发团队执行协议 v1.3.md](../多智能体研发团队执行协议%20v1.3.md)，按需技能位于 `.agents/skills/`。

## 2. 技术栈与契约冻结项
- **基础运行时**：`server/` 保持 JDK 21（Temurin-21），严禁擅自升级；`MySQL 8.4` 增量 17 表基线（`docs/db/V20261210_01__m25_agent_models_kb.sql`）。
- **M2 语音路线 B**：`Silero VAD` + `faster-whisper CPU int8` + 隔离可选 `edge-tts`（不得作为唯一强依赖）；依赖隔离在 `ai-service/requirements-voice.txt`。
- **M2.5 依赖与契约**：RAG 依赖隔离在 `ai-service/requirements-rag.txt`（零 PyTorch/AGPL）；跨端接口契约以 [../contracts/M2.5-agent-models-rag-contract.md](../contracts/M2.5-agent-models-rag-contract.md) 与 [../contracts/M2-voice-ws-contract.md](../contracts/M2-voice-ws-contract.md) 为准。

## 3. 双记忆域硬隔离（不可混淆）
- **JARVIS 产品运行态记忆**：指用户对话与任务执行时写入 MySQL `layered_memories` 表、由 `LayeredMemoryService`（`server/`）和 `app/agent/memory_context.py`（`ai-service/`）管理的业务记忆。
- **Antigravity 研发会话上下文**：指研发团队跨会话协作使用的 `GEMINI.md`、`docs/context/`、`docs/TEAM_TASKS.md` 与 `.agents/`。两者**完全独立**，严禁混为一谈或互相替代。

## 4. 安全、子 Agent 与排期红线
- 绝不提交或打印 `.env`、密钥与令牌；未经批准不执行 `git commit/tag/push`、不装依赖、不改库结构、不启 `/swarm`。
- 子 Agent 仅接收任务专属最小 Brief，回传严格 **≤ 60 行且 ≤ 4 KB**。
- 严禁篡改 `T-014`–`T-016`（预留）与 `T-023`、`T-024` 的既定任务定义与排期。
