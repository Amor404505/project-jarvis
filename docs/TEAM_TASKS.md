# Project JARVIS｜研发团队任务看板与交接台账

> 本文件遵循 [多智能体研发团队执行协议 v1.3.md](./多智能体研发团队执行协议%20v1.3.md) 第 2.4 节规范，作为多智能体跨会话协作的唯一进度与交接台账。

---

## 1. 当前基线状态

- **当前阶段**：**M1 阶段一已正式验收通过（T-007 与 A1–A13 均已验收通过，完成代码提交 `5f1b2eb`，正在完成文档台账提交并建立本地 `v0.1-mvp` 基线标签；阶段二尚未启动）**
- **研发策略更新（2026-12-10）**：项目研发进度优先于个人实时练习；AI 研发团队负责需求分析、调研、架构、编码、测试、修复与独立审核；用户负责需求确认、重要方案审批、权限控制、Git 审批与最终验收；不再要求用户亲自编写代码或插入练习，所有技术过程持续记录于 `docs/learning/` 供后续系统学习。
- **当前里程碑目标**：M1（`v0.1-mvp`）已获 Human Supervisor 正式验收通过；下一阶段（M2 语音/阶段二功能）待 Human Supervisor 明确审批后启动，**严禁擅自开启**。
- **Git 状态**：当前分支 `master`（保留 `master` 名称）；历史提交含 `7f08314`（MVP 基线）、`c8f9d32`（团队底座）、`ef6915d`（`T-005` SSE 修复）、`5f1b2eb`（`T-007` 代码与项目文档提交），紧随本台账与 `docs/learning/` 提交后创建本地标签 `v0.1-mvp`（**均仅本地操作，未执行 push / Release**）。
- **已知遗留问题清单（Human Supervisor 已确认接受、不阻碍 `v0.1-mvp` 基线）**：
  1. **断连重试产生相邻重复用户消息（非阻塞，后续评估幂等性优化）**：因 `ChatService.prepareChatTurn()` 在流式调用前已落库用户消息，断连后点击前端“重试”成功时，数据库拉库会使界面展示相邻的两条相同用户提问（第一次失败保存的提问 + 重试再次发送的提问）。
  2. **`A13` 主机验证边界**：`start-dev.ps1` 去硬编码与 `README.md` 已在当前已装基础运行时的 Windows 主机验证通过，未在空白零配置物理裸机从零重跑。
  3. **跨会话冷启动状态恢复**：同会话通过 `TEAM_TASKS.md` 恢复已验证，全新冷启动会话恢复仍待后续补测。
  4. **注册空用户名双注解拼接（轻微文案）**：空字符串 `username=""` 同时触发 `@NotBlank` 与 `@Size` 时返回拼接提示 `"用户名不能为空；..."`，语义清晰，非阻塞。

---

## 2. 活跃任务看板

| 任务 ID | 所属里程碑 | 目标 | 逻辑负责人 | 依赖 | 允许改动范围 | 状态 | Verifier 结论 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| T-001 | 团队建设 | 第一阶段只读盘点与多智能体可行性评估 | Coordinator | — | 只读（零修改） | 已完成 | — |
| T-002 | 团队建设 | 补充 `.gitignore` 排除 `*.tsbuildinfo`，完成 62 个基准文件敏感检查与第一笔基准提交（`7f08314`） | Coordinator | `T-001` | `.gitignore`、62 项基线文件 | 已完成（`7f08314`） | 已核验（62 文件 / 0 密钥 / check 通过） |
| T-003 | 团队建设 | 核实 Antigravity 2.38.0 规范，创建并审校团队底座与修正协议过时引用，完成第二笔提交（`c8f9d32`） | Coordinator | `T-002` | `GEMINI.md`、`.agents/skills/`、`docs/TEAM_TASKS.md`、`docs/多智能体研发团队执行协议 v1.3.md` | 已完成（`c8f9d32`） | 已核验（7 文件 / check 通过） |
| T-004 | 团队建设与试运行 | 多智能体团队协作机制试运行（原生 Swarm 6 Worker、并行、`share` worktree 隔离与独立审核） | Coordinator + Swarm | `T-002, T-003` | 仅限隔离 worktree（已清理，主仓零改动） | **已验收通过**（跨会话冷启动待补测；真实 HA 不属本次范围） | **PASS**（V1–V4 PASS / V5–V6 待确认） |
| T-005 | M1 收尾 | 排查并修复后端 SSE 异步鉴权 `AuthorizationDeniedException`（提交 `ef6915d`） | Planner + `@backend` + `@verifier` | `T-002, T-004` | `server/`（4 文件，未动 `pom.xml`） | **已完成并真机闭环**（`ef6915d`） | **PASS**（代码级 V1–V4 + 真机 V5 均 PASS） |
| T-006 | M1 收尾 | 阶段一 A1–A14 真实环境全链路实测 + 双轨技术学习文档沉淀 | Coordinator + `browser` + `@verifier` | `T-005` | 只读验证 + `docs/learning/` + `docs/TEAM_TASKS.md` | **已实测完成（待修缺陷后复审）** | **NO-GO**（`7 PASS / 4 FAIL / 4 待确认`） |
| T-007 | M1 收尾 | M1 缺陷修复与补证复审（消除 `T-006` 4 项 `FAIL` 并补齐 `A3/A5/A10/A13` 证据） | Planner + `@backend` + `@frontend` + Coordinator + `@verifier` | `T-006` | `server/`（6 文件）、`web/`（3 文件）、`README.md`、`deploy/start-dev.ps1`、`docs/learning/`、`docs/TEAM_TASKS.md` | **已正式验收通过**（代码提交 `5f1b2eb`，建立 `v0.1-mvp` 基线） | **GO**（`A1–A13` 全 `PASS`） |

---

## 3. 个人技术学习记录与进度跟踪

### 3.1 学习文档归档清单（`docs/learning/`）
- **产品研发与技术解析（对应 `T-006` A1–A14）**：
  1. [JARVIS阶段一技术解析-认证与权限控制(A1-A3,A11).md](./learning/JARVIS阶段一技术解析-认证与权限控制(A1-A3,A11).md)
  2. [JARVIS阶段一技术解析-对话SSE流式与模型路由(A4-A7,A12).md](./learning/JARVIS阶段一技术解析-对话SSE流式与模型路由(A4-A7,A12).md)
  3. [JARVIS阶段一技术解析-工具调用与安全拦截(A8-A10,A13-A14).md](./learning/JARVIS阶段一技术解析-工具调用与安全拦截(A8-A10,A13-A14).md)（含阶段一学习总结）
  4. [T-007-M1缺陷修复与全链路补证复盘.md](./learning/T-007-M1缺陷修复与全链路补证复盘.md)（`T-007` 缺陷根因、修复方案与测试复盘）
- **多智能体研发团队搭建全过程教材（对应长期学习任务）**：
  5. [多智能体研发团队从零搭建教程.md](./learning/多智能体研发团队从零搭建教程.md)
  6. [多智能体团队架构与角色设计.md](./learning/多智能体团队架构与角色设计.md)
  7. [Antigravity Subagent与Swarm实战指南.md](./learning/Antigravity%20Subagent与Swarm实战指南.md)
  8. [多智能体研发团队执行协议设计与实践.md](./learning/多智能体研发团队执行协议设计与实践.md)
  9. [多智能体团队实战案例复盘.md](./learning/多智能体团队实战案例复盘.md)
  10. [JARVIS产品研发与技术学习路线.md](./learning/JARVIS产品研发与技术学习路线.md)

### 3.2 技术掌握矩阵
- **已有实践基础**：多智能体只读分析/方案/审批/独立验收闭环、Git 逐文件安全门禁、`/swarm` + `worktree` 隔离、`Subagent` 调度、Spring Security 6 异步上下文传播机理、真实三端启停与日志/MySQL 排障。
- **需进一步深化实践**：Spring Boot `@RestControllerAdvice` 统一中文异常处理、Java `HttpClient` 断连兜底与空值防御、React `fetch` SSE 错误态 UI 保留、FastAPI 新增自定义工具与 `ModelProvider` 扩展、跨会话全新冷启动恢复。

### 3.3 待学习与记录队列（暂不打断研发进度，待项目主体完成后系统学习）
1. **认证与全局异常处理（对应 A1/A2/A10）**：Spring Boot `@RestControllerAdvice` 全局中文错误体、Bean Validation 中文提示与前端透传机制。
2. **容错与非空防御（对应 A6b）**：Java `HttpClient` 断连异常处理、`Map.of` 禁空陷阱与前端 SSE `finally` 状态保留设计。
3. **Agent 工具扩展（对应 A8/A9）**：FastAPI `TOOL_SCHEMAS` 注册与测试驱动扩展。
4. **跨会话冷启动恢复（对应团队复用）**：在全冷启动新会话中通过 `docs/TEAM_TASKS.md` 接续任务。

---

## 4. 跨会话交接记录（按时间倒序）

### 2026-12-10｜T-007｜M1 缺陷修复与独立补证复审（`Verifier GO`）
- **并行执行与测试**：`@backend`（`share` worktree，已合并清理）、`@frontend`（`web/src/`）与 Coordinator（`deploy/start-dev.ps1`、`README.md`）按审批边界完成改造；集成后主仓执行 `mvn test`（**9/9 PASS**）、`npm run build`（**0 error**）、`pytest`（**4/4 PASS**）。
- **真机与浏览器补证**：
  - 全接口与异常契约脚本实测（409 重名、401 错密、403 未授权、400 校验/坏 JSON、`/api/chat/stream` 返回 `application/json` 非 406、DeepSeek 天气与敏感门禁）；
  - `A6b` 停掉 8001 后实测 `/api/health` 返回 HTTP 200 `unreachable`（0 NPE）、同步 `/api/chat` 返回 503 中文、SSE 错误气泡稳定保留 + 点击“重试”恢复回复；
  - `A10` 临时 90s 受控超时验证同步 `503`（90.05s）与流式 `event:error`（90.06s）均返回中文超时提示并自动清理临时进程；
  - 独立 `browser` 子智能体补齐 `A1–A9` 全部 9 张截图并由独立只读 `jarvis_verifier` 逐张查验，给出 **`GO`** 结论（`A1–A13` 全 `PASS`，`0 FAIL`）。
- **学习记录归档**：新增 [T-007-M1缺陷修复与全链路补证复盘.md](./learning/T-007-M1缺陷修复与全链路补证复盘.md)。
- **正式验收与基线落地**：Human Supervisor 已正式验收通过 T-007 与阶段一 M1（`A1–A13`），批准两笔显式提交（第一笔代码与项目文档 `5f1b2eb`；第二笔台账与 `docs/learning/` 沉淀）并在 `master` 创建本地标签 `v0.1-mvp`（未推送远程）；后续阶段二开发待用户另行审批启动。

### 2026-12-10｜T-006｜M1 阶段一 A1–A14 全链路实测与学习资料沉淀
- **实测环境与工具**：本地常驻 `MySQL84`（8.4.13）+ `server`（Tomcat 8080，commit `ef6915d`）+ `ai-service`（FastAPI 8001，`deepseek-chat`）+ `web`（Vite 5173），结合 `browser` 子智能体与 Python `httpx` 全链路脚本完成实测，并由独立只读 `jarvis_verifier` 审核原始日志与截图。
- **核心结论**：
  - `T-005 V5` 真实容器闭环：**PASS**（20+ 轮真实 SSE 对话与断连后 `logs/server.out.log` 中 `AuthorizationDeniedException` 归 `0`）。
  - `A1–A14` 独立验收：**7 PASS**（`A4, A6a, A7, A8, A9, A11, A12`）、**4 FAIL**（`A1, A2, A6b, A10`）、**4 待确认**（`A3, A5, A13, A14`）→ **拦截打 `v0.1-mvp` tag**。
- **本轮工作区新增/改动文件**：
  - 新增：`docs/learning/` 下 9 份中文技术学习文档与团队从零搭建教程。
  - 更新：`docs/TEAM_TASKS.md`（同步 `T-005 V5`、`T-006` 验收与学习归档）。
- **待用户批准事项**：
  1. 审阅本轮 **项目验收报告** 与 **个人技术学习报告**；
  2. 批复是否批准开启下一轮 M1 缺陷小步修复与复审补证（及是否认领 1 项独立实践）；
  3. 确认是否先把 `docs/learning/` 与 `docs/TEAM_TASKS.md` 独立提交，或随 M1 修复验收后一并走 Git 门禁。

### 2026-12-10｜T-005｜后端 SSE 异步鉴权修复提交（`ef6915d`）
- 提交 `ef6915d58e5af3830eed1daf663caa02ff46eddf`，涵盖 `SecurityConfig.java`、`JwtAuthFilter.java`、`ChatService.java`、`JarvisApplicationTests.java`、`docs/TEAM_TASKS.md`（`mvn test` 5/5 通过）。

### 2026-12-10｜T-004｜原生 Swarm 协作机制试运行验收与清理
- 6 Worker（`planner`、`researcher`、`executor`、`verifier`、`shard-1`、`shard-2`）全部实测通过并已 `kill` 清理，`swarm-executor-555ee404` worktree 已删除，主仓干净。
