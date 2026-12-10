# JARVIS 产品研发与个人技术学习路线

> **为你量身定制**：你有约 5 年 Java 业务与二次开发经验（熟悉面向对象、Spring 基础、MySQL、HTTP 接口、Git 日常操作），本路线跳过基础 Java 语法，直击 **Spring Boot 3 / Spring Security 6 异步架构、Python FastAPI AI 服务、LLM Tool Calling / Agent 编排、多端与智能家居集成** 五大核心能力跃迁。

---

## 1. 你已经拥有什么，接下来要补什么？

| 维度 | 你已有的 5 年 Java 基础 | Project JARVIS 新增挑战 | 学习目标 |
| --- | --- | --- | --- |
| **Web 与安全** | Spring MVC 同步接口、传统 Session/Interceptor | Spring Security 6 Lambda DSL、JWT 无状态过滤器、`SseEmitter` 异步生命周期与容器二次派发 | 掌握 `FilterChainProxy`、`SecurityContextRepository`、SSE 长连接与全局异常处理 |
| **AI 能力层** | 调普通第三方 REST API | Python FastAPI、`httpx` 流式 SSE 解析、统一 `ModelProvider` 适配器、Function/Tool Calling 多轮循环 | 独立读懂并扩展 `ai-service/`，会新增模型厂商与自定义工具 |
| **安全与风控** | 接口 RBAC 鉴权 | **AI Agent 行动风控**：区分 `LOW` 只读/记事工具与 `SENSITIVE`（开锁/断电/控制设备）待审批拦截、SSRF 防护、AST 安全求值 | 理解“模型只提出意图，后端网关裁决并落库审批”的工程思想 |
| **前端联动** | 了解传统表单/JSON 接口 | React + TypeScript、`fetch` + `ReadableStream` 手动解析 SSE 分块流 | 能联调前后端 SSE 事件协议与错误提示透传 |
| **多智能体工程** | 单人 IDE 写代码 | `GEMINI.md` + `.agents/skills/` + `Subagent` + `/swarm` + Git worktree 隔离 + 独立只读验收 | 能独立为任何新项目设计并带起一支 AI 研发团队 |

---

## 2. 分阶段技术能力与 JARVIS 里程碑对照表

### 第一阶段（当前 M1 收尾）：扎稳后端安全 + 模型路由 + 工具调用基本功
- **重点掌握**：
  1. `server/`：Spring Security 6 异步上下文传播、全局 `@RestControllerAdvice` 中文异常体、JPA 实体设计（`ChatMessage` `LONGTEXT`、待审批 `PendingAction` 状态机）。
  2. `ai-service/`：`ModelProvider` 抽象基类、`OpenAICompatProvider` 对接 DeepSeek/OpenAI/Ollama、`orchestrator.py` 最多 3 轮 Tool Calling 循环与 `stream_chat` SSE 推送。
  3. **独立动手小目标**：完成 `T-006` 暴露出的 3 个缺陷的修复之一（例如亲手加一个 `@RestControllerAdvice` 解决 409/401/400 中文报错透传，或修复 `AiClientService.health()` 的 `Map.of` NPE）。

### 第二阶段（M2 语音交互 `v0.2-voice`）：多媒体流与语音开源选型
- **核心技术**：Web `MediaRecorder` / WebRTC 音频采集、FastAPI Multipart 上传、开源 ASR（如 `faster-whisper` / SenseVoice）与 TTS（如 Edge-TTS / Kokoro / CosyVoice）评估集成、流式音频播放与降噪策略。
- **团队练手方式**：由你主导用 `jarvis-plan-research` 技能让 `Researcher` 调研 3 个开源 ASR/TTS 方案并自己审核选型。

### 第三阶段（M3 Windows 桌面小狗 `v0.3-desktop`）：跨平台桌面壳与系统联动
- **核心技术**：Tauri 2（Rust 轻量托盘 + 透明置顶窗 + WebView）或 Electron 选型对比、状态机驱动动画（待机/思考/说话/睡觉）、Windows 前台窗口与空闲感知权限边界、WebSocket 状态同步。

### 第四阶段（M4 Home Assistant `v0.4-ha`）：真正物联网与 Agent 工具安全
- **核心技术**：Home Assistant REST & WebSocket `state_changed` 订阅、Zigbee2MQTT 生态理解、虚拟实体调试、Spring Boot `SmartHomeGateway` 抽象、`PendingAction` 审批通过后触发真实设备回调。

### 第五阶段（M5 能源与部署 `v0.5-home-beta`）：容器化与家庭生产运维
- **核心技术**：Docker Compose 多服务编排（`web` Nginx + `server` + `ai-service` + `mysql` + `homeassistant`）、WSL2 / Mini PC 本地持久化卷备份与恢复、内网穿透/TLS 加密远程访问鉴权。

---

## 3. 个人学习闭环建议（防止“AI 全写了，自己没学会”）

1. **每次修 Bug 先看根因再放行**：不要只跟 AI 说“报错了帮我修”，先看 `logs/` 栈帧和 `git diff`，用自己的话向 AI 复述一遍原因。
2. **轮换亲自写一小块核心逻辑**：比如 AI 写好了 SSE 后端框架，你亲自写一个全局异常处理器或一个新的 AI 工具函数（比如“查询家居电费估算”），再让独立 `Verifier` 帮你审查。
3. **坚持保存学习笔记与独立练手验收**：每结束一个里程碑，把 `docs/learning/` 里的独立实践任务挑 1–2 个亲手敲完跑通测试。
