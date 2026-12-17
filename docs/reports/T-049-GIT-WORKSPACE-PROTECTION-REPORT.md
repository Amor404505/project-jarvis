# Project JARVIS｜T-049 Git 工作区保护与执行范围审计报告（T-049-GIT-WORKSPACE-PROTECTION-REPORT）

> **生成时间**：2026-12-17  
> **Git 基线**：分支 `master`，完整 `HEAD` SHA：`4469a165b4ecdc8be65c4b497e9435ede3dfa9bd`  
> **保护状态**：执行全程严禁 `git commit`、`git push`、`git tag`、`git reset --hard`、`git clean` 与破坏性 `checkout`；`.env` 严禁进入 Git 跟踪。

---

## 1. 执行前 Git 与运行态基线快照（T-049 动工前采集）

- **当前分支**：`master`
- **完整 `HEAD` Commit SHA**：`4469a165b4ecdc8be65c4b497e9435ede3dfa9bd`（`feat(jarvis): complete T-024 integration regression`）
- **既有 Worktree 保护**：保留 2 个历史 subagent worktree（`subagent-BE-Exec-jarvis-backend-executor-dd62702b`、`subagent-T-022-AI-Scheduler---Memory-Executor-jarvis-ai-executor-58ed8aaf`），未做清理。
- **执行前 `git status --short -uall` 统计**：
  - **已跟踪修改（19 项）**：`README.md`、`ai-service/app/{models/schemas.py,orchestrator.py,tools/registry.py}`、`docs/{TEAM_TASKS.md,context/CONTEXT_INDEX.md,context/CURRENT_STATE.md,open-source-project-reference-list.md}`、`server/.../{ChatService.java,ToolConfigService.java,WorkspaceService.java,AgentCoreTests.java}`、`web/{package.json,package-lock.json,src/App.tsx,src/api.ts,src/pages/ModelsPage.tsx,src/styles.css,src/types.ts}`。
  - **未跟踪文件（55 项）**：含 P0 架构/继承/契约/3D 文档、`docs/product/`（5 份）、`docs/reports/`（3 份第一轮验收审计报告）、`docs/architecture/`（2 份产品化/发布方案）、`docs/db/{V,R}20261217_01*`、P2 `server/.../smarthome/*`（20 文件 + `SmartHomeAndFloorPlanTests.java`）、`ai-service/tests/test_smart_home_tools.py`、P3 `web/src/home3d/*`（7 文件）、`web/src/pages/{Home3DPage.tsx,SmartHomePage.tsx}`、`web/src/components/{DeviceControlPanel.tsx,EnergyDonutCard.tsx}`、`web/public/floorplans/sample-test-floorplan.jpg`、`docs/testing/P0-P3-VERIFICATION-REPORT.md` 以及用户资产（`docs/test.jpg`、`docs/dfc26b2ceae0552fc1219cd8125d3d5e.mp4`、`docs/项目设计执行方案.txt`）。
- **敏感文件核查**：`git ls-files .env` 返回空，`.gitignore` 已忽略 `.env`、`.env.local`、`logs/`、`data/`、`target/`、`.venv/`。
- **既有 SQL 迁移文件**：`docs/db/V20261210_01__m25_agent_models_kb.sql`（及回滚 `R20261210_01*`）、`docs/db/V20261217_01__m07_smart_home_and_3d_floorplan.sql`（及回滚 `R20261217_01*`）。
- **执行前服务运行状态**：`MySQL84` Windows 服务处于 `Running` 状态；端口 `8001`、`8080`、`5173` 执行前未处于监听占用状态。

---

## 2. 本轮 Agent 修改文件边界矩阵

| 逻辑角色 | 唯一允许修改范围 | 严格禁止触碰区域 |
|---|---|---|
| **Backend（`T-049-1~5,7`）** | `docs/db/{V,R}20261217_02*`、`server/src/main/java/com/jarvis/core/{entity,repository,security,service,controller,websocket}/`、`server/src/main/java/com/jarvis/core/smarthome/`、`ai-service/app/{main.py,orchestrator.py,agent/scheduler.py}` | 禁止改 `web/`、禁止改 M3 语音前端或新建桌面端 |
| **Frontend（`T-049-6`）** | `web/src/types.ts`、`web/src/components/DeviceControlPanel.tsx`、`web/src/pages/SmartHomePage.tsx`、`web/src/styles.css` | **严禁触碰 `web/src/home3d/*` 与 `web/src/pages/Home3DPage.tsx`**；禁止新增 Web 语音 UI（`T-014`） |
| **QA（测试与 E2E）** | `server/src/test/java/com/jarvis/core/{SmartHomeAndFloorPlanTests,T049SmartHomeSecurityTests,VoiceGatewayTests}.java`、`ai-service/tests/test_voice_ws.py` | 不得通过删除或放宽已有断言换取通过 |
| **Documentation** | `docs/TEAM_TASKS.md`、`docs/context/CURRENT_STATE.md`、`docs/reports/{NEXT-ROADMAP-AND-TASK-PLAN,T-049-*,T-050-*,PRE-M3-*}.md` | 不覆盖用户资产、不删除 `T-050` 记录、不删除历史文档 |
| **Independent Verifier** | **纯只读零修改** | 严禁写任何文件、严禁代改代码、严禁执行 Git 写操作 |

---

## 3. 执行后保护核验（2026-12-17 Pre-M3 完成核查）

- **3D 代码零修改核实**：`git diff -- web/src/home3d web/src/pages/Home3DPage.tsx` 返回空（0 改动），严格维持 `T-050 = DEFERRED`；确认 `T-050` 仅属 3D 户型校准与文档遗留，与 M3 语音/桌面端/小狗框架无阻塞依赖，M3 具备独立放行条件。
- **敏感文件与用户资产保护**：`git ls-files .env` 返回空；`docs/dfc26b2ceae0552fc1219cd8125d3d5e.mp4`、`docs/项目设计执行方案.txt` 与既有 2 个历史 worktree 完整保留未触碰。
- **自动化测试与构建实证**：
  - `server/` `D:\dev-tools\maven\bin\mvn.cmd test -q`：**51 passed / 0 failed / 0 errors / 0 skipped**（含 `SmartHomeAndFloorPlanTests` 5 项与 `T049SmartHomeSecurityTests` 6 项）；
  - `ai-service/` `.\.venv\Scripts\python.exe -m pytest -q`：**67 passed / 0 failed**（含 `test_voice_ws_forwards_smart_home_summary_to_tools`）；
  - `web/` `npm run build`：**PASS**（`tsc -b && vite build` 退出码 `0`）；
  - **Browser E2E**（`http://127.0.0.1:5173`，`BROWSER_HOST_FACTS` 核实）：注册 `MEMBER` 账号 `e2e_t049_check`，验证 SSE 连接、客厅主灯亮度/色温滑块同步、`front_door_lock` 审批条显示 `仅管理员可批准`（disabled）与撤销清理、3D 页面正常渲染，控制台报错 **0**。
