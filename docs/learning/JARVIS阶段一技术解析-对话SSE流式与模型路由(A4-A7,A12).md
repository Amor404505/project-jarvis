# JARVIS 阶段一技术解析｜对话、SSE 流式传输与模型路由（A4–A7, A12）

> 本文档对应 Project JARVIS 阶段一验收项 **A4（聊天收发）、A5（历史消息）、A6a（真实模型调用）、A6b（断网/断连处理）、A7（Key 管理）、A12（20 轮+重启稳定性）**，结合真实源码与 `T-005` / `T-006` 实测结果编写。

---

## 模块总览

| 编号 | 对应功能 | 关键技术 | 独立 Verifier 结论与发现 |
| --- | --- | --- | --- |
| **A4** | 中文聊天、空消息、超长消息 | Bean Validation `@NotBlank` + `LONGTEXT` + SSE | **PASS**：中文流式、空输入拦截、4,200 字超长消息均正常不崩 |
| **A5** | 刷新与重启后历史消息恢复 | JPA + MySQL (`conversations` / `chat_messages`) | **待确认**：重启后 API 历史恢复已实证（40 条/7 条）；缺重启后 UI 查看截图证据 |
| **A6a** | 真实 DeepSeek 模型调用 | `ModelProvider` 抽象 + `OpenAICompatProvider` | **PASS**：实测路由至 `deepseek / deepseek-chat` |
| **A6b** | 断连/断网容错 | `SseEmitter` 错误事件 vs `AiClientService` | **FAIL**：`/api/health` 遇断连报 500 NPE；同步 `/chat` 缺中文错误；`App.tsx` `finally` 存在冲掉错误提示风险 |
| **A7** | Key 管理与缺 Key 回退 | `.env` + `pydantic-settings` + `ModelRouter` | **PASS**：环境变量读取，缺 Key 自动回退 `mock`，日志 0 泄露 |
| **A12** | 20 轮连续对话 + 重启稳定性 | Tomcat `SseEmitter` + `RequestAttributeSecurityContextRepository` | **PASS**：20/20 全过（均值 1.32s），重启后第 21 轮正常；`T-005 V5` 真机 **PASS**（0 鉴权报错） |

---

## A4 & A5：SSE 流式对话收发与历史持久化

1. **功能说明**：用户发消息后，界面像打字机一样实时逐字显示回复，并把每次提问、助手回答、所用模型以及工具调用记录持久化到 MySQL；刷新或重启后点击左侧历史会话可完整重现。
2. **业务流程**：
   - 用户输入消息点击发送（空输入/纯空格在前端禁用发送按钮，后端接口用 `@NotBlank` 拦空请求）；
   - Java 后端先把用户消息写入 MySQL（并截断前 28 字作为新会话标题），取最近 20 条消息 + 15 条记忆 + 20 条待办组装上下文发往 Python `ai-service`；
   - `ai-service` 执行多轮工具调用并向 Java 后端流式推送 SSE 事件；Java 后端一边通过 `SseEmitter` 透传给前端，一边在结束后把完整助手回复、工具 JSON、待办/记忆副作用及审批卡片一并写入 MySQL。
3. **技术架构**：
   ```text
   React (fetch ReadableStream)
      ↕ SSE (HTTP 1.1 长连接分块文本)
   Spring Boot (ChatController -> ChatService.streamChat -> SseEmitter)
      ↕ HTTP SSE (Java HttpClient)
   FastAPI (main.py -> orchestrator.stream_chat -> StreamingResponse)
      ↕ HTTPS OpenAI-Compatible API
   DeepSeek API (deepseek-chat)
   ```
4. **关键技术（Java 开发者重点掌握）**：
   - **为什么用 SSE 而不是 WebSocket？**：第一阶段对话是“客户端发一次问题 → 服务端单向持续推流”，SSE 基于标准 HTTP 协议、自带文本事件格式（`event:` + `data:`）、穿透代理比 WebSocket 更简单，而发送指令只需普通 `POST`。
   - **为什么前端不用浏览器原生 `EventSource`？**：浏览器原生 `EventSource` **只支持 `GET` 请求，且不能自定义 `Authorization: Bearer <token>` 请求头**！因此本项目前端 [api.ts](file:///D:/project-jarvis/web/src/api.ts#L105-L159) 使用 `fetch()` + `resp.body.getReader()` + `TextDecoder` 手动按 `\n\n` 切分解析 SSE 块——这是 AI Web 应用的标准工业做法。
   - **为什么用 `LONGTEXT`**：[ChatMessage.java](file:///D:/project-jarvis/server/src/main/java/com/jarvis/core/entity/ChatMessage.java#L20-L32) 在 `content` 和 `toolCallsJson` 上使用 `@Lob` + `columnDefinition = "LONGTEXT"`，避免长回复或长工具结果触发 MySQL `VARCHAR(255)` 截断崩溃（本次实测 4,200 字输入成功入库）。
   - **Spring Security 6 异步派发坑（`T-005` 核心课）**：当 `ChatController.streamChat` 返回 `SseEmitter` 后，Servlet 容器进入异步模式；等后台线程执行 `emitter.complete()` 时，Tomcat 会触发一次 **`DispatcherType.ASYNC`** 二次派发。Spring Security 6 默认只在你显式保存了 `SecurityContext` 到 `RequestAttributeSecurityContextRepository` 时，才能在 `ASYNC` 派发中恢复登录身份，否则就会抛出 `AuthorizationDeniedException`。
5. **代码定位**：
   - 前端 SSE 解析器：[api.ts](file:///D:/project-jarvis/web/src/api.ts#L105-L160)
   - Java SSE 控制器与服务：[ChatController.java](file:///D:/project-jarvis/server/src/main/java/com/jarvis/core/controller/ChatController.java#L66-L72)、[ChatService.java](file:///D:/project-jarvis/server/src/main/java/com/jarvis/core/service/ChatService.java#L102-L210)
   - Java 转发客户端：[AiClientService.java](file:///D:/project-jarvis/server/src/main/java/com/jarvis/core/service/AiClientService.java#L87-L128)
   - 异步安全配置：[SecurityConfig.java](file:///D:/project-jarvis/server/src/main/java/com/jarvis/core/config/SecurityConfig.java#L26-L49)、[JwtAuthFilter.java](file:///D:/project-jarvis/server/src/main/java/com/jarvis/core/security/JwtAuthFilter.java#L45-L53)
   - Python SSE 编排：[orchestrator.py](file:///D:/project-jarvis/ai-service/app/orchestrator.py#L147-L211)
6. **执行链路**：`POST /api/chat/stream` → `JwtAuthFilter` 验签并 `saveContext` → `ChatService.prepareChatTurn()` 保存用户消息 → `CompletableFuture.runAsync` 推送 `event:conversation` → `AiClientService.streamChat()` 透传 `token`/`tool`/`confirmation` → 收到 `done` 后 `finalizeChatTurn()` 入库 → 推送 `event:done` → `emitter.complete()` → Tomcat `ASYNC` 派发从 `RequestAttributeSecurityContextRepository` 恢复身份安全结束。
7. **测试原理**：`T-006` 通过 20 轮连续 `POST /api/chat/stream`（40 条入库）+ 服务完全停启 + 浏览器刷新加载，验证了长连接流完整性、MySQL 持久化与 Tomcat 容器下 `T-005` 异步鉴权彻底无报错。
8. **我的学习重点**：
   - 彻底搞懂 `DispatcherType.REQUEST`、`DispatcherType.ASYNC`、`DispatcherType.ERROR` 三种容器派发区别；
   - 观察一个细节隐患：[ChatService.java](file:///D:/project-jarvis/server/src/main/java/com/jarvis/core/service/ChatService.java#L122-L123) 在异步线程内部调用 `finalizeChatTurn(...)`（同类中 `this.` 自调用），Spring `@Transactional` 代理不会在此处生效，目前靠各 JPA `save()` 独立事务运行，后续若需要跨表原子事务应拆到独立 Service Bean 中。
9. **独立实践任务**：
   - **任务**：阅读 [orchestrator.py](file:///D:/project-jarvis/ai-service/app/orchestrator.py#L189-L199)，理解为什么“没有调用工具的直接回复”目前是先 `complete()` 拿到整段话再按 16 字符切片假流式推送，而“调用了工具之后的总结回复”才走 `provider.stream_text()` 真流式？尝试思考如果要把第一轮也改成真流式，为什么在处理 `tool_calls` 流式增量时会更复杂？
10. **常见问题**：前端看到聊天能出字，但后端日志报 `Access Denied`？查 `SecurityConfig` 与 `JwtAuthFilter` 是否正确传播了 `SecurityContext`。

---

## A6a、A6b & A7：统一 `ModelProvider` 模型路由、Key 管理与断连容错

1. **功能说明**：业务代码不绑定单一模型厂商，支持通过 `.env` 配置无缝切换 DeepSeek / OpenAI / 本地 Ollama / 离线 Mock；断连或缺 Key 时应平稳降级或提示错误而不崩溃。
2. **技术架构与设计模式**：**策略模式 + 适配器模式（Strategy + Adapter）**。
   - 抽象基类 `ModelProvider`（[base.py](file:///D:/project-jarvis/ai-service/app/providers/base.py)）只定义 3 个核心方法：`is_configured()`、`complete()`、`stream_text()`。
   - `OpenAICompatProvider`（[openai_compat.py](file:///D:/project-jarvis/ai-service/app/providers/openai_compat.py)）一个适配器类同时复用在 `deepseek`、`openai`、`ollama` 三个渠道上，因为三者均兼容 OpenAI `/chat/completions` 接口规范。
   - `ModelRouter`（[router.py](file:///D:/project-jarvis/ai-service/app/providers/router.py)）根据 `AI_DEFAULT_PROVIDER=auto` 和请求参数动态路由：有 `DEEPSEEK_API_KEY` 用 DeepSeek，缺 Key 自动回退 `MockProvider`。
3. **Key 管理机制（A7）**：
   - Python 侧通过 `pydantic-settings` 自动加载根目录 `.env`（[config.py](file:///D:/project-jarvis/ai-service/app/config.py#L4-L34)）。
   - Java 侧通过 `spring.config.import: optional:file:../.env[.properties]` 加载同份 `.env`（[application.yml](file:///D:/project-jarvis/server/src/main/resources/application.yml#L7-L10)）。
4. **实测与代码审查暴露的容错缺陷（A6b）**：
   - **缺陷 1（`/api/health` 500 NPE）**：当 `ai-service` 停止时，[AiClientService.java](file:///D:/project-jarvis/server/src/main/java/com/jarvis/core/service/AiClientService.java#L58) 执行 `Map.of("status", "unreachable", "error", e.getMessage())`。在本地连接被拒时，JDK `ConnectException.getMessage()` 为 `null`，而 Java `Map.of()` **不允许 null 值**，直接抛出 `NullPointerException` 把原本应该优雅降级的 `/api/health` 搞成 `500`！
   - **缺陷 2（同步 `/api/chat` 缺中文错误）**：AI 服务断开时，SSE `/api/chat/stream` 能优雅返回 `event:error` `{"message":"AI 服务调用失败"}`，但同步 `/api/chat` 直接将 `ConnectException` 抛给默认错误页返回英文 `500 Internal Server Error`。
   - **缺陷 3（Verifier 附加代码隐患）**：① [App.tsx](file:///D:/project-jarvis/web/src/App.tsx#L167-L217) 中 `finally` 块在收到过 `conversation` 事件后，无条件执行 `api.messages(resolvedConvId).then(setMessages)`，由于数据库未持久化错误消息，**会把 `onError` 写进气泡的中文错误提示冲掉**；② [ChatService.java](file:///D:/project-jarvis/server/src/main/java/com/jarvis/core/service/ChatService.java#L138) 若遇到非空英文异常（如 `AI service stream returned HTTP 502`）仍会直接透传英文给前端。
5. **我的学习重点**：
   - 体会面向接口编程（`ModelProvider`）在 AI 工程里的巨大价值：以后接 Claude 或通义千问，只需新增一个 Provider 类并在 `ModelRouter` 注册一行，Java 后端、React 前端、工具系统一行都不用改。
   - Java 细节避坑：`Map.of(...)` 遇到可能为 `null` 的外部异常消息时，务必使用 `Objects.requireNonNullElse(e.getMessage(), e.getClass().getSimpleName())` 或 `LinkedHashMap`。
6. **独立实践任务（强烈推荐亲手修复！）**：
   - **任务**：修复 [AiClientService.java](file:///D:/project-jarvis/server/src/main/java/com/jarvis/core/service/AiClientService.java#L57-L59) 的 `Map.of` 空指针缺陷，并补充一个测试模拟 `aiService` 不可达时 `/api/health` 返回 HTTP 200 且 `aiService.status == "unreachable"`。
   - **验收标准**：停止 `ai-service` 后请求 `GET /api/health` 不再报 500，而返回 `{"status":"ok","service":"jarvis-server","aiService":{"status":"unreachable",...}}`。
