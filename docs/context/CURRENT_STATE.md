# Project JARVIS｜当前热态入口（CURRENT_STATE）

> L1 热启动文件。保持精简；历史细节见 [archive/TASKS_HISTORY_T001_T022.md](./archive/TASKS_HISTORY_T001_T022.md) 与 [archive/HANDOFF_ARCHIVE_T004_T022.md](./archive/HANDOFF_ARCHIVE_T004_T022.md)，产品全貌与重建路线图见 [../product/PRODUCT_ROADMAP.md](../product/PRODUCT_ROADMAP.md)。

## 1. 当前阶段与主线
- **主里程碑**：**已完成 Pre-M3（`9fe7896`, `b1cb294`）与 M3（`T-014` Web 语音交互、`T-015` Windows Electron 桌面端、`T-051` 小狗宠物基础框架 `BASE_FRAMEWORK_DONE`），待独立 Verifier 验收与本地提交后自动进入 M4**。
- **M3 核心交付与实测**：
  - **Web 语音（`T-014`）**：`VoiceController` + `/v1/voice/status`、`deploy/download-voice-models.ps1`、`web/src/voice/` 可替换双引擎（`WsVoiceEngine` + `BrowserSpeechEngine`）与 `VoiceControlBar.tsx`（连续对话、打断、暂停/继续/停止、设备选择、隐私提示、0 error Browser E2E PASS）。
  - **Windows 桌面端与小狗框架（`T-015`, `T-051`）**：`desktop/`（Electron + TS，托盘、快捷键、开机自启、通知、断网重连、更新预留、小狗 8 态自然轮廓悬浮窗 `BASE_FRAMEWORK_DONE`），`desktop` test 5/5、Electron `--smoke-test` PASS、`dist:win` 生成 `Project JARVIS-0.3.0-win-x64.exe`。
  - **冻结与阻塞保护**：`T-050` 维持 `DEFERRED`（`web/src/home3d/*` 与 `Home3DPage.tsx` 零改动）；`T-016` 真实小狗外观待用户照片；`.env` 与用户 `.mp4`/`.txt` 未跟踪保护。

## 2. Git 与工作区基线
- **主分支**：`master`（保留不改名）；当前 `HEAD`：`4469a16`（`4469a165b4ecdc8be65c4b497e9435ede3dfa9bd`，`feat(jarvis): complete T-024 integration regression`）；里程碑标签：`v0.1-mvp`（`d5a03e0`）。未执行 `push` / Release。
- **工作区现状**：`T-024` 提交后基线 clean；当前工作区包含本轮全项目连续性审计与 `docs/product/`、`docs/context/`、`docs/TEAM_TASKS.md` 文档更新（待审阅，未执行 `git add`/`git commit`）。
- **既有 Worktree**：保留历史 2 个 subagent worktree，未做清理，禁止擅自删除。
- **提交门禁**：已获 `JARVIS-MASTER-AUTODEV-001` 一次性阶段提交授权（阶段测试+独立 Verifier PASS 后本地 `git commit`；**严禁自动 `git push`/`git tag`**；保持 `.env`、`docs/dfc26b2ceae0552fc1219cd8125d3d5e.mp4`、`docs/项目设计执行方案.txt` 未跟踪且不改动）。

## 3. 活跃阻塞与观察边界
- **本地语音 ASR 模型**：`Systran/faster-whisper-small` `model.bin` 因 HF 官方通道阻断仍标 `BLOCKED`（详见归档 `T-013-P3`，已排入 `P-M3B` 解阻）。
- **小狗伙伴素材**：仅 `T-016` 真实小狗外观还原与素材定型等待用户提供真实小狗照片；`T-015` 桌面基础框架（桌面壳、Web 承载、悬浮窗、状态订阅与基础交互）不因此阻塞。
- **历史非阻塞观察**：7 项 M1 观察留存于 [archive/TASKS_HISTORY_T001_T022.md](./archive/TASKS_HISTORY_T001_T022.md#11-已知遗留与长期观察清单完整保留-7-项)；`T-024` 遗留体验项（前端 `MEMBER` 路由按钮未置灰）与 `docs/learning/` 复盘补记已登记至 [FEATURE_TRACEABILITY.md](../product/FEATURE_TRACEABILITY.md)。
- **启动预算说明**：分层文档体系旨在降低常规启动冗余，**不宣称 25k–45k Token 启动预算已达成或有保证**，实际启动开销留待 `T-028` 新窗口实测。
