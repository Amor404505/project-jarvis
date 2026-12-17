# Project JARVIS｜系统总体架构说明（SYSTEM_ARCHITECTURE）

> **更新基线**：2026-12-17（覆盖 M01–M08、P0–P3 演进基线）。  
> **核心原则**：模块化独立、模型可替换、业务与展示解耦、先审计继承后增量演进。

---

## 1. 分层与服务拓扑

```mermaid
flowchart TB
    Web["Web 控制台 & 3D 数字孪生 (web/)<br/>React 19 + TS + Vite + Three.js (MIT)"]
    Desktop["未来桌面端/移动端 (desktop/ · T-015/T-037)"]
    Server["Java 主后端 (server/)<br/>JDK 21 + Spring Boot 3.4 + Security/JWT + JPA"]
    AI["Python AI 能力层 (ai-service/)<br/>FastAPI + 统一 ModelProvider + DAG 调度 + RAG"]
    DB["MySQL 8.4 (主业务持久库 · 17基线表 + 6智能家居/3D表)"]
    Qdrant["Qdrant Local + BM25 (ai-service/data/qdrant)"]
    HA["Home Assistant (外部/局域网 REST+WS，可选启用)"]
    VirtualIoT["VirtualIoTAdapter (内置虚拟 IoT 物理/功率仿真器)"]

    Web -->|REST / SSE / WS (/api/**)| Server
    Desktop -.->|复用统一 REST / SSE / WS| Server
    Server -->|X-Internal-Token 内网转发| AI
    Server --> DB
    Server -->|SSE /api/smart-home/events| Web
    Server -->|SmartHomeAdapter| VirtualIoT
    Server -->|SmartHomeAdapter (可选)| HA
    AI --> Qdrant
```

---

## 2. 核心模块边界与代码目录映射

| 模块域 | 目录 / 包路径 | 核心职责 | 对外依赖边界 |
|---|---|---|---|
| **前端交互与 3D 展示** | `web/src/pages/`、`web/src/components/`、`web/src/home3d/` | 对话工作流、多模型、知识库、智能家居控制台、Three.js 3D 数字孪生 | **严禁直连 AI Service 或 HA**；全部通过 `/api/**` + JWT 与主后端交互；`home3d/` 与后端控制逻辑彻底解耦 |
| **认证、权限与审计底座** | `server/.../security/`、`AuthController`、`AuditService`、`WorkspaceService` | JWT 无状态鉴权、`ADMIN`/`MEMBER` 角色拦截、`PendingAction` 人工审批、`audit_logs` 不可抵赖留痕 | 全部写接口、高危动作必须先落库审计 |
| **多模型与路由治理** | `server/.../ModelController`、`ModelManagementService`、`ModelRoutingService`、`ai-service/app/providers/` | AES-GCM 密钥托管、一键测活、按场景路由（主/备降级）、Token 用量日志 | API Key 仅后端内存解密并在受控内网传递，禁止回显前端 |
| **Agent 核心与工具安全** | `server/.../AgentTaskService`、`ToolConfigService`、`ai-service/app/agent/`、`ai-service/app/tools/` | 意图分类（FAST/DAG）、5 角色并发调度、冲突串行锁、LoopGuard、敏感动作强制拦截 | 工具必须由 `ToolConfigService` 注入启停与风险等级 |
| **知识库与运行态记忆** | `KnowledgeController`、`LayeredMemoryController`、`ai-service/app/rag/` | Qdrant+BM25 混合检索、`<untrusted_knowledge_context>` 防注入隔离、4 层 `layered_memories` | 与 Antigravity 研发侧 `docs/context/` **绝对物理隔离** |
| **智能家居与数字孪生** | `server/.../smarthome/`、`web/src/home3d/` | 统一 `SmartHomeAdapter` 抽象（`VirtualIoTAdapter` + `HomeAssistantAdapter`）、8 预设场景、能源聚合、摄像头预留、户型版本管理与 SSE 推送 | 3D 模型/材质/风格预设替换不得影响控制与审批链路；敏感设备（门锁/总闸）强制走 `PendingAction` |
| **语音网关与引擎（M2）** | `server/.../websocket/`、`ai-service/app/voice/` | 一次性 `ws-ticket` 全双工 WS 网关、Silero VAD + FasterWhisper + EdgeTTS 隔离 | 依赖隔离在 `requirements-voice.txt`，Web UI 待 `T-014` 启用 |

---

## 3. 双记忆域硬隔离原则

1. **JARVIS 产品运行态记忆**：MySQL `layered_memories` 与 `memory_items`、知识库 `knowledge_*`、对话 `chat_messages`，服务于终端用户日常对话与家庭事务。
2. **Antigravity 研发会话上下文**：`GEMINI.md`、`docs/context/`、`docs/TEAM_TASKS.md`、`.agents/`，服务于研发团队跨会话协作。
3. 严禁两套记忆系统互相混用或替代。

---

## 4. 已识别技术债务与后续演进方向

1. **本地 ASR 模型离线缓存（`T-013-P3`）**：`Systran/faster-whisper-small` 需国内镜像或离线缓存包方案，并补充 Piper 离线 TTS（`T-033`）。
2. **单进程 Qdrant 文件锁**：当前开发态使用 Qdrant Local 嵌入式文件锁；Mini PC 多进程/Docker 生产化（`T-038`）需切换为独立 Qdrant 容器。
3. **语义向量增强**：默认使用确定性局部哈希向量 + BM25（离线零依赖可测），待 ONNX 语义嵌入模型就位后热插拔替换 `EmbeddingProvider`。
4. **3D 资产深化**：第一阶段使用程序化 Three.js 精致复合模型 + Canvas PBR 纹理以保证零 CDN 离线秒开，预留 `assetRegistry.ts` 支持后续挂载用户参考风格或 GLTF 模型。
