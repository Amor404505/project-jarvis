# Project JARVIS｜当前热态入口（CURRENT_STATE）

> L1 热启动文件。保持精简；历史细节见 [archive/TASKS_HISTORY_T001_T022.md](./archive/TASKS_HISTORY_T001_T022.md) 与 [archive/HANDOFF_ARCHIVE_T004_T022.md](./archive/HANDOFF_ARCHIVE_T004_T022.md)，产品全貌与重建路线图见 [../product/PRODUCT_ROADMAP.md](../product/PRODUCT_ROADMAP.md)。

## 1. 当前阶段与主线
- **主里程碑**：**已完成 Pre-M3～M6（最新提交 `2c6fb8d`）；M7（`T-056` 多用户多家庭隔离与模块化插件注册中心）已完成开发与全套测试，待独立 Verifier 验收与本地 Commit 后进入阶段 6（3D 独立调研 + 终期交付文档）**。
- **M7 核心交付与实测**：
  - **多家庭平台隔离（`server/`, `V20261217_05`）**：`FamilyEntity`/`FamilyMemberEntity`/`FamilyInviteEntity` + `FamilyManagementController`（创建隔离家庭、ADMIN 邀请码与单次核销、同家庭成员调权与跨家庭 403 拦截）；`ModelBudgetService` 升级为 `sumFamilyTotalTokensSince` 按家庭维度隔离预算统计。
  - **模块化插件架构**：`JarvisPluginEntity` + `PluginRegistryController`（预置 7 大核心模块，`camera-vision` 默认禁用；支持自定义插件注册、配置更新、独立启停、卸载及核心模块删除保护）。
  - **冻结与阻塞保护**：`T-050` 维持 `DEFERRED`（`web/src/home3d/*` 与 `Home3DPage.tsx` 零改动）；`.env` 与用户 `.mp4`/`.txt` 未跟踪保护。

## 2. Git 与工作区基线
- **主分支**：`master`（保留不改名）；当前 `HEAD`：`2c6fb8d`（`2c6fb8de135b0b4015fd9dc0f92fb48ae1efc115`，`feat(update): complete update management`）；阶段 0–4 本地提交均已落盘且未执行 `push` / Release。
- **工作区现状**：`T-024` 提交后基线 clean；当前工作区包含本轮全项目连续性审计与 `docs/product/`、`docs/context/`、`docs/TEAM_TASKS.md` 文档更新（待审阅，未执行 `git add`/`git commit`）。
- **既有 Worktree**：保留历史 2 个 subagent worktree，未做清理，禁止擅自删除。
- **提交门禁**：已获 `JARVIS-MASTER-AUTODEV-001` 一次性阶段提交授权（阶段测试+独立 Verifier PASS 后本地 `git commit`；**严禁自动 `git push`/`git tag`**；保持 `.env`、`docs/dfc26b2ceae0552fc1219cd8125d3d5e.mp4`、`docs/项目设计执行方案.txt` 未跟踪且不改动）。

## 3. 活跃阻塞与观察边界
- **本地语音 ASR 模型**：`Systran/faster-whisper-small` `model.bin` 因 HF 官方通道阻断仍标 `BLOCKED`（详见归档 `T-013-P3`，已排入 `P-M3B` 解阻）。
- **小狗伙伴素材**：仅 `T-016` 真实小狗外观还原与素材定型等待用户提供真实小狗照片；`T-015` 桌面基础框架（桌面壳、Web 承载、悬浮窗、状态订阅与基础交互）不因此阻塞。
- **历史非阻塞观察**：7 项 M1 观察留存于 [archive/TASKS_HISTORY_T001_T022.md](./archive/TASKS_HISTORY_T001_T022.md#11-已知遗留与长期观察清单完整保留-7-项)；`T-024` 遗留体验项（前端 `MEMBER` 路由按钮未置灰）与 `docs/learning/` 复盘补记已登记至 [FEATURE_TRACEABILITY.md](../product/FEATURE_TRACEABILITY.md)。
- **启动预算说明**：分层文档体系旨在降低常规启动冗余，**不宣称 25k–45k Token 启动预算已达成或有保证**，实际启动开销留待 `T-028` 新窗口实测。
