---
trigger: model_decision
description: Context hygiene rules for Project JARVIS sessions covering hot/cold layering, minimal subagent briefs, 60-line/4KB return limits, and strict separation between runtime DB memory and Antigravity dev session context.
---

# Project JARVIS｜研发上下文卫生规范（按需加载）

> 适用场景：新会话启动、任务归档瘦身、委派子 Agent / Swarm 工人、或梳理研发上下文与交接状态。

## 1. 热冷分层读写纪律
1. **L1 热启动优先**：新会话仅首读 `docs/context/CURRENT_STATE.md`、`docs/context/ACTIVE_DECISIONS.md` 与 `docs/TEAM_TASKS.md`（层级见 `docs/context/CONTEXT_INDEX.md`）。
2. **禁止默认全量加载 L3**：非历史排障或学习场景，不主动读取 `docs/context/archive/`、`docs/多智能体研发团队执行协议 v1.3.md` 全文或 `docs/requirements.md` 全文。
3. **热入口保持极简**：`CURRENT_STATE.md` 与 `ACTIVE_DECISIONS.md` 只保留当前状态、阻塞与生效边界，禁止把详细治理规则或历史日志写回热入口与 `GEMINI.md`。

## 2. 双记忆域硬隔离
- **JARVIS 产品运行态记忆**：MySQL `layered_memories`、`server/` `LayeredMemoryService`、`ai-service/app/agent/memory_context.py` 管理的终端用户业务记忆。
- **Antigravity 研发会话上下文**：`GEMINI.md`、`docs/context/`、`docs/TEAM_TASKS.md`、`.agents/`。
- 两者属完全不同的系统域，严禁混为一谈、互相替代或在方案中交叉引用误用。

## 3. 子 Agent 最小 Brief 与回传上限
1. **最小 Brief**：Coordinator 委派子 Agent 时必须使用 [subagent-brief-template.md](../skills/jarvis-context-handoff/resources/subagent-brief-template.md)，仅注入任务 ID、目标、允许改动路径、最小必读文件与验收标准，禁止整库/整文档灌入。
2. **回传上限硬约束**：所有子 Agent / Swarm 工人回传正文必须为简体中文结构化摘要，**严格 ≤ 60 行且 ≤ 4 KB**（仅保留关键命令、退出码、文件路径与结论；长日志留在本地或精简引用）。
3. **读取效率**：优先遵循 `agy-fast` 分批读/搜规范（小文件并行 `read_file`，大文件先纲要/分段读取），避免无意义全文扫读污染上下文。

## 4. 先迁后删与实测边界
- **先迁后改**：历史任务与交接必须先完整写入 `docs/context/archive/` 并脚本校验 0 丢失后，才允许瘦身 `docs/TEAM_TASKS.md`；严禁擅改 `T-014`–`T-016`、`T-023`、`T-024` 既定排期。
- **禁止虚标 Token 承诺**：分层治理旨在降低冗余，**不得宣称 25k–45k Token 启动预算已保证达成**；实际开销留待 `T-028` 新窗口实测验证。
