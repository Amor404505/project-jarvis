# JARVIS 阶段一技术解析｜工具调用、安全拦截、交付规范与学习总结（A8–A10, A13–A14）

> 本文档对应 Project JARVIS 阶段一验收项 **A8（工具调用可见）、A9（工具持久化）、A10（异常处理）、A13（README）、A14（Git 基线）**，并在文末提供 **阶段一学习总结**。

---

## 模块总览

| 编号 | 对应功能 | 关键技术 | 独立 Verifier 结论与发现 |
| --- | --- | --- | --- |
| **A8** | 工具调用与状态可视化 | OpenAI Function Calling + 多轮编排循环 + `.tool-pill` | **PASS**：问天气自动调 `get_weather`（Open-Meteo），前端清晰展示工具名与结果 |
| **A9** | 工具持久化（重启首轮可用） | 静态代码 Schema 注册（`TOOL_SCHEMAS`） | **PASS**：三端完全重启后，新对话首轮问天气无需提醒直接触发 `get_weather` |
| **A10** | 异常与非法输入处理 | `@Valid` + SSRF/AST 防护 + 全局异常体 | **FAIL**：空输入/坏 JSON/断连返回英文默认错误且缺少超时与前端重试实测 |
| **A13** | 按 README 从零启动 | `start-dev.ps1` / `stop-dev.ps1` | **待确认**：既有环境可启停；缺从零洁净环境实测，且 `start-dev.ps1` 硬编码 `D:\dev-tools\maven\bin\mvn.cmd` |
| **A14** | Git 基线与里程碑标 | `master` 分支 + 基线提交 | **待确认**：已有 3 笔干净提交（`7f08314`、`c8f9d32`、`ef6915d`）；因存在 4 项 FAIL 当前拦截打 `v0.1-mvp` tag |

---

## A8 & A9：AI Agent 工具调用（Function Calling）与安全审批拦截

1. **功能说明**：AI 不再只会“瞎编聊天”，而是能主动决定什么时候查当前时间、查真实天气、联网搜索、算数学公式、读写待办/记忆；遇到高风险动作（如“帮我开门”）则强制暂停，生成待确认卡片交由用户批准或拒绝。
2. **业务流程**：
   - 用户提问 `"西安今天天气怎么样？"`；
   - `orchestrator.py` 把问题连同 9 个工具的 JSON Schema（`TOOL_SCHEMAS`）发给 DeepSeek；
   - DeepSeek 不直接编造气温，而是返回一条结构化的 `tool_calls` 请求：`name="get_weather", arguments={"city":"西安","days":1}`；
   - Python 本地执行 `execute_tool("get_weather", ...)`，先调 Open-Meteo Geocoding API 查西安经纬度，再调 Forecast API 获取实况与预报；
   - 工具结果作为 `role: "tool"` 消息喂回给 DeepSeek，模型结合真实数据组织自然语言回复，同时 SSE 把 `ToolCallRecord` 实时推送到前端渲染为胶囊标签。
   - **敏感操作拦截流**：当用户说 `"帮我开门"`，DeepSeek 调用 `request_sensitive_action`，`registry.py` 不做任何物理动作，而是返回 `PendingConfirmation`；Java `ChatService.finalizeChatTurn` 把它落库到 `pending_actions` 表并写一条 `SENSITIVE` 审计日志，前端底部弹出“确认批准 / 拒绝”横幅等待人拍板。
3. **技术架构**：`DeepSeek (决策大脑)` ↔ `orchestrator.py (最多 3 轮 Tool-Loop 状态机)` → `registry.py (本地工具沙盒)` ↔ `ChatService (副作用落库 CREATE_TODO / SAVE_MEMORY / PendingAction)` ↔ `WorkspaceController (人工审批闭环)`。
4. **关键技术与安全设计亮点**：
   - **为什么工具持久化在代码而不是聊天记录里？（A9 真相）**：协议 1.2 曾疑虑 `get_weather` 是否“只存在于之前那轮对话中”，本次通过代码核查与重启实测确认：`TOOL_SCHEMAS`（[registry.py](file:///D:/project-jarvis/ai-service/app/tools/registry.py#L53-L192)）把 9 个工具静态注册在了服务启动代码里，System Prompt 也明确提示了工具清单，因此任何时候重启前后端、开全新对话第一轮都能直接唤醒。
   - **安全求值替代 `eval()`**：`calculate` 工具没有使用危险的 Python `eval()`（防止远程代码执行 RCE），而是用 `ast.parse(..., mode="eval")` 手写白名单 AST 节点求值器（[registry.py](file:///D:/project-jarvis/ai-service/app/tools/registry.py#L217-L245)）。
   - **人机协同审批（Human-in-the-Loop）**：AI 永远没有直接修改权限或执行高危动作的权力，它只能发出“申请单（`PendingAction`）”，真正审批与后续物理执行权掌握在 Java 主后端和用户手里。
5. **代码定位**：
   - System Prompt 与最多 3 轮工具循环：[orchestrator.py](file:///D:/project-jarvis/ai-service/app/orchestrator.py#L16-L141)
   - 工具 Schema 与执行器：[registry.py](file:///D:/project-jarvis/ai-service/app/tools/registry.py#L53-L605)
   - Java 副作用落库与待确认入库：[ChatService.java](file:///D:/project-jarvis/server/src/main/java/com/jarvis/core/service/ChatService.java#L228-L298)
   - 审批接口与状态更新：[WorkspaceController.java](file:///D:/project-jarvis/server/src/main/java/com/jarvis/core/controller/WorkspaceController.java#L81-L94)、[WorkspaceService.java](file:///D:/project-jarvis/server/src/main/java/com/jarvis/core/service/WorkspaceService.java#L93-L128)
6. **执行链路**：`User` → `ChatService` → `orchestrator.stream_chat` → `DeepSeek (第 1 次)` → 返回 `tool_calls` → `execute_tool` → 推送 SSE `event:tool` → `DeepSeek (第 2 次携带 tool 结果)` → 流式输出中文结论 → `ChatService.finalizeChatTurn` 保存工具记录与 `PendingAction` → 用户点击“拒绝/批准” → `POST /api/actions/{id}/resolve` → 更新数据库并追加系统提示消息与审计日志。
7. **测试原理**：`T-006` 在浏览器端验证了 `.tool-pill`、敏感横幅和拒绝后审计计数变化；又在完全重启三端服务后用全新会话首轮问西安天气，确认 `get_weather` 在没有历史提示词的冷启动会话中 100% 触发成功。
8. **我的学习重点**：
   - 彻底理解 **AI Agent 的核心本质 = 大模型（规划/选工具） + 循环编排（Tool Loop） + 工具沙盒（Tools） + 状态记忆（Memory/DB） + 安全护栏（Approval Gate）**；
   - 理解为什么 `orchestrator.py` 的循环上限设为 `for _ in range(3):`（防止模型陷入死循环无限调用工具烧光额度）。
9. **独立实践任务**：
   - **任务**：仿照 `get_current_time` 或 `calculate`，在 [registry.py](file:///D:/project-jarvis/ai-service/app/tools/registry.py) 中构思或试着在测试中新增一个本地工具 `estimate_electricity_cost(kwh, rate=0.55)`（用于未来 M5 家庭电费估算，纯数学计算无外部副作用），并在 `test_ai_service.py` 写一条单元测试调用 `execute_tool`。
   - **验收标准**：能用简洁清晰的 `description` 让大模型理解何时调用该工具，单元测试断言 `rec.status == "EXECUTED"` 且计算精度正确。
10. **常见问题**：模型偶尔不调用工具直接凭空回答怎么办？检查 `TOOL_SCHEMAS` 中参数与 `description` 是否足够清晰，以及 `build_system_prompt` 是否明确指示优先查工具。

---

## A10, A13 & A14：异常处理规范、README 复现性与 Git 基线

1. **A10（异常处理）实测分析**：前端与服务端在空输入、非法 JSON、SSRF 等异常下均未崩溃，但后端缺少统一 `@RestControllerAdvice`，导致同步异常返回了英文 `/error` JSON；建议在下一小步修复中补齐统一中文错误响应体。
2. **A13（README 启动验证）实测分析**：[README.md](file:///D:/project-jarvis/README.md) 与 [start-dev.ps1](file:///D:/project-jarvis/deploy/start-dev.ps1) / [stop-dev.ps1](file:///D:/project-jarvis/deploy/stop-dev.ps1) 实测可正确一键拉起和关闭三端；小改进点是 README 第 2 条可补充“若首次运行需先在 MySQL 创建空库 `CREATE DATABASE IF NOT EXISTS jarvis;`”。
3. **A14（Git 基线）现状**：已完成 `7f08314`（MVP 基线）、`c8f9d32`（团队底座）、`ef6915d`（T-005 SSE 异步鉴权修复）三笔提交，`master` 主干干净、`.env` 零入库；`v0.1-mvp` tag 严格等待缺陷收尾与最终验收批准后再打。

---

## 阶段一学习总结（对照要求第 4 节 5 项输出）

1. **本阶段涉及的核心技术**：
   - Java 21 / Spring Boot 3.4 / Spring Security 6.4 无状态过滤链（`RequestAttributeSecurityContextRepository`、`DispatcherType.ASYNC`/`ERROR`）、`SseEmitter` 异步流式推送、JPA/MySQL 8.4；
   - Python FastAPI、SSE 生成器、`ModelProvider` 多模型适配器、OpenAI 兼容 Function Calling 与 3 轮 Tool-Loop 编排；
   - React + TypeScript、`fetch` + `ReadableStream` SSE 手写解析器；
   - 多智能体研发治理：`GEMINI.md`、`.agents/skills/`、`Subagent` 权限隔离、原生 `/swarm` 与 Git worktree。
2. **现阶段你应该重点掌握的知识与技能**：
   - 看懂 JARVIS 三端（Web ↔ Java ↔ Python ↔ DeepSeek/MySQL）的完整请求链路与职责边界；
   - 理解 JWT 无状态认证与 Spring Security 6 `ASYNC` 二次派发上下文丢失的机制；
   - 理解 LLM Tool Calling 与 `PendingAction` 人工审批门禁的工程设计；
   - 掌握如何使用 `TEAM_TASKS.md` + `Subagent` + `/swarm` 驱动 AI 团队并亲自用 Verifier 标准把关。
3. **已经具备实践基础的内容**：
   - 通过本轮真实部署启停、浏览器 E2E、MySQL 表核查、`T-004` 原生 Swarm 试运行及 `T-005` 异步鉴权修复实战，你已经完整走过了一轮“问题定位 → 方案评审 → 代码修复 → 单测与真机端到端验收 → Git 安全门禁”的工程闭环。
4. **目前仍停留在“了解层面”、需亲手实操巩固的内容**：
   - 尚未由你本人亲手编写 Spring Boot 全局异常处理或扩展新的 `ai-service` 工具/模型适配器；
   - 尚未在完全关闭当前会话后另开全新窗口冷启动验证 `TEAM_TASKS.md` 的跨会话恢复；
   - 语音（ASR/TTS）、桌面小狗（Tauri 2）与 Home Assistant 真实设备接入尚未进入实施阶段。
5. **下一阶段建议的实战提升任务**：
   - 在修复 `T-006` 暴露的 M1 缺陷（`GlobalExceptionHandler` 中文异常体 + `AiClientService.health()` NPE 修复 + `App.tsx` SSE `finally` 保护 + `README.md`/`start-dev.ps1` 优化）时，**建议挑 1 个缺陷（如 `GlobalExceptionHandler` 或 `AiClientService.health()` NPE）由你亲自改写并提交给团队 Verifier 审核**，把“看懂”转化为“手熟”，随后重跑复测并经批准打 `v0.1-mvp` tag，再正式进入 M2 语音阶段。
