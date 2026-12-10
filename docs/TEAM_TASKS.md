# Project JARVIS｜研发团队任务看板与交接台账

> 本文件遵循 [多智能体研发团队执行协议 v1.3.md](./多智能体研发团队执行协议%20v1.3.md) 第 2.4 节规范，作为多智能体跨会话协作的唯一进度与交接台账。

---

## 1. 当前基线状态

- **当前阶段**：团队建设与试运行准备（第二笔团队底座提交审校中；尚未启动新功能开发）
- **当前里程碑目标**：先完成团队底座提交与 `T-004` 协作机制试运行，再进入 **M1 阶段一收尾**（目标 tag：`v0.1-mvp`，验收达标且经用户批准后才打标）
- **Git 状态**：当前分支 `master`（保留 `master` 名称）；已完成第一笔阶段一 MVP 基准提交（Commit ID：`7f08314`，完整 SHA：`7f0831448978cad115e4ab86956bc9bab3bd37be`，共 62 个文件）。团队底座文件与协议引用修正处于未暂存状态，等待第二笔提交批准
- **已知阻塞 / 待修项**：
  1. 第二笔团队底座提交尚未批准落盘（前置门禁）。
  2. `logs/server.out.log` 记录 `2026-12-09T20:14:01` 在 SSE 接口发生 `AuthorizationDeniedException`（定位为 `SecurityConfig` / `JwtAuthFilter` 异步派发鉴权问题，待完成 `T-004` 试运行后在 M1 阶段安排修复）。
  3. 阶段一验收清单 `A1–A14` 尚未完成真实环境全链路实测与证据留存。

---

## 2. 活跃任务看板

| 任务 ID | 所属里程碑 | 目标 | 逻辑负责人 | 依赖 | 允许改动范围 | 状态 | Verifier 结论 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| T-001 | 团队建设 | 第一阶段只读盘点与多智能体可行性评估 | Coordinator | — | 只读（零修改） | 已完成 | — |
| T-002 | 团队建设 | 补充 `.gitignore` 排除 `*.tsbuildinfo`，完成 62 个基准文件敏感检查与第一笔基准提交（Commit ID：`7f08314`） | Coordinator | T-001 | `.gitignore`、62 项基线文件 | 已完成（`7f08314`） | 已核验（62 文件 / 0 密钥 / check 通过） |
| T-003 | 团队建设 | 核实 Antigravity 2.38.0 规范，创建并审校团队底座与修正协议过时引用 | Coordinator | T-002 | `GEMINI.md`、`.agents/skills/`、`docs/TEAM_TASKS.md`、`docs/多智能体研发团队执行协议 v1.3.md` | 已修正待第二笔 commit 审核 | 待核验 |
| T-004 | 团队建设与试运行 | 多智能体团队协作机制试运行（优先验证原生 Swarm，不改业务代码） | Coordinator + Verifier | T-002, T-003（第二笔团队底座提交完成后） | 独立模拟任务（不修改 JARVIS 业务代码） | 待安排 | 待确认 |
| T-005 | M1 收尾 | 排查并修复后端 SSE 异步鉴权 `AuthorizationDeniedException` | `@backend` + `@verifier` | T-002, T-004 | `server/`（待方案批准） | 待安排 | 待确认 |
| T-006 | M1 收尾 | 执行阶段一 A1–A14 全链路实测（含 DeepSeek、Open-Meteo、20 轮与 README 验证） | `@verifier` + Coordinator | T-005 | 只读验证（发现 FAIL 再开修复任务） | 待安排 | 待确认 |

---

## 3. 跨会话交接记录（按时间倒序）

### 2026-12-10｜T-001 ~ T-003｜Coordinator 接手与团队底座搭建
- **查看过的路径**：
  - `D:\project-jarvis\docs\多智能体研发团队执行协议 v1.3.md`、`docs/requirements.md`、`README.md`、`.gitignore`、`.env.example`
  - `D:\project-jarvis\server\`、`ai-service\`、`web\`、`deploy\`、`logs\`
  - Antigravity 内置定制规范 `agy-customizations/docs/{rules,skills,plugins,hooks,mcp_servers,json_configs}.md`
- **本轮改动与提交证据**：
  - 已完成第一笔基准提交（`T-002`）：Commit ID `7f08314`（完整 `7f0831448978cad115e4ab86956bc9bab3bd37be`），提交 62 个基准文件，`git diff --cached --check` 通过，`.env` 与 `web/tsconfig.tsbuildinfo` 已确认未入库。
  - 待第二笔提交（`T-003`）：
    - 修改：`docs/多智能体研发团队执行协议 v1.3.md`（修正 5 处过时文件名与 `main`->`master` 引用，保留全部有效正文）
    - 新增：`GEMINI.md`、`.agents/skills/{jarvis-plan-research,jarvis-exec-module,jarvis-independent-verify,jarvis-git-gate}/SKILL.md`、`docs/TEAM_TASKS.md`（已按审核意见修正只读 Verifier 规则及任务阶段/依赖）
- **待用户批准事项**：
  1. 审核并批准第二笔团队底座提交（`chore(team): 搭建多智能体研发团队底座与修正协议引用`）。
  2. 第二笔提交完成后，由用户确认启动 `T-004`（优先探测与验证原生 Swarm，若不可用则切换 Subagent 演练）。
