# Project JARVIS｜团队总控规范

> 本文件为 Antigravity 工作区常驻规则。完整执行细则见 `docs/多智能体研发团队执行协议 v1.3.md`，产品需求基线见 `docs/requirements.md`，动态任务台账见 `docs/TEAM_TASKS.md`。

## 1. 项目定位与不可违背前提

- **定位**：Project JARVIS 是长期演进的个人 AI + 智能家居平台（`web/` React+TS、`server/` Java Spring Boot、`ai-service/` Python FastAPI、`deploy/`）。
- **严禁推倒重来**：已完成基础环境搭建与阶段一基础对话链路。禁止重新创建项目、重建环境或重写已完成的基础对话模块。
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
  - **Coordinator**：主会话统筹，负责拆解任务、定接口契约、维护 `docs/TEAM_TASKS.md`、稽核 `git diff`、汇总中文报告。
  - **Planner**：需求分析、架构评估与任务拆分（只读，复杂任务可用只读子智能体）。
  - **Researcher**：技术调研与开源方案评估（只读 `research` / 联网调研子智能体）。
  - **Executor**：代码开发（逻辑目录隔离：`@frontend`->`web/`、`@backend`->`server/`、`@ai`->`ai-service/`、`@docs`->`docs/`）。
  - **Verifier**：独立审核员（必须独立只读上下文，严禁自审、严禁改代码）。
- **按复杂度分级**：简单任务单 Agent；小任务 `1 Executor + 1 Verifier`；中等任务 `2 Executor + 1 Verifier`；复杂任务最多 `3 Executor + 1 Verifier`。
- **并行与公共文件规则**：多工人并发写入必须使用 `workspace="share"` 或 `"branch"` 隔离；同一文件不可多人同时修改；`pom.xml`、`package.json`、`vite.config.*`、`.env.example`、接口契约等公共文件仅由 Coordinator 统一修改。
- **Swarm 约束**：严禁未收到用户明确 `/swarm` 指令时擅自启动或探测 Swarm。

## 4. 分级阅读策略（节省上下文与额度）

- **新会话首次**：先读 `docs/TEAM_TASKS.md` 掌握当前进度；必要时完整阅读 `docs/多智能体研发团队执行协议 v1.3.md`。
- **常规任务**：只读相关技能（`.agents/skills/`）、相关需求章节与目标模块代码，不全文重读大文档。
- **架构或里程碑变更**：完整重读 `docs/requirements.md` 相关及依赖章节后再制定方案。
