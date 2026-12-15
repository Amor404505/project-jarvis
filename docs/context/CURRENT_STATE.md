# Project JARVIS｜当前热态入口（CURRENT_STATE）

> L1 热启动文件。保持精简；历史细节见 [archive/TASKS_HISTORY_T001_T022.md](./archive/TASKS_HISTORY_T001_T022.md) 与 [archive/HANDOFF_ARCHIVE_T004_T022.md](./archive/HANDOFF_ARCHIVE_T004_T022.md)。

## 1. 当前阶段与主线
- **主里程碑**：**M2.5 进行中** — 后端/AI 批次（`T-017`–`T-022`）及研发上下文治理（`T-025`–`T-026`）已完成；**下一待启动任务为 `T-023`（M2.5 Web 前端）**，整体验收 `T-024` 仍为待启动。
- **治理专项与暂缓项**：**T-025** / **T-026** 经独立验收（实质 11/11 PASS、门禁 V1.1 原始 NO-GO）并获 Human Supervisor **路径 B 追认**（认可本地提交 `7b2a73e` 生效，最终状态 `GO`）；**T-027、T-028 暂缓**（不启用 Hooks、不实现预算脚本）。
- **预留与排期**：`T-014`（Web 语音）、`T-015`–`T-016`（M3 桌面端与小狗）、`T-023`、`T-024` 均在 [../TEAM_TASKS.md](../TEAM_TASKS.md) 原样保留，严禁擅改或挪用。

## 2. Git 与工作区基线
- **主分支**：`master`（保留不改名）；当前 `HEAD`：`7b2a73eed08ede1bfc27121674a4fdabe0ba0360`（`T-025`/`T-026` 追认基线）；里程碑标签：`v0.1-mvp`（`d5a03e0`）。未执行 `push` / Release。
- **既有 Worktree**：保留历史 2 个 subagent worktree，未做清理，禁止擅自删除。
- **提交门禁**：`T-025`/`T-026` 本地提交 `7b2a73e` 已获 Human Supervisor 路径 B 追认生效；本轮状态收口修改待人工审批后提交（未获明确“批准提交”前不执行 `git add`/`git commit`）。

## 3. 活跃阻塞与观察边界
- **本地语音 ASR 模型**：`Systran/faster-whisper-small` `model.bin` 因 HF 官方通道阻断仍标 `BLOCKED`（详见归档 `T-013-P3`）。
- **历史非阻塞观察（7 项）**：完整留存于 [archive/TASKS_HISTORY_T001_T022.md](./archive/TASKS_HISTORY_T001_T022.md#11-已知遗留与长期观察清单完整保留-7-项)，新会话按需查阅。
- **启动预算说明**：本轮仅落地文档分层与技能规范，**不宣称 25k–45k Token 启动预算已达成或有保证**，实际启动开销留待 `T-028` 新窗口实测。
