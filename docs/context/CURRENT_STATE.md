# Project JARVIS｜当前热态入口（CURRENT_STATE）

> L1 热启动文件。保持精简；历史细节见 [archive/TASKS_HISTORY_T001_T022.md](./archive/TASKS_HISTORY_T001_T022.md) 与 [archive/HANDOFF_ARCHIVE_T004_T022.md](./archive/HANDOFF_ARCHIVE_T004_T022.md)，产品全貌与重建路线图见 [../product/PRODUCT_ROADMAP.md](../product/PRODUCT_ROADMAP.md)。

## 1. 当前阶段与主线
- **主里程碑**：**已完成 Pre-M3～M7 全部软件研发阶段（16 笔本地 Commit 已落盘，最新 `9c1bc7a`）以及阶段 6（3D 独立调研 + 第十六章全套总交付文档），全栈 5 模块终态回归全绿，待 Final Independent Verifier 终签后执行收官 Commit（不 Push）**。
- **阶段 6 核心交付与诚实口径**：
  - **3D 独立调研（`T-050 = DEFERRED`）**：已通过 GitHub API 全量核验 9+4 个 3D 开源仓库，浅克隆并在独立端口启动 `OpenHome3D` (`5191`) 与 `openPlan3D` (`5192`)（HTTP 200）；因调用 `browser` 子 Agent 遭遇 `RESOURCE_EXHAUSTED (429)`，实时多视角截屏记为 `PARTIAL`，完整源码渲染评估与推荐路线见 [3D-ENGINE-VISUAL-UPGRADE-EVALUATION.md](../reports/3D-ENGINE-VISUAL-UPGRADE-EVALUATION.md)；`web/src/home3d/*` 与 `Home3DPage.tsx` 自 `b1cb294` 起零改动。
  - **第十六章全套总交付文档**：已输出 `MASTER-{DEPLOYMENT-GUIDE,USER-GUIDE,ARCHITECTURE-OVERVIEW,SECURITY-AND-PRIVACY,OPEN-SOURCE-REFERENCE-LIST}.md` 与 `docs/reports/MASTER-{PROJECT-FINAL-ACCEPTANCE,TEST-SUMMARY,VERIFIER-SUMMARY,GIT-COMMIT-REPORT,REMAINING-BLOCKERS}.md`。
  - **终态全量回归（最新复跑）**：`server` `mvn test` 59/59 PASS（13 类）、`ai-service` `pytest` 71/71 PASS、`web` build + test 4/4 PASS、`mobile` build + test 3/3 PASS、`desktop` test 5/5 PASS。

## 2. Git 与工作区基线
- **主分支**：`master`（保留不改名）；当前 `HEAD`：`9c1bc7a`（`9c1bc7ac92a610170f7fb969f84ba14f5837e9f7`，`feat(plugin): complete modular extension system`）；阶段 0–5 共 16 笔本地提交已落盘，严禁 `git push` / `git tag`。
- **工作区现状**：`T-024` 提交后基线 clean；当前工作区包含本轮全项目连续性审计与 `docs/product/`、`docs/context/`、`docs/TEAM_TASKS.md` 文档更新（待审阅，未执行 `git add`/`git commit`）。
- **既有 Worktree**：保留历史 2 个 subagent worktree，未做清理，禁止擅自删除。
- **提交门禁**：已获 `JARVIS-MASTER-AUTODEV-001` 一次性阶段提交授权（阶段测试+独立 Verifier PASS 后本地 `git commit`；**严禁自动 `git push`/`git tag`**；保持 `.env`、`docs/dfc26b2ceae0552fc1219cd8125d3d5e.mp4`、`docs/项目设计执行方案.txt` 未跟踪且不改动）。

## 3. 活跃阻塞与观察边界
- **本地语音 ASR 模型**：`Systran/faster-whisper-small` `model.bin` 因 HF 官方通道阻断仍标 `BLOCKED`（详见归档 `T-013-P3`，已排入 `P-M3B` 解阻）。
- **小狗伙伴素材**：仅 `T-016` 真实小狗外观还原与素材定型等待用户提供真实小狗照片；`T-015` 桌面基础框架（桌面壳、Web 承载、悬浮窗、状态订阅与基础交互）不因此阻塞。
- **历史非阻塞观察**：7 项 M1 观察留存于 [archive/TASKS_HISTORY_T001_T022.md](./archive/TASKS_HISTORY_T001_T022.md#11-已知遗留与长期观察清单完整保留-7-项)；`T-024` 遗留体验项（前端 `MEMBER` 路由按钮未置灰）与 `docs/learning/` 复盘补记已登记至 [FEATURE_TRACEABILITY.md](../product/FEATURE_TRACEABILITY.md)。
- **启动预算说明**：分层文档体系旨在降低常规启动冗余，**不宣称 25k–45k Token 启动预算已达成或有保证**，实际启动开销留待 `T-028` 新窗口实测。
