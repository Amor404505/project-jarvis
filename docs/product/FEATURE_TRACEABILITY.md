# Project JARVIS｜需求到交付全链路追踪矩阵（FEATURE_TRACEABILITY）

> **追踪链路**：`原始需求 -> 产品功能 ID -> 历史/规划任务 ID -> 技术模块 -> 代码/接口/DB 表 -> 验收证据 -> 最终状态`。  
> 本表确保**每一项原始需求均有去向、每一个历史任务均有归属、无孤立或隐匿项**。

---

## 1. 全量追踪矩阵

| 功能 ID | 功能名称 | 原始需求来源 | 历史/规划任务 | 技术模块 | 核心代码 / 接口 / DB 表 | 验收证据 | 当前状态 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `F-01.01` | 自然语言多轮对话 | `req §3.1` | M1, `T-005`～`T-007`, `T-023` | `server/` + `ai-service/` + `web/` | `ChatController` (`/api/chat/stream`), `conversations`, `chat_messages`, `ChatWorkflowPage.tsx` | M1 A4-A7 / `T-023` E2E | **已完成并验收** |
| `F-01.02` | 意图理解与任务规划 | `req §3.1` | `T-021`, `T-023` | `ai-service/` + `server/` | `planner.py`, `AgentTaskService`, `agent_tasks` | `T-021` / `T-023` | **已完成并验收** |
| `F-01.03` | 多 Agent 协作调度 | `req §3.1` | `T-022`, `T-024` | `ai-service/` + `server/` | `scheduler.py`, `AgentTaskController` (`/api/agent/tasks/**`), `agent_task_steps` | `T-022` / `T-024` E2E | **已完成并验收** |
| `F-01.04` | 工具调用与安全执行 | `req §3.1, §13` | `T-021`, `T-024` | `ai-service/` + `server/` | `tools/registry.py` (11工具), `ToolConfigController`, `agent_tool_configs` | `T-021` / `T-024` | **已完成并验收** |
| `F-01.05` | 敏感操作人工审批 | `req §13` | M1, `T-021`, `T-023`, `T-024` | `server/` + `ai-service/` + `web/` | `WorkspaceController` (`/api/actions/**`), `pending_actions`, `ConfirmDialog.tsx`, `orchestrator.py` | A8-A10 / `T-024` pytest | **已完成并验收** |
| `F-01.06` | 任务控制面与恢复 | `req §3.1` | `T-021`, `T-023`, `T-024` | `server/` + `web/` | `AgentTaskController` (`execute/pause/resume/cancel/retry`), `AgentDagPanel.tsx` | `T-023` / `T-024` Browser | **已完成并验收** |
| `F-01.07` | 本地文件与 OS 工具 | `req §11` | `T-036` (`P-M5`) | 未来 `desktop/` + `ai-service/` | 待建 | — | **未开始** |
| `F-02.01` | 多模型统一抽象接入 | `req §3.2` | `T-018`, `T-023` | `ai-service/` + `server/` | `OpenAICompatProvider`, `ModelController` (`/api/models/providers/**`), `model_providers` | `T-018` / `T-023` | **已完成并验收** |
| `F-02.02` | 模型配置与密钥托管 | `req §3.2, §13` | `T-018`, `T-023` | `server/` + `web/` | `ModelManagementService` (AES-GCM), `ModelsPage.tsx` | `T-018` / `T-023` E2E | **已完成并验收** |
| `F-02.03` | 模型一键测活 | `req §3.2` | `T-018`, `T-023`, `T-024` | `server/` + `ai-service/` + `web/` | `/api/models/providers/{id}/test`, `ModelsPage.tsx` (`resolveCheckBadge`) | `T-018` / `T-024` | **已完成并验收** |
| `F-02.04` | 场景智能路由与降级 | `req §3.2` | `T-019`, `T-023`, `T-024` | `server/` + `ai-service/` + `web/` | `ModelRoutingService` (`/api/models/routing/**`), `model_routing_policies`, `router.py` | `T-019` / `T-024` Browser | **已完成并验收** |
| `F-02.05` | Token 与成本统计 | `req §3.2` | `T-019`, `T-024` | `server/` + `ai-service/` + `web/` | `/api/models/usage`, `model_usage_logs`, `AgentTaskService`, `ModelsPage.tsx` | `T-024` `mvn`+Browser | **已完成并验收** |
| `F-02.06` | 本地 Ollama 模型 | `req §11` | `T-034` (`P-M4`) | `ai-service/` + `server/` | `OpenAICompatProvider` (预留 `ollama` 字段) | — | **待技术验证** |
| `F-02.07` | 多模态视觉模型输入 | `T-018` 元数据 | `T-034` (`P-M4`) | `server/` + `ai-service/` + `web/` | `model_providers.supports_vision`（仅元数据） | — | **未开始** |
| `F-02.08` | 预算控制与超限熔断 | 研发/成本治理 | `T-027` (`P-M4`) | 规划 Hooks + `ModelRoutingService` | 继承 `model_usage_logs` 与现有 Token/成本统计（增量加阈值/熔断） | — | **暂缓** |
| `F-03.01` | 知识库管理与解析 | `req §3.1` | `T-020`, `T-023` | `server/` + `ai-service/` + `web/` | `KnowledgeController` (`/api/knowledge/**`), `knowledge_*` 表, `rag/parser.py`, `KnowledgePage.tsx` | `T-020` / `T-023` E2E | **已完成并验收** |
| `F-03.02` | 混合检索与引用角标 | `req §3.1` | `T-020`, `T-023`, `T-024` | `ai-service/` + `web/` | `rag/retriever.py` (Qdrant+BM25), `CitationList.tsx`, `App.tsx` | `T-020` / `T-023` / `T-024` | **已完成并验收** |
| `F-03.03` | 长期记忆与用户偏好 | `req §3.1` | M1, `T-022`, `T-023` | `server/` + `ai-service/` + `web/` | `LayeredMemoryController`, `layered_memories`, `memory_context.py` | `T-022` / `T-023` E2E | **已完成并验收** |
| `F-03.04` | 语义向量与表格增强 | `T-017`/`T-020` | `T-034` (`P-M4`) | `ai-service/app/rag/` | `LocalHybridEmbeddingProvider` 占位 | — | **待技术验证** |
| `F-03.05` | 记忆生命周期与向量召回 | `req §3.1` | `T-034` (`P-M4`) | `server/` + `ai-service/` | 待建 | — | **未开始** |
| `F-03.06` | 研发上下文分层与交接 | 研发治理 | `T-025`, `T-026` | `docs/context/`, `.agents/` | `CURRENT_STATE.md`, `context-hygiene.md`, 5 Skills | `7b2a73e` / `09c6e6f` | **已完成并验收** |
| `F-03.07` | 跨聊天恢复与冷启动实测 | `req §2.1, §3.1` | `T-028` (`P-M4`) | 研发侧 + 运行态记忆 | 继承 `T-025`/`T-026` 与现有会话/记忆/知识库/任务状态 | — | **暂缓** |
| `F-04.01` | 全双工语音通信网关 | `req §4` | `T-010`～`T-012` | `server/` + `ai-service/` | `VoiceHandshakeInterceptor` (`/api/voice/ws`), `/v1/voice/ws` | `T-010`～`T-012` PASS | **已完成并验收** |
| `F-04.02` | VAD/ASR/TTS 引擎链路 | `req §4`, `ACTIVE §2` | `T-013-P1/P2/P3` | `ai-service/app/voice/` | `faster_whisper_asr.py`, `edge_tts_provider.py`, `requirements-voice.txt` | EdgeTTS PASS / ASR `BLOCKED` | **已实现但未完整验收** |
| `F-04.03` | Web 语音对话播放打断 | `req §4` | `T-014` (`P-M3B`) | `web/` | 预留 `T-014`（未实现） | — | **待用户批准** |
| `F-04.04` | 唤醒词与抗环境噪声 | `req §4` | `T-033` (`P-M3B`) | `ai-service/` + `web/` | 仅 Silero VAD 就位 | — | **未开始** |
| `F-04.05` | 离线本地 TTS 与控家居 | `req §4, §6` | `T-033` (`P-M3B`) | `ai-service/` | 待建 | — | **未开始** |
| `F-05.01` | 设备统一控制底座（虚拟 IoT + HA 候选） | `req §6, §12`（A；HA属C；实施待批） | `T-029`, `T-030` (`P-M3A`) | 未来 `server/smarthome` + `ai-service/` | 继承开源评估体系、`tools/registry.py`、`PendingAction` | — | **待用户批准** |
| `F-05.02` | 多协议设备接入与控制 | `req §6`（A；硬件清单属B） | `T-031` (`P-M3A`) | 未来设备适配器 | 继承工具接口、权限、`audit_logs`、健康监控基础 | — | **未开始** |
| `F-05.03` | 家庭网络与电力监测 | `req §8`（A；电表选型属B） | `T-031` (`P-M3A`) | 未来设备适配器 | 继承现有监控与日志接口底座 | — | **未开始** |
| `F-05.04` | 安防摄像头实时画面接入 | `req §9`（A；硬件属B；含 D 排除） | `T-031`, `T-032` (`P-M3A`) | 未来视频代理与前端 | 继承 `ADMIN`/`MEMBER` 鉴权与 `T-023` Web 框架 | — | **未开始** |
| `F-05.05` | 场景自动化与电竞房联动 | `req §6, §7`（A；联动细节属B） | `T-032` (`P-M3A`) | 未来规则引擎与 UI | 继承 `T-023` Web 框架与 `AgentTaskService` | — | **未开始** |
| `F-05.06` | 设备状态历史与家庭户型可视化 | `req §6`（A；展示细节属B） | `T-032` (`P-M3A`) | 未来 `web/` + DB | 继承 `T-023` Web 框架与状态展示组件 | — | **未开始** |
| `F-06.01` | 桌面真实小狗透明悬浮体 | `req §5.1–§5.2` | `T-016` (`P-M3C`) | 未来 `desktop/` | 继承 `T-015` 悬浮窗基座（真外观素材待照片；D 禁拟人；**不阻塞 `T-015`**） | — | **待用户批准** |
| `F-06.02` | 自然动作状态机与状态联动 | `req §5.1–§5.2` | `T-016` (`P-M3C`) | 未来 `desktop/` | 底层状态订阅可于 `T-015` 先行，真实动作素材待照片 | — | **待用户批准** |
| `F-06.03` | 前台感知与互动入口 | `req §5.2, §13` | `T-016` (`P-M3C`) | 未来 `desktop/` | 预留（D 禁记按键/密码） | — | **未开始** |
| `F-06.04` | 小狗素材定型与扩展 | `req §5.1, §15` | `T-016` (`P-M3C`) | 未来 `desktop/` | 待素材 | — | **未开始** |
| `F-07.01` | 待办与任务管理 | `req §11` | M1, `T-023` | `server/` + `ai-service/` + `web/` | `WorkspaceController` (`/api/todos*`), `todo_items` | M1 / `T-023` E2E | **已完成并验收** |
| `F-07.02` | 外部信息查询与抓取 | `req §11` | `T-021`, `T-022` | `ai-service/` | `tools/registry.py`（天气/搜索/抓取） | `T-021` / `T-022` | **已完成并验收** |
| `F-07.03` | 日程提醒与主动通知 | `req §11` | `T-036` (`P-M5`) | `server/` + 多端 | 待建 | — | **未开始** |
| `F-07.04` | 第三方服务与办公联动 | `req §11` | `T-036` (`P-M5`) | `ai-service/` + `desktop/` | 待建 | — | **未开始** |
| `F-08.01` | 多家庭成员与角色权限 | `req §3.1, §13` | M1, `T-024` | `server/` + `web/` | `AuthController`, `users` (`ADMIN`/`MEMBER`), `AuthGate.tsx` | A1-A3 / `T-024` Browser | **已完成并验收** |
| `F-08.02` | 儿童交互与学习辅导 | `req §10` | `T-035` (`P-M5`) | 未来教育模块 | 待建 | — | **未开始** |
| `F-08.03` | 家长控制与防沉迷审计 | `req §10` | `T-035` (`P-M5`) | 未来教育与权限模块 | 待建 | — | **未开始** |
| `F-09.01` | Web 统一控制台 | `req §2.1` | M1, `T-023`, `T-024` | `web/` | `App.tsx`, `ChatWorkflowPage.tsx`, `ModelsPage.tsx`, `KnowledgePage.tsx` | `T-023` / `T-024` Browser | **已完成并验收** |
| `F-09.02` | Windows 桌面端应用 | `req §2.1, §12` | `T-015` (`P-M3C`) | 未来 `desktop/` | 预留 `T-015`（候选 Tauri 2，含桌面壳/Web承载/悬浮窗/状态订阅/基础交互，**不因缺照片阻塞**） | — | **待技术验证** |
| `F-09.03` | 移动端与独立触摸屏 | `req §2.1, §14` | `T-037` (`P-M5`) | 未来移动端 | 待建 | — | **未开始** |
| `F-09.04` | 跨端上下文连续同步 | `req §2.1, §3.1` | `T-028`, `T-037` | 跨端服务 | 待建 | — | **未开始** |
| `F-10.01` | 安全边界与审计日志 | `req §13` | M1, `T-021`, `T-024` | `server/` + `web/` | `audit_logs`, `WorkspaceController`, `AgentTaskService` | A11 / `T-024` | **已完成并验收** |
| `F-10.02` | 本地开发控制台 | `req §14` | `桌面控制台` (`ca41bba`) | `deploy/` | `jarvis-console.ps1` 等 5 文件 | `ca41bba` | **已完成并验收** |
| `F-10.03` | 模块独立启停与插件 | `req §2.2` | `T-013`, `T-017`, `T-038` | 全栈 | 已实现依赖隔离；插件中心待建 | `T-013`/`T-017` | **已实现但未完整验收** |
| `F-10.04` | Mini PC 生产部署运维 | `req §2.2, §12, §14` | `T-038` (`P-M5`) | `deploy/` | 缺 Docker Compose 与备份运维 | — | **未开始** |

---

## 2. 规划与暂缓任务成果继承映射表（`T-027`～`T-038`、`T-014`～`T-016`）

| 任务 ID | 所属阶段 | 继承的既有代码 / 接口 / 文档成果 | 增量边界（不重复造轮子） |
| --- | --- | --- | --- |
| **`T-014`** | `P-M3B` | `T-010`～`T-013` 语音 WS 网关（`/api/voice/ws`）、`FasterWhisperAsrProvider`、`EdgeTtsProvider`、`M2-voice-ws-contract.md` | 仅开发 `web/` 语音 UI 与打断控制 |
| **`T-015`** | `P-M3C` | 现有 `web/` 前端页面及后端 REST/SSE/WS 全量 API | 构建 Windows 桌面壳、Web 承载、悬浮窗、状态订阅与基础交互，**不受缺照片阻塞** |
| **`T-016`** | `P-M3C` | `T-015` 桌面与悬浮窗底座 + `req §5` 非拟人边界 | 待用户提供真实小狗照片后定型外观与动作素材 |
| **`T-027`** | `P-M4`（暂缓） | 现有 `model_usage_logs` 表、`ModelRoutingService`/`AgentTaskService` Token 与成本统计 | 增量加预算阈值、熔断与生命周期 Hooks，**不重建独立用量系统** |
| **`T-028`** | `P-M4`（暂缓） | `T-025` 冷热分层、`T-026` 交接 Skill、`conversations`/`agent_tasks`/`layered_memories`/`knowledge_bases` | 跨聊天状态恢复与冷启动实测，**不重复建独立记忆系统** |
| **`T-029`** | `P-M3A`（待批） | [open-source-project-reference-list.md](../open-source-project-reference-list.md) 评估体系与历史调研方法 | 评估 HA/MQTT/Zigbee2MQTT/RTSP 与虚拟 IoT 契约 |
| **`T-030`** | `P-M3A`（待批） | `ai-service/app/tools/registry.py`、`PendingAction` 审批、`AgentTaskService` | 新增虚拟 IoT 沙盒与家居控制工具，复用审批与执行引擎 |
| **`T-031`** | `P-M3A`（待批） | 现有工具接口、`ADMIN`/`MEMBER` 权限、`audit_logs` 审计与健康监控基础 | 接入 HA 适配器与多协议/电力/RTSP 实时画面 |
| **`T-032`** | `P-M3A`（待批） | `T-023` Web 前端框架与模块结构（`App.tsx`/`api.ts`/`types.ts`/`ConfirmDialog.tsx`/`styles.css`） | 新增智能家居与场景/电竞房控制面板 |
| **`T-033`** | `P-M3B` | `T-013` 语音引擎与分段契约及 `T-014` 原始规划 | 补充离线 TTS 备选与唤醒/抗噪策略 |
| **`T-034`** | `P-M4` | 现有多模型路由、RAG（`Qdrant+BM25`）与 `layered_memories` 记忆 | 增量接入 Ollama、视觉输入、ONNX、`pdfplumber` 与记忆生命周期 |
| **`T-035`** | `P-M5` | 现有成员权限（`users` `ADMIN`/`MEMBER`）与隐私安全设计（`PendingAction`/`audit_logs`） | 增量扩展儿童教育与家长控制模块 |
| **`T-036`** | `P-M5` | Agent 工具执行与任务编排（`tools/registry.py`/`AgentTaskService`/`todo_items`） | 扩展日程推送与授权办公/OS 工具 |
| **`T-037`** | `P-M5` | 现有 `web/` 前端与后端 REST/SSE/WS 全量 API | 扩展移动端/触摸屏前端与跨端上下文同步 |
| **`T-038`** | `P-M5` | 现有部署脚本与配置体系（`deploy/*.ps1`、`.env`、SQL 迁移、`requirements-*.txt` 隔离） | 扩展 Mini PC Docker 编排、备份与插件热启停 |

---

## 3. 历史观察项与待确认归属清单（严禁丢弃）

以下既有观察项均已保留并绑定明确归属，等待后续阶段消化或 Human Supervisor 决策：
1. **`T-013-P3` 本地 ASR 模型下载阻塞**：归属 `P-M3B`（需采用离线模型缓存或国内镜像解决 `Systran/faster-whisper-small` `model.bin` 获取问题）。
2. **`T-024` 遗留体验项（前端 `MEMBER` 路由保存按钮未置灰）**：归属 `web/` 低风险体验优化，可随下一轮前端改动顺手置 `disabled`（当前后端 HTTP 403 安全底线已通过）。
3. **`T-024` 学习文档沉淀**：`T-024` 代码与测试已合入 `4469a16`，但 `docs/learning/` 尚缺 `T-024` 集成回归复盘文档，待按需补写或并入 `P-M3` 起始基线。
4. **`T-016` 小狗照片素材**：自 2026-12-05 起待用户提供真实小狗照片定型。
5. **7 项 M1 历史非阻塞观察**：保留在 [TASKS_HISTORY_T001_T022.md](../context/archive/TASKS_HISTORY_T001_T022.md) 中按需追溯。
