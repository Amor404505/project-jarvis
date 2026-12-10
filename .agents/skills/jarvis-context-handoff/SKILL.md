---
name: jarvis-context-handoff
description: Use when starting a fresh Project JARVIS session from hot context files, assembling minimal subagent briefs with 60-line/4KB output caps, or archiving completed tasks and updating handoff state safely.
---

# JARVIS 上下文治理与跨会话交接规范

本技能指导 Coordinator 与各角色执行轻量热启动、最小子 Agent 委派与无损交接归档，配套规则见 [context-hygiene.md](../../rules/context-hygiene.md)。

## 一、新会话 L1 热启动步骤
1. 仅读取 L1 三文件：[CURRENT_STATE.md](../../../docs/context/CURRENT_STATE.md)、[ACTIVE_DECISIONS.md](../../../docs/context/ACTIVE_DECISIONS.md)、[TEAM_TASKS.md](../../../docs/TEAM_TASKS.md)。
2. 需要定位契约、源码或历史归档时，再查 [CONTEXT_INDEX.md](../../../docs/context/CONTEXT_INDEX.md) 按需读取目标文件，不全文重读 `docs/requirements.md` 或冷归档。
3. 严守双记忆域隔离：研发会话上下文（`docs/context/`）与 JARVIS 产品运行态数据库记忆（`layered_memories`）完全独立，禁止混淆。

## 二、组装子 Agent 最小 Brief
1. 按角色选用 [subagent-brief-template.md](./resources/subagent-brief-template.md) 对应模板（Executor / Verifier / Planner-Researcher）。
2. Brief 仅提供：任务 ID、单句目标、严格目录/文件锁、2–4 个必读契约或源码路径、验证命令与禁止项。
3. 明确要求回传简体中文结构化摘要，**严格 ≤ 60 行且 ≤ 4 KB**，禁止粘贴整段代码或长日志。

## 三、任务收尾更新与无损归档步骤
1. **先迁后改**：若需归档已完成任务，先将完整记录、遗留观察与交接段落迁入 `docs/context/archive/` 并核对 SHA、任务 ID、链接 0 丢失后，再精简 `docs/TEAM_TASKS.md`。
2. **保护排期**：更新看板时严禁修改未授权任务及预留编号（如 `T-014`–`T-016`、`T-023`、`T-024`）的定义与排期。
3. **同步热入口**：仅刷新 `CURRENT_STATE.md` 与 `TEAM_TASKS.md` 的精简状态与最近 2 条交接摘要，不在热入口堆砌长文规则。
4. **实测边界与门禁**：严禁宣称 `25k–45k Token` 已保证达成（留待 `T-028` 实测）；收尾停在 Git Commit 门禁之前，等待 Human Supervisor 批准后再提交，不擅自清理现有 worktree。

## 四、自查清单
- [ ] 热入口（`CURRENT_STATE.md` / `ACTIVE_DECISIONS.md` / `CONTEXT_INDEX.md`）与 `GEMINI.md` 保持精简。
- [ ] 所有子 Agent Brief 明确 `≤ 60 行 / 4 KB` 回传上限。
- [ ] 历史记录 0 丢失、相对链接有效、未改动禁止范围文件。
