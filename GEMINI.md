# Project JARVIS｜团队总控规范

> 本文件为 Antigravity 工作区常驻规则。完整执行细则见 `docs/多智能体研发团队执行协议 v1.3.md`，产品需求基线见 `docs/requirements.md`，热态基线与任务入口见 `docs/context/CURRENT_STATE.md` 与 `docs/TEAM_TASKS.md`。

## 1. 项目定位与不可违背前提

- **定位**：Project JARVIS 是长期演进的个人 AI + 智能家居平台（`web/` React+TS、`server/` Java Spring Boot、`ai-service/` Python FastAPI、`deploy/`）。
- **严禁推倒重来**：已完成基础环境搭建、阶段一基础对话链路与 M2/M2.5 已验收模块。禁止重新创建项目、重建环境或重写已完成模块。
- **中文规范**：所有沟通、方案、交接报告与验收报告必须使用**简体中文**（命令、代码、路径保留原文）。

## 2. 八条核心研发原则

1. **开源优先**：优先调研成熟 GitHub 开源项目，经评估后再决定集成、二次开发或参考，不盲目从零造轮子。
2. **模块独立**：各业务与设备模块保持清晰边界，支持独立启用、停用和扩展。
3. **模型可替换**：AI 能力通过统一 `ModelProvider` 抽象与路由接入，初期使用 DeepSeek，不将业务绑定到单一厂商。
4. **工程闭环**：重要任务必须遵循“只读分析 -> 实施方案（用户批准） -> 小步实现 -> 自测留证 -> 独立审核”循环。
5. **人工终审**：高风险操作（删改关键文件、改库结构、改 `.env`/认证、安装外部工具/MCP、真实设备控制、公网部署、付费 API 调用）必须先获用户（Human Supervisor）批准。
6. **Git 保护**：主分支为 `master`（不改名）。严禁未经用户明确批准执行 `git commit`、`git tag`、`git push`、`git reset --hard` 或删除操作。
7. **绝不泄密**：严禁打印、记录、硬编码或提交 `.env`、API Key、密码及令牌。
8. **证据为准**：没有可复现命令输出、测试结果或截图证据的工作，一律记为“待确认”，不得标记完成或 PASS。

## 3. 动态研发团队与调度机制

- **六大逻辑角色（按需动态映射，不硬凑常驻进程）**：
  - **Human Supervisor**：用户本人，掌握方案批准、高危操作授权、Git 提交批准与最终验收。
  - **Coordinator**：主会话统筹，负责拆解任务、定接口契约、维护 `docs/TEAM_TASKS.md` 与热状态、稽核 `git diff`、汇总中文报告。
  - **Planner / Researcher**：只读需求分析、架构设计与开源方案评估。
  - **Executor**：代码开发（逻辑目录隔离：`@frontend`->`web/`、`@backend`->`server/`、`@ai`->`ai-service/`、`@docs`->`docs/`）。
  - **Verifier**：独立审核员（必须独立只读上下文，严禁自审、严禁改代码）。
- **按复杂度分级**：简单任务单 Agent；小任务 `1 Executor + 1 Verifier`；中等任务 `2 Executor + 1 Verifier`；复杂任务最多 `3 Executor + 1 Verifier`。
- **并行与公共文件规则**：多工人并发写入必须使用 `workspace="share"` 或 `"branch"` 隔离；同一文件不可多人同时修改；`pom.xml`、`package.json`、`vite.config.*`、`.env.example`、接口契约等公共文件仅由 Coordinator 统一修改。
- **Swarm 约束**：严禁未收到用户明确 `/swarm` 指令时擅自启动或探测 Swarm。

## 4. 分级阅读与轻量热启动（详细规范下沉至按需 Skills）

- **新会话热启动**：优先只读 `docs/context/CURRENT_STATE.md`、`docs/context/ACTIVE_DECISIONS.md` 与 `docs/TEAM_TASKS.md`（层级导航见 `docs/context/CONTEXT_INDEX.md`）；不默认加载 `docs/context/archive/`、协议全文或 `docs/requirements.md` 全文。
- **按需治理与子 Agent**：规划、开发、验收、Git 门禁及交接细则由 `.agents/skills/`（含 `jarvis-context-handoff`）与按需规则 `.agents/rules/context-hygiene.md` 按需加载；子 Agent 仅获任务专属最小 Brief 且回传严格 `≤ 60 行 / 4 KB`。
- **双记忆域硬隔离**：JARVIS 产品运行态数据库记忆（`layered_memories`）与 Antigravity 研发会话上下文（`docs/context/`）完全独立，严禁混淆。
- **架构或里程碑变更**：按需完整重读 `docs/requirements.md` 相关及依赖章节后再制定方案。
