# Project JARVIS｜当前热态入口（CURRENT_STATE）

> L1 热启动文件。保持精简；历史细节见 [archive/TASKS_HISTORY_T001_T022.md](./archive/TASKS_HISTORY_T001_T022.md) 与 [archive/HANDOFF_ARCHIVE_T004_T022.md](./archive/HANDOFF_ARCHIVE_T004_T022.md)，产品全貌与重建路线图见 [../product/PRODUCT_ROADMAP.md](../product/PRODUCT_ROADMAP.md)。

## 1. 当前阶段与主线
- **主里程碑**：**已完成 Pre-M3、M3、M4、M5（`6956a75`, `8914cd2`, `6e5f419`）；M6（`T-038`/`T-048`/`T-055` Win 部署运维、真实备份恢复演练与更新接口）已完成实测，待独立 Verifier 验收与本地 Commit 后进入 M7**。
- **M6 核心交付与实测**：
  - **Windows 家庭服务器运维（`deploy/prod-win10/`）**：参数化 `-RuntimeRoot`（默认 `D:\jarvis-server-runtime`）、一键启停重启、状态巡检、开机自启（支持 `-DryRun`）、健康看门狗（支持 `-Once`）及日志轮转；10 脚本 AST 校验 + DryRun/巡检全部 PASS。
  - **真实备份恢复与更新接口**：`backup-jarvis.ps1` + `restore-jarvis.ps1` 结合 `SHA256SUMS.txt` 与脱敏清单完成对 `MySQL84` 临时库 `jarvis_backup_drill_tmp` 的真实 `mysqldump` 备份、删表、校验恢复全流程实测（`2:m6-drill-alpha,m6-drill-beta`）；`SystemVersionController` 提供 `/api/system/version` 与 `/api/system/update-manifest`（`M6SystemVersionTests` PASS）；`deploy/docker/` 诚实标 `CODE_COMPLETE`（宿主机无 Docker）。
  - **冻结与阻塞保护**：`T-050` 维持 `DEFERRED`（`web/src/home3d/*` 与 `Home3DPage.tsx` 零改动）；`T-016` 待照片；原生 APK/IPA 待 SDK/Xcode；Docker 实跑待 Mini PC/Docker 环境。

## 2. Git 与工作区基线
- **主分支**：`master`（保留不改名）；当前 `HEAD`：`6e5f419`（`6e5f419343fcfd26058ca32d6d8641d6612100c4`，`feat(tablet): complete home control panel`）；阶段 0–3 本地提交均已落盘且未执行 `push` / Release。
- **工作区现状**：`T-024` 提交后基线 clean；当前工作区包含本轮全项目连续性审计与 `docs/product/`、`docs/context/`、`docs/TEAM_TASKS.md` 文档更新（待审阅，未执行 `git add`/`git commit`）。
- **既有 Worktree**：保留历史 2 个 subagent worktree，未做清理，禁止擅自删除。
- **提交门禁**：已获 `JARVIS-MASTER-AUTODEV-001` 一次性阶段提交授权（阶段测试+独立 Verifier PASS 后本地 `git commit`；**严禁自动 `git push`/`git tag`**；保持 `.env`、`docs/dfc26b2ceae0552fc1219cd8125d3d5e.mp4`、`docs/项目设计执行方案.txt` 未跟踪且不改动）。

## 3. 活跃阻塞与观察边界
- **本地语音 ASR 模型**：`Systran/faster-whisper-small` `model.bin` 因 HF 官方通道阻断仍标 `BLOCKED`（详见归档 `T-013-P3`，已排入 `P-M3B` 解阻）。
- **小狗伙伴素材**：仅 `T-016` 真实小狗外观还原与素材定型等待用户提供真实小狗照片；`T-015` 桌面基础框架（桌面壳、Web 承载、悬浮窗、状态订阅与基础交互）不因此阻塞。
- **历史非阻塞观察**：7 项 M1 观察留存于 [archive/TASKS_HISTORY_T001_T022.md](./archive/TASKS_HISTORY_T001_T022.md#11-已知遗留与长期观察清单完整保留-7-项)；`T-024` 遗留体验项（前端 `MEMBER` 路由按钮未置灰）与 `docs/learning/` 复盘补记已登记至 [FEATURE_TRACEABILITY.md](../product/FEATURE_TRACEABILITY.md)。
- **启动预算说明**：分层文档体系旨在降低常规启动冗余，**不宣称 25k–45k Token 启动预算已达成或有保证**，实际启动开销留待 `T-028` 新窗口实测。
