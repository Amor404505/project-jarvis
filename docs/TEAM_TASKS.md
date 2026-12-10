# Project JARVIS｜研发团队任务看板与交接台账

> 本文件遵循 [多智能体研发团队执行协议 v1.3.md](./多智能体研发团队执行协议%20v1.3.md) 第 2.4 节规范，作为多智能体跨会话协作的唯一进度与交接台账。

---

## 1. 当前基线状态

- **当前阶段**：**M1 阶段一收尾（`T-005` 代码级验收已通过，待提交审校；暂未启动 `T-006`）**
- **当前里程碑目标**：经用户批准提交 `T-005` 后，启动 `T-006`（真实环境 A1–A14 全链路实测，补验 `V5`），全部达标并经批准后打 `v0.1-mvp` tag
- **Git 状态**：当前分支 `master`（保留 `master` 名称）；已完成第一笔 MVP 基准提交（`7f08314`）与第二笔团队底座提交（`c8f9d32`）。工作区存在 `T-005` 修复代码与本台账共 5 个修改文件，待最终审校并获用户批准后提交；`T-004` 临时 Swarm 资源已清理完毕。
- **已知阻塞 / 待修项**：
  1. `T-005` 已通过 `@AutoConfigureMockMvc` 异步派发回归测试（5/5 PASS）及独立只读 Verifier 代码级验收（`V1–V4 PASS`），**真实环境 `V5`（Tomcat + MySQL + FastAPI + 前端端到端 SSE 链路）待 `T-006` 验证**。
  2. 阶段一验收清单 `A1–A14` 尚未启动（`T-006`，待 `T-005` 提交完成并按顺序启动）。
  3. **跨会话冷启动状态恢复**：同会话通过 `TEAM_TASKS.md` 恢复上下文已验证，但“完全关闭会话后另开全新冷启动会话恢复进度”仍待后续补测。

---

## 2. 活跃任务看板

| 任务 ID | 所属里程碑 | 目标 | 逻辑负责人 | 依赖 | 允许改动范围 | 状态 | Verifier 结论 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| T-001 | 团队建设 | 第一阶段只读盘点与多智能体可行性评估 | Coordinator | — | 只读（零修改） | 已完成 | — |
| T-002 | 团队建设 | 补充 `.gitignore` 排除 `*.tsbuildinfo`，完成 62 个基准文件敏感检查与第一笔基准提交（`7f08314`） | Coordinator | `T-001` | `.gitignore`、62 项基线文件 | 已完成（`7f08314`） | 已核验（62 文件 / 0 密钥 / check 通过） |
| T-003 | 团队建设 | 核实 Antigravity 2.38.0 规范，创建并审校团队底座与修正协议过时引用，完成第二笔提交（`c8f9d32`） | Coordinator | `T-002` | `GEMINI.md`、`.agents/skills/`、`docs/TEAM_TASKS.md`、`docs/多智能体研发团队执行协议 v1.3.md` | 已完成（`c8f9d32`） | 已核验（7 文件 / check 通过） |
| T-004 | 团队建设与试运行 | 多智能体团队协作机制试运行（原生 Swarm 实测：6 Worker、并行执行、`share` worktree 隔离与独立审核） | Coordinator + Swarm (6 Workers) | `T-002, T-003` | 仅限隔离 worktree `sim_device_manager/`（主仓零改动，试运行后已清理） | **已验收通过**（跨会话冷启动待补测；真实 HA 不属本次范围） | **PASS**（V1–V4 PASS / V5–V6 待确认） |
| T-005 | M1 收尾 | 排查并修复后端 SSE 异步鉴权 `AuthorizationDeniedException` | Planner + `@backend` + `@verifier`（Subagent） | `T-002, T-004` | `server/`（4 文件，未动 `pom.xml`） | **代码级验收通过**（待最终 commit） | **代码级通过**（V1–V4 PASS；真实环境 V5 待 `T-006` 验证） |
| T-006 | M1 收尾 | 执行阶段一 A1–A14 全链路实测（含真实 Tomcat/MySQL/FastAPI/前端 SSE 及 DeepSeek/Open-Meteo） | `@verifier` + Coordinator | `T-005` 提交完成 | 只读验证（发现问题先报根因与方案） | 待安排 | 待确认 |

---

## 3. 跨会话交接记录（按时间倒序）

### 2026-12-10｜T-005｜后端 SSE 异步鉴权 `AuthorizationDeniedException` 排查与修复
- **调度模式**：按 L1 小任务规模采用轻量级 Subagent（`jarvis_planner` -> `jarvis_backend_executor` -> 独立只读 `jarvis_verifier`），未启动重型 Swarm。
- **根因定位**：`SessionCreationPolicy.STATELESS` + Spring Security 6.4 默认 `requireExplicitSave(true)` 下，`JwtAuthFilter` 仅修改了 `ThreadLocal` `SecurityContextHolder` 而未写入 `RequestAttributeSecurityContextRepository`，且 `OncePerRequestFilter` 默认跳过 `DispatcherType.ASYNC`/`ERROR`；导致 `SseEmitter.complete()` 触发 `ASYNC` 派发及后续 `/error` 转发时上下文为空并被 `AuthorizationFilter` 拒绝。
- **实际改动文件（仅 `server/` 内 4 个文件，未改 `pom.xml`）**：
  - `server/src/main/java/com/jarvis/core/config/SecurityConfig.java`
  - `server/src/main/java/com/jarvis/core/security/JwtAuthFilter.java`
  - `server/src/main/java/com/jarvis/core/service/ChatService.java`
  - `server/src/test/java/com/jarvis/core/JarvisApplicationTests.java`
- **验证证据**：
  - `mvn test`（`JarvisApplicationTests`）：`Tests run: 5, Failures: 0, Errors: 0, Skipped: 0`，`BUILD SUCCESS`。
  - 独立 `Verifier` 结论：**T-005 代码级验收通过**（`V1–V4 PASS / FAIL 0`）；**真实环境 `V5`（真实 Tomcat + MySQL + FastAPI + 前端端到端 SSE）待 `T-006` 验证**。
- **当前状态**：
  - 用户已批准进入 T-005 最终审校与提交门禁检查，提交完成后按序启动 `T-006`。

### 2026-12-10｜T-004｜原生 Swarm 协作机制试运行验收与清理
- **实测模式与规模**：原生 `/swarm`（Pro 订阅），共拉起 **6 个异构 Worker**：`planner`（Gemini 4 Neon Medium）、`researcher`（Gemini 4 Hydrogen Medium）、`executor`（Gemini 4 Hydrogen Medium，独立 `share` Git worktree）、`verifier`（Gemini 4 Neon Medium）、`shard-1` / `shard-2`（`tasks` 分片，Gemini 4 Hydrogen Low）。
- **验证证据**：
  1. **并行执行**：`planner` 与 `researcher` 同轮并发完成设计与开源调研（#3、#4）；`verifier` 与 `shard-1`/`shard-2` 同轮并发完成审计与主仓核验（#9–#11）。
  2. **工作区隔离**：`executor` 在独立 Git worktree（`swarm-executor-555ee404`）实现 `sim_device_manager/{models.py,manager.py,test_device_manager.py}` 并跑通 `unittest`（`Ran 6 tests in 0.001s / OK`）；主仓库 `D:\project-jarvis` 全程保持 `## master` 零改动。
  3. **独立审核**：`verifier` 独立重跑单测与 `git status`，结论 `V1–V4 PASS / FAIL 0`，`V5`（真实 HA/设备联调）与 `V6`（跨服务联调）标为 `待确认`。
  4. **额度表现**：全程 6 Worker 运行仅消耗 Gemini 额度 `2%`（91% -> 89%）。
- **范围声明与遗留待测项**：
  - 真实 Home Assistant 联调及现有业务模块联调不属于本次 T-004 模拟验收范围。
  - 跨会话“全新冷启动会话读取 `TEAM_TASKS.md` 恢复进度”仍待后续补测。
- **清理确认**：6 个临时 Swarm Worker 已全部 `kill`，`swarm-executor-555ee404` 临时 worktree 已彻底删除，主仓库 `git status` 干净。

### 2026-12-10｜T-001 ~ T-003｜基准提交与团队底座落盘
- **已落盘提交**：
  - 第一笔基线提交（`T-002`）：`7f08314`（62 个阶段一 MVP 基准文件，`.env` 与 `*.tsbuildinfo` 排除）。
  - 第二笔团队底座提交（`T-003`）：`c8f9d32`（`GEMINI.md`、4 个 `.agents/skills/*/SKILL.md`、`docs/TEAM_TASKS.md`、`docs/多智能体研发团队执行协议 v1.3.md`）。
