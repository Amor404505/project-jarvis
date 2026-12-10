# Antigravity Subagent 与 Swarm 实战指南

> 本文基于 **Antigravity 2.38.0**（Google AI Pro 订阅）在 Project JARVIS 中的真实调用经验编写，明确区分**平台原生能力**、**项目配置做法**与**版本局限**。

---

## 1. 先分清两个核心概念：Subagent vs Swarm

很多刚接触多智能体的人会把“配置文件”、“Subagent”和“Swarm”混为一谈：
- **配置文件（`GEMINI.md` / `SKILL.md`）**：只是写在硬盘上的规矩和操作手册，不会自己变成多个人。
- **Subagent（子智能体）**：由主 Agent（Coordinator）通过 `define_subagent` / `invoke_subagent` 拉起的**独立上下文后台工人**。工人之间互不说话，全部只向主 Agent 汇报（星型结构）。
- **Swarm（蜂群协作）**：用户显式发送 `/swarm` 激活的**消息板协作团队**。所有 Worker 共享同一个消息板（Board），可以用 `@名称` 互相交接、用 `tasks` 一键分片，并配有侧边栏 Swarm UI 看板。

---

## 2. Subagent 实战用法（本项目 `T-005` / `T-006` 实测）

### 2.1 四大内置 Subagent 类型
- `self`：继承当前主 Agent 的全套工具和权限。
- `research`：只读沙盒、无外网，适合大范围本地代码检索而不污染主会话上下文。
- `browser`：内置无头/可视浏览器（本团队规定默认用 `flash` 模型），能真正点击网页、输入表单、观察 SSE 渲染并截图（`T-006` 中完成 `http://127.0.0.1:5173` 全流程测试）。
- `image-generator`：生成或编辑图片素材（未来 M3 桌面小狗占位图可用）。

### 2.2 用 `define_subagent` 自定义专职角色
在当前会话内，Coordinator 可以按角色精确裁剪工具开关：
- **只读 Planner / Verifier**：设置 `EnableWriteTools: false`、`EnableMCPTools: false`、`EnableSubagentTools: false`。
  - **关键踩坑经验**：在 Antigravity 2.38.0 中，`EnableWriteTools` 把“创建/编辑文件”和“执行命令（`run_command`）”**绑定在了一起**！一旦设 `EnableWriteTools: false`，Verifier 就既不能改文件，也**不能亲自跑 `mvn test` 或 `git diff`**。
  - **项目解法**（见 [jarvis-independent-verify/SKILL.md](file:///D:/project-jarvis/.agents/skills/jarvis-independent-verify/SKILL.md)）：由 Coordinator 亲跑 `git diff` / `mvn test` / 调度 `browser` 截图，将原始日志路径交给只读 Verifier 核对源码与原始证据，完美兼顾“不准改代码”和“证据真实可复现”。
- **单模块 Executor**：设置 `EnableWriteTools: true`，在提示词和 Skill 中锁定只允许改 `server/` 等指定目录。
- **注意事项**：`define_subagent` 定义的类型**仅在当前会话生命周期内有效**；新会话开启后需要由 Coordinator 重新定义（配合 `.agents/skills/` 持久化操作规程）。

### 2.3 交互与生命周期控制
- 派发后用 `send_message(Recipient=conversationId, Message=...)` 续接同一个子智能体（例如 `browser` 报本地端口未启动暂停后，启动端口再用 `send_message` 唤醒同一标签页继续测试，不要另开新 `browser`）。
- 若需代码级编排大量并行扇出，还可使用 `run_workflow`（Python `parallel`/`pipeline` 原语），但注意在 `Request Review` 策略下，`run_workflow` 内未预授权的写命令会被拒绝，因此更适合只读扇出或已授权脚本。

---

## 3. 原生 Swarm 实战用法（本项目 `T-004` 实测）

### 3.1 启动前置铁律
- **严禁主 Agent 擅自触发**：必须在用户消息中显式包含 **`/swarm`**，Coordinator 才能调用 `swarm` 工具（包括 `status` 和 `models` 探测）。

### 3.2 核心原语与本项目实测过程
1. **命名与面板更新**：调用 `swarm(action="title", title="...")`，并按内置 `swarm_pane` 技能维护 `.system_generated/swarm/plan.json` 供 Swarm UI 展示进度。
2. **查看可用模型与实时余量**：`swarm(action="models", all=true)`（在 `T-004` 中返回 20 个模型配置及实时配额百分比，6 Worker 全程实测仅耗 2% Gemini 额度）。
3. **派发 Worker 与异构混编**：
   ```text
   swarm(action="add", name="planner", model="gemini-4-neon-medium", workspace="inherit", brief="...")
   swarm(action="add", name="executor", model="gemini-4-hydrogen-medium", workspace="share", brief="...")
   ```
   - `workspace="inherit"`：共享当前目录，适合只读角色（`planner`、`researcher`、`verifier`）。
   - `workspace="share"`：Antigravity 自动创建独立 Git worktree（本项目实测路径为 `.../.gemini/antigravity/worktrees/.../swarm-executor-555ee404`），适合实际写代码，主仓零污染。
4. **任务分片（`tasks` 参数）**：
   - 在 `T-004` 中通过 `tasks: ["检查业务目录...", "检查.env..."]` 自动展开为 `shard-1` 与 `shard-2` 并行完成只读核验。
5. **零功耗等待与板面交接**：
   - Worker 完成后使用 `post_message` 写 `@coordinator ...` 并进入 `waiting` 休眠状态（**休眠期不耗 token**）；
   - Coordinator 调用 `swarm_wait(since=...)` 挂起，直到收到 `@coordinator` 唤醒，再通过 `read_board` 读取上游消息号（如 `read_board(seqs=[3,4])`）。
6. **清理回收（`kill`）**：
   - 任务结束不再需要时，执行 `swarm(action="kill", name="...")` 永久结束 Worker；**注意 `kill` 会自动删除 `share` worktree 磁盘目录**，因此需要保留的代码务必先合并或审核留证后再 `kill`。

---

## 4. 选型决策表：什么时候用 Subagent，什么时候用 `/swarm`？

| 场景特征 | 推荐方案 | 理由（结合本项目实战） |
| --- | --- | --- |
| 单个文件微调 / 问答 | Coordinator 单 Agent | 不开额外上下文，最省额度 |
| 单模块修复 / 单步开发（如 `T-005` 后端 SSE 修复） | **Subagent（1 Planner + 1 Executor + 1 Verifier）** | 无需 `/swarm` 仪式，且能用 `EnableWriteTools=false` 硬锁定 Verifier 只读 |
| 需要操作本地网页 & 截图验证（如 `T-006` Web UI） | **Subagent (`browser` + `flash`)** | 原生内置浏览器驱动与 host 截图核验 |
| 跨 2–3 个模块并行开发、且需要互相参考上游输出（如 M4 同时改 `web/` + `server/` + `ai-service/`） | **原生 `/swarm`（`workspace="share"`）** | 自带 Git worktree 隔离、共享消息板交接、`tasks` 分片与 UI 看板 |

---

## 5. 常见错误与排查

1. **错误 1：未发 `/swarm` 就调用 `swarm` 工具** → 被系统规则禁止，必须由用户显式发起 `/swarm`。
2. **错误 2：多个写入者同用 `workspace="inherit"`** → 会发生文件覆盖冲突；多写手必须用 `share` 或 `branch`。
3. **错误 3：杀掉 `executor` 后才发现成果没合并或没留证** → `swarm kill` 会直接删除临时 worktree，务必先由 Verifier 审查通过并决定是否合入主干后再 `kill`。
4. **错误 4：在只读 Subagent 里要求它自己跑 `mvn test`** → 因 `EnableWriteTools=false` 无 `run_command` 权限而卡死，应由 Coordinator 采集原始输出后交其审计。
