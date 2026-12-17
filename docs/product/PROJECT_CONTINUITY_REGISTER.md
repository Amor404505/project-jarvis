# Project JARVIS｜全项目连续性档案（PROJECT_CONTINUITY_REGISTER）

> **文档定位**：Project JARVIS 历史任务、技术决策、代码资产、开源选型、里程碑演进与迁移关系的权威连续性档案。  
> **审计基线**：分支 `master`，`HEAD = 4469a165b4ecdc8be65c4b497e9435ede3dfa9bd`（`feat(jarvis): complete T-024 integration regression`），工作区干净（clean）。

---

## 1. 项目连续性治理原则

1. **已完成成果不丢失**：M1、M2 后端/AI 基座、M2.5 全链路、上下文治理（`T-025`/`T-026`）及部署控制台均作为新路线图的既有底座继承，不推倒重来。
2. **历史编号不重排**：`T-001`～`T-028` 与 `A1`～`A14` 保持原始编号与定义；预留编号（`T-014`～`T-016`）与暂缓编号（`T-027`、`T-028`）严禁被删改或挪作他用。
3. **暂缓 ≠ 取消**：`T-027`、`T-028` 仍为“暂缓（未批准实施）”，已纳入新路线图相应阶段等待授权。
4. **基线偏差如实记录**：本次审计发现 `docs/context/CURRENT_STATE.md` 与 `docs/TEAM_TASKS.md` 仍停留在 `09c6e6f`（尚未回写 `dee77b7` T-023 提交与 `4469a16` T-024 提交），且 `T-024` 尚未沉淀 `docs/learning/` 文档；本档案如实记录并在配套热态文档中完成同步。

---

## 2. 历史任务与里程碑全量台账（T-001～T-028 及非 T 项）

> 状态统一采用 9 态体系：`已完成并验收` / `已实现但未完整验收` / `开发中` / `已批准待执行` / `暂缓` / `待技术验证` / `待用户批准` / `未开始` / `已取消`。

| Task ID | 原始名称 | 所属阶段 | 原始目标 | 实际实施内容 | 交付物 | 验收证据 | 当前状态 | 后续关系 | 需求来源 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| **T-001** | 第一阶段只读盘点与评估 | 团队建设 | 盘点 M1 基准代码现状 | 只读核查目录与环境 | 归档台账记录 | 归档台账 | **已完成并验收** | 支撑 `T-002` | 研发治理基线 |
| **T-002** | 基准敏感检查与首笔提交 | 团队建设 | 建立 `.gitignore` 与安全提交基线 | 完成敏感检查并提交基准代码 | `7f08314`（62文件+`.gitignore`） | 0 密钥泄露、`git diff --check` | **已完成并验收** | 仓库基线 | `req §13` 安全红线 |
| **T-003** | 核实2.38规范与团队底座 | 团队建设 | 固化团队协议、Skills 与台账 | 搭建 `GEMINI.md`、协议 v1.3、Skills | `c8f9d32`（7文件） | 7 文件校验通过 | **已完成并验收** | 团队底座 | 研发治理基线 |
| **T-004** | 原生Swarm协作试运行 | 团队建设 | 验证多 Agent 隔离 worktree 协作 | 完成原生 Swarm 试运行 | 隔离 worktree（已清理） | V1-V4 PASS / V5-V6 待确认 | **已完成并验收** | 机制验证完毕 | 研发治理基线 |
| **T-005** | SSE异步鉴权修复 | M1 收尾 | 修复 SSE 异步派发 SecurityContext 丢失 | 修复 `server/` 异步鉴权透传 | `ef6915d`（`server/` 4文件） | `mvn` 5/5 + `T-006` V5 PASS | **已完成并验收** | 解除 M1 SSE 阻塞 | `req §3.1` |
| **T-006** | A1-A14全链路实测与学习 | M1 收尾 | 对 M1 A1-A14 做全链路实测与复盘 | 执行实测并产出学习文档 | `docs/learning/` 9 篇 | 初测 7 PASS / 4 FAIL（NO-GO） | **已完成并验收** | 转 `T-007` 闭环 | `req §3, §13` |
| **T-007** | M1缺陷修复与补证复审 | M1 收尾 | 修复 `T-006` 暴露缺陷并完成验收 | 修复前后端中文异常、断连重试与启动脚本 | `5f1b2eb`、`d5a03e0`（`v0.1-mvp`） | A1-A13 全 PASS / GO（留 7 项观察） | **已完成并验收** | M1 基线底座 | `req §3, §13` |
| **T-008** | 跨会话冷启动验证 | 团队治理 | 验证新会话仅凭热文档恢复上下文 | 只读冷启动验证（`86292280` 会话） | 只读核查报告 | 6 项核查 PASS | **已完成并验收** | 支撑 `T-025`/`T-026` | 研发治理基线 |
| **T-009** | M2/M3开源调研与规划 | 阶段二规划 | 评估语音与桌面端开源路线 | 只读调研，批复语音路线 B | 只读调研报告 | PASS（批复路线 B） | **已完成并验收** | 指导 `T-010`～`T-013` | `req §4, §12` |
| **T-010** | M2契约与隔离配置 | M2 语音 | 冻结语音 WS 契约与隔离依赖 | 编写 `M2-voice-ws-contract.md` 等 | `7b8da7a`（10文件） | 12/12 PASS | **已完成并验收** | 支撑 `T-011`/`T-012` | `req §4` |
| **T-011** | ai-service语音Mock原型 | M2 语音 | 建设 Python 语音抽象层与全双工 WS | 实现 `MockAsr/MockTts` 与 `/v1/voice/ws` | `8eeb697`（9文件） | 7/7 PASS | **已完成并验收** | 支撑 `T-013` | `req §4` |
| **T-012** | Spring WS网关与安全测试 | M2 语音 | 建设 Java WS 网关与一次性 ticket 鉴权 | 实现 `VoiceHandshakeInterceptor` 等 | `a0a1bd8`（12文件） | 18/18 PASS | **已完成并验收** | 支撑 `T-013`/`T-014` | `req §4, §13` |
| **T-013-P1** | 语音许可证审查与装包 | M2 语音 | 隔离安装 VAD/ASR/TTS 依赖 | 建立 `requirements-voice.txt` | `requirements-voice.txt` | PASS（HF `model.bin` 下载阻断） | **已完成并验收** | 准入 P2 | `req §4, §12` |
| **T-013-P2** | 真实语音引擎与分段契约 | M2 语音 | 集成 FasterWhisper + EdgeTTS + `tts_segment` | 实现真实语音引擎（隔离开关默认关闭） | `1d5ba31` | V1-V6 全 PASS / GO | **已完成并验收** | 支撑 P3 | `req §4` |
| **T-013-P3** | 真实语音三端联调与实测 | M2 语音 | 三端真实语音联调与性能验证 | EdgeTTS/M1 联调通过并沉淀复盘；本地 ASR 阻塞 | `6b949d0`（含学习复盘） | EdgeTTS/M1 PASS；本地 ASR `BLOCKED` | **已实现但未完整验收** | 需解除 ASR 模型下载阻塞并接 `T-014` | `req §4` |
| **T-014** | M2 Web语音交互 | M2 语音 | Web 端麦克风、`@ricky0123/vad-web`、`tts_segment` 播放与打断 | **尚未开发**（仅预留编号） | — | — | **未开始** | 新路线图纳入语音闭环阶段 | `req §4` |
| **T-015** | M3 Windows桌面端基座 | M3 桌面端 | 搭建独立 Windows 桌面应用框架并接入对话/语音 | **尚未开发**（预留编号；桌面壳、Web 承载、悬浮窗、状态订阅与基础交互不因缺小狗照片阻塞） | — | — | **未开始** | 与 `T-016` 解耦先行，保留于 `P-M3C` 赛道 | `req §2.1, §5` |
| **T-016** | M3 桌面悬浮小狗伙伴 | M3 桌面伙伴 | 基于真实小狗照片的自然动作状态机与协同 | **尚未开发**（真实小狗外观还原与素材定型待用户提供照片） | — | — | **未开始** | 依赖 `T-015` 与照片素材（不阻塞 `T-015`） | `req §5` |
| **T-017** | M2.5调研/迁移与契约 | M2.5 核心 | 冻结 M2.5 SQL 迁移、RAG 依赖与契约 | 10 表 SQL + 回滚 + `M2.5-agent-models-rag-contract.md` | `976324b` | GO（5 PASS + 迁移回滚实测） | **已完成并验收** | 支撑 `T-018`～`T-024` | `req §3, §12` |
| **T-018** | 多模型抽象与密钥托管 | M2.5 多模型 | 统一模型管理、能力声明与 AES-GCM 托管 | 实现 `ModelManagementService`、`OpenAICompatProvider` 等 | `681cdf0` | GO（6/6 PASS） | **已完成并验收** | 接 `T-019`/`T-023` | `req §3.2` |
| **T-019** | 智能路由/降级与用量统计 | M2.5 多模型 | 场景路由、受限降级与 Token 审计 | 实现 `ModelRoutingService` 与 `model_usage_logs` | `d8fcc06` | GO（4/4 PASS） | **已完成并验收** | 接 `T-021`/`T-023`/`T-024` | `req §3.2` |
| **T-020** | 知识库与Qdrant+BM25检索 | M2.5 知识库 | 知识库管理、安全解析与混合检索 | 实现 `KnowledgeController`、`ai-service/app/rag/` | `229d3cb` | GO（8/8 PASS） | **已完成并验收** | 后续按需增强 ONNX/`pdfplumber` | `req §3.1` |
| **T-021** | Agent核心/DAG与工具安全 | M2.5 Agent | DAG 规划控制面与统一工具安全治理 | 实现 `AgentTaskService`、`planner.py`、11 工具 | `12d512e` | GO（`pytest` 51 / `mvn` 34） | **已完成并验收** | 接 `T-022`/`T-024` | `req §3.1, §13` |
| **T-022** | 多Agent调度与分层记忆 | M2.5 多Agent | 动态调度、`layered_memories` 与跨端契约 | 实现 `scheduler.py`、`memory_context.py` | `ec78eda`（22文件） | GO（`pytest` 60 / `mvn` 38 + 联调） | **已完成并验收** | 接 `T-023`/`T-024` | `req §3.1` |
| **T-023** | M2.5 Web前端与E2E | M2.5 前端 | 模型管理、知识库检索调试、统一对话/DAG/审批/引用 | 交付 `web/src/` 13 文件并完成 Browser E2E | `dee77b7`（13文件） | GO（7/7 + Browser E2E） | **已完成并验收** | 6 项回归转入 `T-024` | `req §2.1, §3` |
| **T-024** | M2.5集成回归与总验收 | M2.5 整体验收 | 全链路回归、成本归属修复与 Browser 补测 | 修复敏感动作提示、重试次数、跳过PENDING日志、`coordinator_summary` 成本归属与 `UNKNOWN` 展示 | `4469a16`（9文件） | `pytest` 62、`mvn` 40、`tsc/build` PASS、Browser E2E & `@verifier` GO；**注：仓库尚缺独立 `T-024` 学习文档** | **已完成并验收**（补同步台账后正式收口） | M2.5 收口基线 | `req §3, §13` |
| **T-025** | 分层上下文与无损归档 | 上下文治理 | 建设 L0/L1/L2/L3 上下文分层与无损归档 | 落地 `docs/context/` 与 `archive/` 3 份归档 | `7b2a73e`、`09c6e6f` | 11/11 PASS（路径 B 追认 GO） | **已完成并验收** | 本轮同步更新热态基线 | 研发治理 |
| **T-026** | 交接技能与Brief模板 | 上下文治理 | 规范最小 Brief 与 60 行/4 KB 回传约束 | 落地 `context-hygiene.md` 与 `jarvis-context-handoff` 等 5 个 Skills | `7b2a73e`、`09c6e6f` | 11/11 PASS（路径 B 追认 GO） | **已完成并验收** | 持续生效 | 研发治理 |
| **T-027** | 生命周期Hooks与预算脚本 | 上下文治理 | 项目级 Hooks 与 Token/调用预算监控脚本 | **未实施**（未创建 `.agents/hooks*`） | — | — | **暂缓** | 并入后续上下文/成本治理阶段 | 研发治理 |
| **T-028** | 新窗口冷启动预算实测 | 上下文治理 | 实测新会话 25k–45k Token 启动开销与跨聊天恢复 | **未实施** | — | — | **暂缓** | 依赖 `T-027` 与批准后执行 | 研发治理 |
| **A1–A14** | 阶段一功能与学习验收项 | M1 收尾 | M1 认证、SSE、工具、拦截与学习闭环验证 | 完成代码修复与 9 篇学习沉淀 | `5f1b2eb`、`d5a03e0` | A1-A13 全 PASS；A14 学习归档 | **已完成并验收** | 纳入 M1 基线 | `req §3, §13` |
| **桌面控制台** | Windows桌面控制台与快捷方式 | 工程部署 | 一键启停三端服务与桌面快捷方式 | `deploy/jarvis-console.ps1` 等 5 文件 | `ca41bba` | 已合入 `master` | **已完成并验收** | 持续支撑本地联调 | `req §14` |

### 2.1 历史任务与追踪项统计口径汇总（共 45 项）

> **计数口径说明**：**`T-013` 的 3 个子任务（`T-013-P1`、`T-013-P2`、`T-013-P3`）单独计数**；`A1–A14` 在明细表中合并 1 行展示，但在统计口径中按 **14 个独立验收项**计数。明细表共 32 行，对应 **45 项**历史追踪项。

| 分类 | 总数 | 已完成并验收 | 已实现但未完整验收 | 未开始（预留） | 暂缓 | 其余 5 态（开发中/已批待执/待验证/待批准/已取消） |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| **T 系列任务**（`T-001`～`T-012`、`T-013-P1/P2/P3`、`T-014`～`T-028`） | **30** | **24**（`T-001`～`T-012` 12 项 + `T-013-P1/P2` 2 项 + `T-017`～`T-026` 10 项） | **1**（`T-013-P3`） | **3**（`T-014`、`T-015`、`T-016`） | **2**（`T-027`、`T-028`） | **0** |
| **非 T 系列追踪项**（`A1–A14` 14 项 + `桌面控制台` 1 项） | **15** | **15** | **0** | **0** | **0** | **0** |
| **全部历史追踪项合计** | **45** | **39** | **1** | **3** | **2** | **0** |

---

## 3. T-025 至 T-028 专项审计结果

| 任务 | 原始设计目标 | 实际落地现状与机制 | 与运行态 Memory / KB / Conversation 的关系 | 差异与后续建议 |
| --- | --- | --- | --- | --- |
| **T-025** | L0–L3 热冷分层 + T-001~T-022 无损归档 | 已落地 `docs/context/{CURRENT_STATE,ACTIVE_DECISIONS,CONTEXT_INDEX}.md` 及 `archive/` 3 份归档 | **双记忆域硬隔离**：仅治理研发会话文档上下文，不触碰 `layered_memories`、`knowledge_bases`、`chat_messages` | `CURRENT_STATE.md` 此前滞后在 `09c6e6f`，本轮已同步至 `4469a16` 并增设 `docs/product/` 索引 |
| **T-026** | 固化最小 Brief 与 60 行/4 KB 回传约束 | 已落地 `.agents/rules/context-hygiene.md`、`jarvis-context-handoff` 与其余 4 个 Skills | 同上，仅规范多 Agent 研发调度，与产品 Agent 工具链路独立 | 已在 T-024 及本轮审计子代理中实际运行验证有效 |
| **T-027** | 生命周期 Hooks 与 Token/调用预算限制脚本 | **暂缓**，仓库不存在 `.agents/hooks*` 或预算脚本；**未自动启动** | **严格继承既有成果**：直接继承现有 `model_usage_logs` 表与 `ModelRoutingService`/`AgentTaskService` Token/成本统计体系，在其上增量增加预算阈值、熔断与生命周期 Hooks，**不重建独立用量统计系统** | 保留编号与原始定义，继续保持暂缓状态，待批后并入 `P-M4` |
| **T-028** | 跨聊天上下文恢复与 25k–45k Token 冷启动实测 | **暂缓**，尚未执行新窗口冷启动实测；**未自动启动** | **严格继承既有成果**：继承 `T-025` 上下文冷热分离、`T-026` 读取与交接 Skill，以及现有会话、记忆（`layered_memories`/`memory_items`）、知识库与任务状态，**不重复建设独立记忆系统** | 保留编号与原始定义，继续保持暂缓状态，待批后并入 `P-M4` |

---

## 4. 代码资产与 Mock / 真实能力边界盘点

| 模块 | 已落地真实资产（代码 / 接口 / DB 表） | Mock / 降级占位情况 | 尚未接通的真实能力 |
| --- | --- | --- | --- |
| **Auth** | `AuthController`（`/api/auth/{register,login,me,ws-ticket}`）、`users`、`AuthGate.tsx` | 无 Mock | 基础认证已闭环 |
| **Chat** | `ChatController`（`/api/chat`, `/api/chat/stream`, `/api/conversations/**`）、`conversations`/`chat_messages`、`ChatWorkflowPage.tsx` | 无真实 Key 时自动回退 `MockProvider` | 流式对话与持久态已闭环 |
| **Models & Routing** | `ModelController`（`/api/models/{providers,routing,usage}`）、`model_providers`/`model_routing_policies`/`model_usage_logs`、`OpenAICompatProvider`、`ModelsPage.tsx` | `MockProvider`（`jarvis-mock-v1`）作显式/无 Key 兜底 | 多模态视觉输入链路（`supports_vision` 仅元数据入库）；按预算/配额自动熔断降级 |
| **RAG** | `KnowledgeController`（`/api/knowledge/**`）、`knowledge_bases`/`knowledge_documents`/`knowledge_chunks`、`ai-service/app/rag/`（Qdrant 本地 + BM25 + `pypdf` + `python-docx`）、`KnowledgePage.tsx` | 默认 `LocalHybridEmbeddingProvider` 为离线确定性哈希向量；`OnnxEmbeddingProvider` 仅文档提及 | 本地 ONNX 语义向量、`pdfplumber` 复杂表格增强、多进程独立 Qdrant 容器模式 |
| **Memory** | `WorkspaceController`（`/api/memories*`）、`LayeredMemoryController`（`/api/memories/layered*`）、`memory_items`/`layered_memories`、`memory_context.py` | 无 Mock | 记忆生命周期自动过期清理与向量语义检索 |
| **Agent** | `AgentTaskController`（`/api/agent/tasks/**`）、`ToolConfigController`（`/api/tools/**`）、`agent_tasks`/`agent_task_steps`/`agent_tool_configs`、`planner.py`/`scheduler.py`/`tools/registry.py`（11 工具）、`AgentDagPanel.tsx` | 无真实 Key 时规则规划与 `mock` 响应 | 真实外部工具仅天气/网页搜索/网页抓取，尚无智能家居工具、本地文件/OS 自动化工具 |
| **Voice** | `VoiceHandshakeInterceptor` + `JdkUpstreamVoiceConnector`（`/api/voice/ws`）、`ai-service` `/v1/voice/ws`、`FasterWhisperAsrProvider` + `EdgeTtsProvider` | `MockAsrProvider`/`MockTtsProvider` 作兜底 | **`web/` 前端零 Voice UI 接入（`T-014`）**；本地 ASR `model.bin` 下载阻塞；离线 TTS 备选 |
| **Smart Home** | 无 | **全栈未实现**（无 DB 表、无后端/AI/前端代码） | Home Assistant / 虚拟 IoT / Zigbee / Thread / Wi-Fi / 红外 / Matter / 电力 / 安防画面 |
| **Desktop & Pet** | 仅本地运维脚本 `deploy/jarvis-console.ps1` 等 | 无桌面端壳、无小狗伙伴 | Windows 桌面应用框架（`T-015`）与真实小狗伙伴（`T-016`，缺照片素材） |
| **Todo & Audit** | `WorkspaceController`（`/api/todos*`, `/api/audit-logs`, `/api/actions/pending`, `/resolve`）、`todo_items`/`audit_logs`/`pending_actions`、`ConfirmDialog.tsx` | 无 Mock | 定时提醒主动推送；高危操作二次认证（密码/MFA） |
| **Deploy** | `deploy/{start-dev,stop-dev,jarvis-console,console-lib,create-desktop-shortcut}.ps1` | 仅 Windows 本地开发环境 | Mini PC 生产 Docker Compose、反向代理、备份与更新机制 |

---

## 5. 开源项目连续性审计（继承 `docs/open-source-project-reference-list.md`）

| 开源项目 | 原始调研结论 | License / 依赖 / 兼容性 | 当前状态 | 连续性建议 |
| --- | --- | --- | --- | --- |
| `faster-whisper` (`1.2.1`) | 采用（含 Silero VAD，零 torch） | MIT；`ctranslate2`/`onnxruntime`；Win+Py3.12 CPU `int8` | **已集成**（隔离文件） | 继续适用，需在 `P-M3B` 解决 `model.bin` 镜像/离线缓存问题 |
| `edge-tts` (`7.4.2`) | 采用为隔离可选 TTS（禁作强依赖） | LGPLv3；`aiohttp`；需联网 | **已集成**（隔离文件） | 继续适用，建议 `P-M3B` 补充本地离线 TTS（如 Piper/Kokoro）作为降级备选 |
| `qdrant-client` (`1.20.0`) | 采用（嵌入式本地路径模式） | Apache-2.0；零 torch；Win 单进程锁 | **已集成** | 单机开发适用；生产多进程或 Mini PC 容器化需切 Qdrant 服务模式 |
| `ChromaDB` (`1.5.9`) | 仅作可插拔备选 | Apache-2.0；传递依赖重 | 未集成 | 维持不默认引入 |
| `Milvus Lite` | 不采用 | Apache-2.0；强依赖 `faiss-cpu`/`pyarrow` | 未集成 | 维持不采用 |
| `pgvector` | 不采用（避免双库割裂） | PostgreSQL License | 未集成 | 主库为 MySQL 8.4，维持不采用 |
| `pypdf` (`7.3.1`) | 采用 | BSD-3-Clause；纯 Python | **已集成** | 继续适用 |
| `python-docx` (`1.2.0`) | 采用 | MIT；纯 Python + `lxml` | **已集成** | 继续适用 |
| `pdfplumber` (`0.11.11`) | 可选增强 | MIT；`pdfminer.six` 曾超时 | 未集成 | `P-M4` 若遇复杂表格 PDF 需求可按需重评引入 |
| `PyMuPDF (fitz)` | 明确规避 | GNU AGPLv3 / 商业双许可 | 未集成 | 合规红线不变，继续规避 |
| `Okapi BM25` | 纯 Python 自研融合检索 | 无外部依赖 | **已集成** | 继续适用 |
| `LangGraph / Pydantic-AI` | 参考思想，自研轻量 `asyncio` DAG | MIT（未引入） | **已落地原生 DAG** | 当前闭环稳定，暂无需引入重框架 |
| `LiteLLM Proxy` | 扩展原生 `ModelProvider`，不引入 | 核心 MIT / 企业付费 | **已落地原生多模型路由** | 继续适用，节省内存并保留完整控制权 |
| *待补充评估项* | Home Assistant / Tauri 2 / Whisper 离线包 / 离线 TTS | 需在对应阶段准入前专项审查 License 与本地兼容 | 尚未在清单立项 | 分别纳入 `P-M3A`、`P-M3B`、`P-M3C` 的前置开源评估门禁 |

---

## 6. 既有 Git Worktree 保护清单

根据连续性保护红线，以下历史 worktree 保持原状、严禁擅自删除：
1. `D:/project-jarvis` -> `4469a16 [master]`（主工作区）
2. `.../worktrees/ea578425.../subagent-BE-Exec-jarvis-backend-executor-dd62702b` -> `12d512e`
3. `.../worktrees/ea578425.../subagent-T-022-AI-Scheduler---Memory-Executor-jarvis-ai-executor-58ed8aaf` -> `12d512e`
