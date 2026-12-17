# Project JARVIS｜当前热态入口（CURRENT_STATE）

> L1 热启动文件。保持精简；历史细节见 [archive/TASKS_HISTORY_T001_T022.md](./archive/TASKS_HISTORY_T001_T022.md) 与 [archive/HANDOFF_ARCHIVE_T004_T022.md](./archive/HANDOFF_ARCHIVE_T004_T022.md)，产品全貌与重建路线图见 [../product/PRODUCT_ROADMAP.md](../product/PRODUCT_ROADMAP.md)。

## 1. 当前阶段与主线
- **主里程碑**：**已完成 Pre-M3、M3、M4（`7e38927`, `870e0c0`, `721245c`）；M5（`T-037`/`T-054` 移动端与 `T-047` `#/control-panel` 玄关中控屏）已完成开发与全套自动化/E2E 验证，待独立 Verifier 验收与本地 Commit 后进入 M6**。
- **M5 核心交付与实测**：
  - **统一设备会话（`server/`）**：`V20261217_04__m5_mobile_device_sessions.sql`、`POST /api/auth/refresh` Token 轮换与 `GET/DELETE /api/auth/sessions` 属主校验（`M5MobileSessionTests` PASS）。
  - **移动端与玄关中控屏（`mobile/`, `T-037`, `T-054`, `T-047`）**：`mobile/`（手机 `<768px`/平板 `>=768px` 响应式布局、iOS 后台语音暂停与权限声明、Android Gradle/Manifest 工程骨架、Refresh 自动续签；原生 APK/IPA 构建受限于宿主缺少 Android SDK/Xcode 诚实标 `CODE_COMPLETE`）；`#/control-panel` 横屏大触控面板完成房间过滤、一键场景、设备 `{ power }` 真实翻转、模拟能源展示与触控锁定（Browser E2E 0 error PASS）。
  - **冻结与阻塞保护**：`T-050` 维持 `DEFERRED`（`web/src/home3d/*` 与 `Home3DPage.tsx` 零改动）；`T-016` 真实小狗外观待用户照片；原生 APK/IPA 编译待 SDK/Xcode；`.env` 与用户 `.mp4`/`.txt` 未跟踪保护。

## 2. Git 与工作区基线
- **主分支**：`master`（保留不改名）；当前 `HEAD`：`721245c`（`721245c31a112ad9bc1f83605ab5feb2a2066cf7`，`feat(smart-home): complete smart home integration`）；阶段 0/1/2 本地提交均已落盘且未执行 `push` / Release。
- **工作区现状**：`T-024` 提交后基线 clean；当前工作区包含本轮全项目连续性审计与 `docs/product/`、`docs/context/`、`docs/TEAM_TASKS.md` 文档更新（待审阅，未执行 `git add`/`git commit`）。
- **既有 Worktree**：保留历史 2 个 subagent worktree，未做清理，禁止擅自删除。
- **提交门禁**：已获 `JARVIS-MASTER-AUTODEV-001` 一次性阶段提交授权（阶段测试+独立 Verifier PASS 后本地 `git commit`；**严禁自动 `git push`/`git tag`**；保持 `.env`、`docs/dfc26b2ceae0552fc1219cd8125d3d5e.mp4`、`docs/项目设计执行方案.txt` 未跟踪且不改动）。

## 3. 活跃阻塞与观察边界
- **本地语音 ASR 模型**：`Systran/faster-whisper-small` `model.bin` 因 HF 官方通道阻断仍标 `BLOCKED`（详见归档 `T-013-P3`，已排入 `P-M3B` 解阻）。
- **小狗伙伴素材**：仅 `T-016` 真实小狗外观还原与素材定型等待用户提供真实小狗照片；`T-015` 桌面基础框架（桌面壳、Web 承载、悬浮窗、状态订阅与基础交互）不因此阻塞。
- **历史非阻塞观察**：7 项 M1 观察留存于 [archive/TASKS_HISTORY_T001_T022.md](./archive/TASKS_HISTORY_T001_T022.md#11-已知遗留与长期观察清单完整保留-7-项)；`T-024` 遗留体验项（前端 `MEMBER` 路由按钮未置灰）与 `docs/learning/` 复盘补记已登记至 [FEATURE_TRACEABILITY.md](../product/FEATURE_TRACEABILITY.md)。
- **启动预算说明**：分层文档体系旨在降低常规启动冗余，**不宣称 25k–45k Token 启动预算已达成或有保证**，实际启动开销留待 `T-028` 新窗口实测。
