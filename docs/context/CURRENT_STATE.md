# Project JARVIS｜当前热态入口（CURRENT_STATE）

> L1 热启动文件。保持精简；历史细节见 [archive/TASKS_HISTORY_T001_T022.md](./archive/TASKS_HISTORY_T001_T022.md) 与 [archive/HANDOFF_ARCHIVE_T004_T022.md](./archive/HANDOFF_ARCHIVE_T004_T022.md)。

## 1. 当前阶段与主线
- **主里程碑**：**M2.5 进行中** — 后端/AI 批次（`T-017`–`T-022`）已验收并提交至 `master`；前端 `T-023` 与整体验收 `T-024` 仍为待启动。
- **当前授权专项**：**T-025**（`docs/context/` 热入口与历史无损归档）与 **T-026**（`jarvis-context-handoff` 技能、最小 Brief 模板与规则升级）实施中；**T-027、T-028 暂缓**（不启用 Hooks、不实现预算脚本）。
- **预留与排期**：`T-014`（Web 语音）、`T-015`–`T-016`（M3 桌面端与小狗）、`T-023`、`T-024` 均在 [../TEAM_TASKS.md](../TEAM_TASKS.md) 原样保留，严禁擅改或挪用。

## 2. Git 与工作区基线
- **主分支**：`master`（保留不改名）；当前 `HEAD`：`ec78eda`（`T-022`）；里程碑标签：`v0.1-mvp`（`d5a03e0`）。未执行 `push` / Release。
- **既有 Worktree**：保留历史 2 个 subagent worktree，未做清理，禁止擅自删除。
- **提交门禁**：T-025/T-026 验收后**暂停于 Git Commit #1 之前**，等待 Human Supervisor 明确批准。

## 3. 活跃阻塞与观察边界
- **本地语音 ASR 模型**：`Systran/faster-whisper-small` `model.bin` 因 HF 官方通道阻断仍标 `BLOCKED`（详见归档 `T-013-P3`）。
- **历史非阻塞观察（7 项）**：完整留存于 [archive/TASKS_HISTORY_T001_T022.md](./archive/TASKS_HISTORY_T001_T022.md#11-已知遗留与长期观察清单完整保留-7-项)，新会话按需查阅。
- **启动预算说明**：本轮仅落地文档分层与技能规范，**不宣称 25k–45k Token 启动预算已达成或有保证**，实际启动开销留待 `T-028` 新窗口实测。
