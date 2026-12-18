# Project JARVIS｜当前热态入口（CURRENT_STATE）

> L1 热启动文件。保持精简；历史细节见 [archive/TASKS_HISTORY_T001_T022.md](./archive/TASKS_HISTORY_T001_T022.md) 与 [archive/HANDOFF_ARCHIVE_T004_T022.md](./archive/HANDOFF_ARCHIVE_T004_T022.md)，产品全貌与重建路线图见 [../product/PRODUCT_ROADMAP.md](../product/PRODUCT_ROADMAP.md)。

## 1. 当前阶段与主线
- **主里程碑**：**已完成 Pre-M3～M7 全部软件研发阶段、阶段 6（3D 独立调研 `057dde7` + 第十六章全套总交付文档 `87bfe0f`）以及本轮 M7 最终验收与前后端一致性收尾；全栈 5 模块终态回归全绿**。
- **阶段 6 与 M7 收尾交付口径**：
  - **M7 最终验收收尾**：在原 `80523ca` / `9c1bc7a` 基础上补齐 Web `FamilyPage.tsx` 多家庭治理与插件注册中心界面（含内置防删双保险与服务端状态同步）、扩充 `M7PlatformPluginTests` 跨家庭隔离/同家庭调权/过期邀请（410）/跨家庭插件隔离断言、新增 `web/tests/pluginState.test.ts`（Web 单测升至 8/8）并归档 [M7-FINAL-ACCEPTANCE-AND-GIT-REPORT.md](../reports/M7-FINAL-ACCEPTANCE-AND-GIT-REPORT.md)。
  - **3D 独立调研（`T-050 = DEFERRED`）**：已通过 GitHub API 全量核验 9+4 个 3D 开源仓库，浅克隆并在独立端口启动 `OpenHome3D` (`5191`) 与 `openPlan3D` (`5192`)（HTTP 200）；因调用 `browser` 子 Agent 遭遇 `RESOURCE_EXHAUSTED (429)`，实时多视角截屏记为 `PARTIAL`，完整源码渲染评估与推荐路线见 [3D-ENGINE-VISUAL-UPGRADE-EVALUATION.md](../reports/3D-ENGINE-VISUAL-UPGRADE-EVALUATION.md)；`web/src/home3d/*` 与 `Home3DPage.tsx` 自 `b1cb294` 起零改动。
  - **第十六章全套总交付文档**：已输出 `MASTER-{DEPLOYMENT-GUIDE,USER-GUIDE,ARCHITECTURE-OVERVIEW,SECURITY-AND-PRIVACY,OPEN-SOURCE-REFERENCE-LIST}.md` 与 `docs/reports/MASTER-{PROJECT-FINAL-ACCEPTANCE,TEST-SUMMARY,VERIFIER-SUMMARY,GIT-COMMIT-REPORT,REMAINING-BLOCKERS}.md`。
  - **终态全量回归（最新复跑）**：`server` `mvn test` 59/59 PASS（13 类）、`ai-service` `pytest` 71/71 PASS、`web` build + test 8/8 PASS、`mobile` build + test 3/3 PASS、`desktop` test 5/5 PASS。
  - **`P-HOME-3D` 专项功能增强（已验收并纳入阶段性提交）**：接入真实四室两厅两卫 130.1㎡ 户型（`web/public/floorplans/real-4br-spec.json`），完成 `UnifiedHouseModel` v2、后端版本历史/409 乐观锁与设备绑定同步（`V20261218_01`）、Light/Dark/Adaptive 解耦主题、High/Balanced/Tablet 三档画质、动态降载与静态阴影烘焙、轻量“户型与同步”抽屉；`mvn test` 63/63、`web build + test` 13/13、真实 Chrome CDP 多档基准与 6 视角截图已留证（开源参考仓 `D:\project-git\house-plan-designer` 零改动）；独立 Verifier 结论 **GO**，经 Human Supervisor 授权纳入阶段性统一提交（本地 commit，不 push）。

## 2. Git 与工作区基线
- **主分支**：`master`（保留不改名）；当前前置 `HEAD`：`87bfe0f`（`87bfe0f3f5c686b970b00179ae2b91c089cfe79f`，`docs(release): complete master delivery documentation`）；M7 原有提交 `80523ca`、`9c1bc7a` 与阶段 6 提交 `057dde7`、`87bfe0f` 均已落盘，严禁 `git push` / `git tag`。
- **工作区现状**：包含本轮 M7 前端展示一致性、扩展测试与最终验收报告收尾改动（待独立只读 Verifier 核验后定向提交，严禁触碰用户既有未提交项 `D docs/test.jpg`、`?? desktop/package-lock.json`、`?? docs/home3d/`、`?? docs/项目设计执行方案.txt`）。
- **既有 Worktree**：保留历史 2 个 subagent worktree，未做清理，禁止擅自删除。
- **提交门禁**：严格按 `jarvis-git-gate` 定向 `git add --` 本轮改动文件后执行本地 `git commit`；**严禁自动 `git push`/`git tag`**；保持 `.env`、`docs/home3d/*`、`docs/项目设计执行方案.txt`、`desktop/package-lock.json` 不被暂存。

## 3. 活跃阻塞与观察边界
- **本地语音 ASR 模型**：`Systran/faster-whisper-small` `model.bin` 因 HF 官方通道阻断仍标 `BLOCKED`（详见归档 `T-013-P3`，已排入 `P-M3B` 解阻）。
- **小狗伙伴素材**：仅 `T-016` 真实小狗外观还原与素材定型等待用户提供真实小狗照片；`T-015` 桌面基础框架（桌面壳、Web 承载、悬浮窗、状态订阅与基础交互）不因此阻塞。
- **历史非阻塞观察**：7 项 M1 观察留存于 [archive/TASKS_HISTORY_T001_T022.md](./archive/TASKS_HISTORY_T001_T022.md#11-已知遗留与长期观察清单完整保留-7-项)；`T-024` 遗留体验项（前端 `MEMBER` 路由按钮未置灰）与 `docs/learning/` 复盘补记已登记至 [FEATURE_TRACEABILITY.md](../product/FEATURE_TRACEABILITY.md)。
- **启动预算说明**：分层文档体系旨在降低常规启动冗余，**不宣称 25k–45k Token 启动预算已达成或有保证**，实际启动开销留待 `T-028` 新窗口实测。
