# Project JARVIS｜当前热态入口（CURRENT_STATE）

> L1 热启动文件。保持精简；历史细节见 [archive/TASKS_HISTORY_T001_T022.md](./archive/TASKS_HISTORY_T001_T022.md) 与 [archive/HANDOFF_ARCHIVE_T004_T022.md](./archive/HANDOFF_ARCHIVE_T004_T022.md)，产品全貌与重建路线图见 [../product/PRODUCT_ROADMAP.md](../product/PRODUCT_ROADMAP.md)。

## 1. 当前阶段与主线
- **主里程碑**：**已完成 Pre-M3（`9fe7896`, `b1cb294`）与 M3（`34132ac`, `107bae1`, `01d6cb7`）；M4（AI 核心与家庭智能深化）开发、全套测试与 `#/family` Browser E2E 已通过，待独立 Verifier 验收与本地提交后进入 M5**。
- **M4 核心交付与实测**：
  - **AI Core 与多模型（`T-034`, `T-052`, `T-027`）**：Claude/Gemini/Grok Provider、XLSX/PPTX 解析、`LexicalCrossRerankProvider`、`/v1/rag/evaluate`、DAG `provider/model` 透传修复、领域专职角色与 `CHILD` 权限沙盒、`ModelBudgetService` 阈值熔断（`pytest` 71/71 PASS）。
  - **家庭/教育/KB/家居/隐私视觉（`T-035`, `T-036`, `T-043`, `T-046`, `T-053`）**：`V20261217_03` 迁移、儿童教育与错题本、家庭日程与 `@Scheduled` 提醒、`#/family` 面板、KB 分类与 `/preview`、HA WebSocket 骨架、`InfraredDeviceAdapter`、模拟能源历史、摄像头宠物视觉显式授权（默认关闭）；`mvn test` PASS、`web build & test` 4/4 PASS、`#/family` E2E PASS（0 console error）。
  - **冻结与阻塞保护**：`T-050` 维持 `DEFERRED`（`web/src/home3d/*` 与 `Home3DPage.tsx` 零改动）；`T-016` 真实小狗外观待用户照片；真实 HA/摄像头硬件待接入。

## 2. Git 与工作区基线
- **主分支**：`master`（保留不改名）；当前 `HEAD`：`01d6cb7`（`01d6cb7de13da072bfa72a2340cbf9e561e52b30`，`feat(pet): complete desktop pet framework`）；阶段 0/1 共 5 个本地提交均已落盘且未执行 `push` / Release。
- **工作区现状**：`T-024` 提交后基线 clean；当前工作区包含本轮全项目连续性审计与 `docs/product/`、`docs/context/`、`docs/TEAM_TASKS.md` 文档更新（待审阅，未执行 `git add`/`git commit`）。
- **既有 Worktree**：保留历史 2 个 subagent worktree，未做清理，禁止擅自删除。
- **提交门禁**：已获 `JARVIS-MASTER-AUTODEV-001` 一次性阶段提交授权（阶段测试+独立 Verifier PASS 后本地 `git commit`；**严禁自动 `git push`/`git tag`**；保持 `.env`、`docs/dfc26b2ceae0552fc1219cd8125d3d5e.mp4`、`docs/项目设计执行方案.txt` 未跟踪且不改动）。

## 3. 活跃阻塞与观察边界
- **本地语音 ASR 模型**：`Systran/faster-whisper-small` `model.bin` 因 HF 官方通道阻断仍标 `BLOCKED`（详见归档 `T-013-P3`，已排入 `P-M3B` 解阻）。
- **小狗伙伴素材**：仅 `T-016` 真实小狗外观还原与素材定型等待用户提供真实小狗照片；`T-015` 桌面基础框架（桌面壳、Web 承载、悬浮窗、状态订阅与基础交互）不因此阻塞。
- **历史非阻塞观察**：7 项 M1 观察留存于 [archive/TASKS_HISTORY_T001_T022.md](./archive/TASKS_HISTORY_T001_T022.md#11-已知遗留与长期观察清单完整保留-7-项)；`T-024` 遗留体验项（前端 `MEMBER` 路由按钮未置灰）与 `docs/learning/` 复盘补记已登记至 [FEATURE_TRACEABILITY.md](../product/FEATURE_TRACEABILITY.md)。
- **启动预算说明**：分层文档体系旨在降低常规启动冗余，**不宣称 25k–45k Token 启动预算已达成或有保证**，实际启动开销留待 `T-028` 新窗口实测。
