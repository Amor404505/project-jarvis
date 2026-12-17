# Project JARVIS｜当前热态入口（CURRENT_STATE）

> L1 热启动文件。保持精简；历史细节见 [archive/TASKS_HISTORY_T001_T022.md](./archive/TASKS_HISTORY_T001_T022.md) 与 [archive/HANDOFF_ARCHIVE_T004_T022.md](./archive/HANDOFF_ARCHIVE_T004_T022.md)，产品全貌与重建路线图见 [../product/PRODUCT_ROADMAP.md](../product/PRODUCT_ROADMAP.md)。

## 1. 当前阶段与主线
- **主里程碑**：**已完成 P0–P3 底座与 Pre-M3（`T-049` 安全/审批/离线/SSL/语音上下文/滑块同步加固），已获 Human Supervisor 一次性授权（`JARVIS-MASTER-AUTODEV-001`）按阶段自主推进 M3–M7，独立验收后自动本地 Commit（禁止自动 Push）**。
- **P0–P3 与 Pre-M3 核心交付**：
  - **总控与规划**：交付 [MASTER-ROADMAP.md](../MASTER-ROADMAP.md)、[MASTER-REQUIREMENTS-COVERAGE.md](../MASTER-REQUIREMENTS-COVERAGE.md)、[MASTER-AUTODEV-EXECUTION-PLAN.md](../MASTER-AUTODEV-EXECUTION-PLAN.md)、[MASTER-RELEASE-AND-GIT-LOG.md](../MASTER-RELEASE-AND-GIT-LOG.md)，继承全部历史需求与 P0 架构契约。
  - **P2 智能家居与 `T-049` 加固**：`V20261217_01` + `V20261217_02` 增量表、`VirtualIoTAdapter`、`HomeAssistantAdapter`（`verifySsl` 与安全数字解析）、`WorkspaceService` 强权限隔离（门锁/总闸仅 `ADMIN` 可批）、`expiresAt` 410 过期、`REQUIRES_NEW` 并发抢占防重与失败落 `FAILED`、离线设备 409 拒控、同设备待审批防重、语音 `smart_home_summary` 注入与前端滑块同步。
  - **P3 3D 数字孪生与 `T-050` 冻结声明**：保留已建 `web/src/home3d/` 与 `Home3DPage.tsx` 基座（零修改）；**`T-050` 维持 `DEFERRED`**，仅在阶段 6 于 `research/3d-visual-evaluation/` 开展独立调研，**不阻塞 M3 独立放行**。
  - **最新实测证据**：`mvn.cmd test -q` **51/51** PASS、`pytest -q` **67/67** PASS、`npm run build` PASS、真实 Browser E2E (`http://127.0.0.1:5173`) **PASS**（0 console error）。
- **预留与阻塞项（诚实定级）**：`T-014`（即将进入 M3）、`T-015`（即将进入 M3，采用 Electron）、`T-051`（即将进入 M3）、`T-016`（真实小狗形象待照片）、`T-050`（`DEFERRED`）。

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
