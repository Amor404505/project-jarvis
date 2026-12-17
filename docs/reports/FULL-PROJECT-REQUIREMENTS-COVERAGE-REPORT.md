# Project JARVIS｜全项目需求覆盖与真实可用性审计报告（FULL-PROJECT-REQUIREMENTS-COVERAGE-REPORT）

> **审计日期**：2026-12-17  
> **审计基线**：`master` 分支 `HEAD = 4469a16` + 当前工作区 P0/P2/P3 交付代码  
> **审计铁律**：严禁将设计文档、接口预留、Mock 模拟、仅后端实现或仅 UI 占位混同为“已完成”。全量功能统一按 **9 态定义** 严格定级。

---

## 1. 审计状态定义与统计口径

| 状态 | 严格定义 |
|---|---|
| `DONE` | 已实现（前后端+持久化打通）并有测试/构建证据 |
| `PARTIAL` | 已实现部分功能，但存在明确功能缺口或缺陷 |
| `BACKEND_ONLY` | 只有后端/AI 服务能力，没有可用前端交互入口 |
| `UI_ONLY` | 只有前端页面或占位展示，没有真实业务逻辑 |
| `MOCK` | 仅模拟/仿真实现（如虚拟 IoT 沙盒） |
| `RESERVED` | 只有接口/字段预留或预留架构 |
| `NOT_STARTED` | 尚未开发 |
| `BLOCKED` | 等待素材、真实硬件设备、外部网络条件或用户审批 |
| `DEFERRED` | 明确暂缓 |

### 全项目完成率统计汇总（共 97 项产品功能子项）

> **模块口径说明**：`docs/historical-requirements-inheritance.md` 曾将 M05 记为插件/工具、M06 记为记忆/知识库；本报告严格按本次正式审计要求的 **M01–M15** 编号口径执行（M05=多模型和知识库、M06=插件和工具系统）。另 `T-025`/`T-026`/`T-028` 属于研发团队上下文治理域（与运行态记忆硬隔离），在第 5 节单列统计，不混淆进 97 项产品功能。

| 统计口径 | 计算方式 | 数量 / 总数 | 占比 | 说明 |
|---|---|---:|---:|---|
| **严格真实完成率（`DONE`）** | `DONE` 子项数 / 97 | **30 / 97** | **30.9%** | 仅计算前后端真实打通、无需 Mock 即可使用的完整功能 |
| **广义开发推进率** | (`DONE` + `PARTIAL` + `BACKEND_ONLY` + `MOCK`) / 97 | **61 / 97** | **62.9%** | 含部分完成、纯后端基座（如语音 WS）与虚拟 IoT 沙盒 |
| **未实现/预留/阻塞/暂缓** | (`RESERVED` + `NOT_STARTED` + `BLOCKED` + `DEFERRED`) / 97 | **36 / 97** | **37.1%** | 包含 Web 语音、桌面小狗、多端 App、儿童教育、日程、运维发布等 |

**九态分布明细**：`DONE = 30`（30.9%）、`PARTIAL = 25`（25.8%）、`BACKEND_ONLY = 3`（3.1%）、`UI_ONLY = 0`（0.0%）、`MOCK = 3`（3.1%）、`RESERVED = 2`（2.1%）、`NOT_STARTED = 30`（30.9%）、`BLOCKED = 3`（3.1%）、`DEFERRED = 1`（1.0%）。

---

## 2. M01–M15 全模块需求覆盖矩阵

### M01：AI 基础对话（6 项｜`DONE: 6`）
| 子功能 | 状态 | 代码与证据摘要 |
|---|---|---|
| 多轮对话 | `DONE` | `ChatService.java` 拼接最近 20 条历史消息持久化 MySQL `chat_messages`（`mvn test` PASS） |
| 会话管理 | `DONE` | `ChatController.java` 会话列表、历史加载、删除与新建（M1/M2.5 E2E PASS） |
| 上下文管理 | `DONE` | 注入 `todos`、`memory_items`、`layered_memories` 四层记忆、知识库与 `smart_home_summary` |
| 模型调用 | `DONE` | `AiClientService.java` -> `ai-service/app/orchestrator.py` 统一调度，无 Key 时安全兜底 `MockProvider` |
| 异常恢复 | `DONE` | `AiErrorMessageResolver.java` 中文错误映射 + `AgentTaskController` 执行/暂停/恢复/取消/重试 + F5 恢复 |
| 流式输出 | `DONE` | `ChatController.streamChat` SSE 流式透传 `delta`/`tool`/`done`/`error` |

### M02：模型管理（8 项｜`DONE: 5, PARTIAL: 2, DEFERRED: 1`）
| 子功能 | 状态 | 代码与证据摘要 |
|---|---|---|
| DeepSeek 接入 | `DONE` | `OpenAICompatProvider` + `ModelsPage.tsx` 预设支持 DeepSeek，无 Key 时由 `MockProvider` 兜底 |
| 多模型适配 | `PARTIAL` | 支持 OpenAI 兼容协议与环境变量通道，但本地 Ollama 实测（`T-034`）与视觉图像输入链路未接通 |
| 模型切换 | `DONE` | 支持默认模型切换、单次对话指定模型与场景路由策略（`ModelRoutingService.java`） |
| 模型配置 | `DONE` | `ModelController` + `ModelsPage.tsx` 完整 CRUD 与一键测活（区分 `OK`/`AUTH_FAILED`/`UNREACHABLE`） |
| API Key 安全 | `DONE` | `ApiKeyCryptoService.java` AES-256-GCM 加密入库，编辑不回显，脱敏展示 |
| Token 使用统计 | `PARTIAL` | `model_usage_logs` 真实落库 Token/耗时/成功率（含 `T-024` 成本归属修复），但价格估算存浏览器 `localStorage` 且缺预算上限熔断 |
| 模型调用日志 | `DONE` | `ModelUsageLogEntity` 记录每次调用模型、路由原因、状态与错误摘要 |
| 预算阈值与熔断（`T-027`） | `DEFERRED` | 明确暂缓（未建 `.agents/hooks*` 与服务端熔断逻辑），待批后继承 `model_usage_logs` 实施 |

### M03：语音交互（8 项｜`BACKEND_ONLY: 3, BLOCKED: 1, NOT_STARTED: 4`）
| 子功能 | 状态 | 代码与证据摘要 |
|---|---|---|
| Web 麦克风输入（`T-014`） | `NOT_STARTED` | `web/src/` 搜索无任何麦克风/`vad-web`/`ws-ticket` 代码，Web 页面无可用语音输入 |
| 中文语音识别 | `BLOCKED` | `FasterWhisperAsrProvider` 代码已写（`faster_whisper_asr.py`），但 `Systran/faster-whisper-small` `model.bin` 因 HF 访问阻断，默认回退 `MockAsrProvider` |
| ASR 引擎与 WS 网关 | `BACKEND_ONLY` | `VoiceHandshakeInterceptor` + `JdkUpstreamVoiceConnector`（`/api/voice/ws`）与 `ai-service` `/v1/voice/ws` 已通过 `VoiceGatewayTests`(6) 与 `test_voice_ws.py` |
| TTS 语音合成 | `BACKEND_ONLY` | `EdgeTtsProvider`（`edge-tts` MP3 24kHz `tts_segment` 分段）在 `T-013-P2` 实测通过；缺离线本地 TTS（Piper） |
| 连续语音对话 | `NOT_STARTED` | 服务端协议支持多轮 `VoiceContext`，但前端无连续监听与自动播放队列 |
| 语音打断 | `BACKEND_ONLY` | 协议与 `edge_tts_provider.py` 支持 `interrupt` 取消信号，但无前端播放中断控制 |
| 语音和文字切换 | `NOT_STARTED` | 前端无语音开关与文字/语音切换入口 |
| 语音状态提示 | `NOT_STARTED` | 前端无录音/VAD/识别/思考/播报状态指示 UI |

### M04：Agent 核心（7 项｜`DONE: 5, PARTIAL: 2`）
| 子功能 | 状态 | 代码与证据摘要 |
|---|---|---|
| Agent 注册 | `PARTIAL` | `scheduler.py` 静态内置 5 角色（`PLANNER`/`RESEARCHER`/`EXECUTOR`/`VERIFIER`/`COORDINATOR`），缺动态注册智能家居/教育等专职领域 Agent |
| Agent 调度 | `DONE` | `AgentTaskService.java` + `scheduler.py` 异步 DAG 调度、并发限制与工具冲突串行锁 |
| 任务拆解 | `DONE` | `planner.py` FAST/DAG 意图路由与多步骤依赖拆解 |
| 工具调用 | `DONE` | 15 个注册工具（含 4 个智能家居工具）通过 `execute_tool` 调度 |
| 执行结果 | `DONE` | `AgentDagPanel.tsx` 实时展示步骤状态、耗时、摘要与产物 |
| 异常处理 | `DONE` | `LoopGuard`、`max_retries` 预算控制、超时中断与单步重试 |
| Agent 协作 | `PARTIAL` | 支持多角色并行研究+协调器汇总，但领域分工与跨家庭场景专职协作待扩展 |

### M05：多模型和知识库（4 项｜`DONE: 2, RESERVED: 1, NOT_STARTED: 1`）
| 子功能 | 状态 | 代码与证据摘要 |
|---|---|---|
| 多模型统一抽象与场景路由 | `DONE` | 同 M02 统一接入/路由/降级闭环 |
| 混合检索知识库底座 | `DONE` | `KnowledgeController` + `ai-service/app/rag/`（Qdrant Local + BM25 + `<untrusted_knowledge_context>` 隔离 + 引用角标） |
| 本地模型与视觉能力扩展位 | `RESERVED` | `ModelProviderEntity` 预留 `supports_vision` 与 `ollama` 预设，未做真实端到端实测 |
| 语义向量模型与复杂表格解析 | `NOT_STARTED` | 当前默认使用确定性哈希向量替代（非真语义向量），`OnnxEmbeddingProvider` 与 `pdfplumber` 未实现 |

### M06：插件和工具系统（5 项｜`DONE: 3, PARTIAL: 2`）
| 子功能 | 状态 | 代码与证据摘要 |
|---|---|---|
| 插件注册 | `PARTIAL` | `ToolConfigService.java` + `registry.py` 管理 15 个内置工具，但无外部插件动态发现/热插拔注册中心 |
| 工具发现 | `DONE` | `buildRuntimeToolConfigs()` 自动下发启用工具清单给 AI 服务 |
| 参数校验 | `PARTIAL` | 具备基础类型与 SSRF/AST/敏感关键字校验，但缺乏统一严格 JSON Schema 校验中间件 |
| 权限隔离 | `PARTIAL` | 仅配置修改限 `ADMIN`，尚无按 `MEMBER`/`CHILD` 角色限制可用工具白名单 |
| 执行日志 | `DONE` | 工具调用全量记录于 `audit_logs` 与 `chat_messages.tool_calls_json` |

### M07：智能家居（8 项｜`DONE: 1, MOCK: 3, PARTIAL: 3, RESERVED: 1`）
| 子功能 | 状态 | 代码与证据摘要 |
|---|---|---|
| 房间与设备统一抽象模型 | `DONE` | `V20261217_01` 6 张表 + `SmartHomeAdapter` 接口落地 |
| 虚拟设备控制（灯/空调/窗帘/风扇/电视等） | `MOCK` | `VirtualIoTAdapter` 完整仿真 11 房/26 设备状态与功率；无真实硬件 |
| 场景管理与电竞房模式（`esports_mode`） | `MOCK` | 8 个预设场景可执行（测试 `executedCount=4`），均作用在虚拟设备上 |
| 能源聚合估算与操作日志 | `MOCK` | `smart_home_state_logs` 真实落库，功率与日耗电基于虚拟规则估算 |
| AI Agent 智能家居工具 | `PARTIAL` | 4 个工具在文本对话与单测通过（4/4），但语音入口 `loadVoiceContext` 尚未注入家居摘要 |
| Home Assistant 适配器 | `PARTIAL` | REST 控制/探测/手动同步 + AES-GCM Token 加密已实现，**缺 WebSocket 实时订阅与自动重连，且无真实 HA 实例联调** |
| 敏感设备审批（门锁/总闸） | `PARTIAL` | 已拦截生成 `PendingAction`，但存在 **高危越权缺陷 `P2-C1`**（`MEMBER` 可自批）、无过期保护（`P2-M1`）、并发防重与异常吞没（`P2-M2`）及离线可控制缺陷（`P2-M3`） |
| 摄像头接口与隐私状态 | `RESERVED` | 仅展示 `PREVIEW_RESERVED` 占位与隐私开关，无真实 RTSP/go2rtc/Frigate 视频流 |

### M08：3D 家庭数字孪生（6 项｜`DONE: 3, PARTIAL: 2, BLOCKED: 1`）
| 子功能 | 状态 | 代码与证据摘要 |
|---|---|---|
| 3D 渲染引擎与强解耦架构 | `DONE` | `web/src/home3d/`（7 模块）零业务/HA 耦合，11 房间 + 5 视觉风格 + 镜头聚焦 + 室内第一视角 |
| 3D 点击控制与实时状态联动 | `DONE` | 点击模型/`h3d-pin` 打开抽屉控制并接收 SSE 同步 |
| 示例户型明确标识 | `DONE` | 数据库 `isSample=true`，界面明确提示“示例户型（基于 `docs/test.jpg`）· 非真实房屋” |
| 户型上传与校验 | `PARTIAL` | 支持后缀校验与路径清洗，但缺 Magic-Byte 文件头校验，且 `.pdf` 无法通过 `TextureLoader` 叠加到 3D 地面（`P3-M1`） |
| 尺寸校准功能 | `PARTIAL` | 表单可保存新版本号，但未更新 `layout` 尺寸也未调用 `engine.loadFloorPlan` 重绘 3D 尺度（`P3-M2`） |
| 真实房屋 1:1 建模与视觉迭代（`T-042`） | `BLOCKED` | 等待用户提供真实房屋户型图、装修点位与参考素材 |

### M09：桌面小狗宠物（8 项｜`NOT_STARTED: 7, BLOCKED: 1`）
> **严格独立声明**：桌面悬浮小狗（`T-051`/`T-016`）与摄像头宠物视觉识别（`T-043`）为**两个完全独立的模块**，互不混淆。

| 子功能 | 状态 | 代码与证据摘要 |
|---|---|---|
| 桌面悬浮宠物框架 | `NOT_STARTED` | 仓库无 `desktop/` 目录，预留 `T-015`/`T-051` |
| 真实小狗形象还原（`T-016`） | `BLOCKED` | 等待用户提供真实小狗照片（严禁拟人/穿衣） |
| 趴/坐/站等自然动作状态机 | `NOT_STARTED` | 尚未开发 |
| JARVIS 状态反馈 | `NOT_STARTED` | 尚未开发 |
| 键鼠活动与前台应用感知 | `NOT_STARTED` | 尚未开发（严禁记录按键文字/密码） |
| 位置、大小、显示与隐藏 | `NOT_STARTED` | 尚未开发 |
| 开机启动 | `NOT_STARTED` | 尚未开发 |
| 摄像头宠物视觉识别（独立模块 `T-043`） | `NOT_STARTED` | 尚未开发（依赖 ONNX Runtime 与真实摄像头） |

### M10：儿童教育（7 项｜`NOT_STARTED: 7`）
| 子功能 | 状态 | 代码与证据摘要 |
|---|---|---|
| 年级和年龄体系 / 练习题 / 自动批改 / 错题本 / 学习记录 / 家长管理 / 儿童权限隔离 | `NOT_STARTED` | 后端检索 `CHILD`/`education` 为 0 命中；全模块尚未开发（`T-035`/`T-044`） |

### M11：家庭管理（5 项｜`DONE: 1, PARTIAL: 1, NOT_STARTED: 3`）
| 子功能 | 状态 | 代码与证据摘要 |
|---|---|---|
| 待办事项 | `DONE` | `todo_items` + `WorkspaceController` + 前端管理与 Agent 创建/读取可用 |
| 家庭成员基础体系 | `PARTIAL` | 仅有 `users`（`ADMIN`/`MEMBER`），无家庭群组、成员关系档案与 `CHILD` 角色 |
| 家庭日程 / 定时提醒 / 主动通知 | `NOT_STARTED` | 无日程表、定时任务调度器与消息推送渠道（`T-036`/`T-045`） |

### M12：文件和知识库（5 项｜`DONE: 3, PARTIAL: 2`）
| 子功能 | 状态 | 代码与证据摘要 |
|---|---|---|
| 文件上传（TXT/MD/PDF/DOCX） | `DONE` | `KnowledgeController` + `KnowledgePage.tsx` 上传与安全路径持久化 |
| 文件解析与表格增强 | `PARTIAL` | `pypdf`/`python-docx` 可用；复杂 PDF 表格（`pdfplumber`）及文档分类/在线预览未做 |
| 文档检索 | `DONE` | BM25 + 过滤检索可用（`test_rag_hybrid.py` PASS） |
| 语义搜索 | `PARTIAL` | 已接入 Qdrant Local 存储与混合评分框架，但默认嵌入为离线哈希词向量，未接真语义模型 |
| 知识问答 | `DONE` | 对话绑定知识库后自动触发 `search_knowledge` 并返回带来源角标回答 |

### M13：多端客户端（7 项｜`PARTIAL: 3, NOT_STARTED: 4`）
| 子功能 | 状态 | 代码与证据摘要 |
|---|---|---|
| Web 控制台 | `PARTIAL` | 对话/DAG/模型/知识库/智能家居/3D 已可用，**但缺少 Web 语音输入交互（`T-014`）** |
| Windows 桌面端（`T-015`） | `NOT_STARTED` | 仅有运维启停脚本 `deploy/*.ps1`，无桌面客户端工程（`desktop/` 不存在） |
| Android App（`T-037`） | `NOT_STARTED` | 仓库无移动端工程与 APK 构建流水线 |
| iOS App（`T-037`） | `NOT_STARTED` | 仓库无 iOS/Xcode 工程 |
| 玄关中控屏（`T-047`） | `NOT_STARTED` | 尚无中控屏专用低延迟大按钮触摸视图 |
| 多端统一登录 | `PARTIAL` | 后端 JWT 可被多端调用，但缺少 Refresh Token 与多端会话/设备管理界面 |
| 多端数据同步 | `PARTIAL` | MySQL 集中持久态 + 家居 SSE 推送已通；缺对话/任务跨端实时增量推送 |

### M14：权限与安全（5 项｜`DONE: 1, PARTIAL: 4`）
| 子功能 | 状态 | 代码与证据摘要 |
|---|---|---|
| 角色体系 | `PARTIAL` | 仅 `ADMIN`/`MEMBER`（首用户自动 `ADMIN`），缺少 `CHILD` 与细粒度家庭角色 |
| 权限拦截 | `PARTIAL` | 路由/配置/HA 管理受 `ADMIN` 保护，但缺少设备级与工具级权限矩阵 |
| 敏感操作审批 | `PARTIAL` | 已建立 `PendingAction` 流程，但存在 **`P2-C1`（`MEMBER` 可自批门锁/总闸）**、无过期保护与并发防重问题 |
| 数据隔离 | `PARTIAL` | 对话/待办/记忆/KB 按 `user_id` 隔离；智能家居为全局共享，尚未引入多家庭 `family_id` 隔离 |
| 审计日志 | `DONE` | `audit_logs` 与 `smart_home_state_logs` 记录关键操作与风险等级 |

### M15：部署与运维（8 项｜`PARTIAL: 4, NOT_STARTED: 4`）
| 子功能 | 状态 | 代码与证据摘要 |
|---|---|---|
| Windows 电脑部署 | `PARTIAL` | 具备开发态一键启停脚本 `deploy/start-dev.ps1`，缺生产运行态隔离部署（`D:\jarvis-server-runtime\`） |
| 服务自动启动 | `NOT_STARTED` | 无 NSSM / Windows 服务 / 任务计划开机自启与电源防休眠配置 |
| 数据库备份 | `NOT_STARTED` | 无定期 `mysqldump` 与 `data/` 自动快照及保留策略脚本 |
| 日志管理 | `PARTIAL` | 开发脚本重定向输出到 `logs/*.log`，缺日志大小轮转与归档清理 |
| 服务健康检查与自愈 | `PARTIAL` | 具备 `/api/health` 与 `/health` 端点，但无后台看门狗巡检与异常自动重启 |
| 升级与回滚 | `PARTIAL` | 仅保留手工 SQL 回滚脚本，缺原子发布目录、Flyway 迁库与升级失败自动回滚 |
| 版本管理 | `NOT_STARTED` | 无多端统一 Release Manifest 与版本兼容控制 |
| 容器化与安全远程访问 | `NOT_STARTED` | 仓库无 `Dockerfile`/`docker-compose.yml` 与 Caddy/隧道部署配置 |

---

## 3. 核心能力可用性清单一览（诚实对照）

### 3.1 当前真正可使用的功能清单
1. **Web 账号认证与权限基础**：注册/登录（JWT）、首个用户 `ADMIN`、后续 `MEMBER`、审计日志查看。
2. **Web 多轮 AI 对话与 DAG Agent 工作流**：文字对话、SSE 流式输出、FAST/DAG 任务拆解、暂停/恢复/取消/重试、待办与长期记忆管理、联网搜索/网页读取/天气/计算工具。
3. **多模型管理与路由中心**：DeepSeek / OpenAI 兼容模型增删改查、AES-256-GCM 加密托管 API Key、一键测活、场景路由与受限降级、Token 用量统计。
4. **个人/家庭知识库问答**：TXT/MD/PDF/DOCX 上传、解析、切片、Qdrant Local + BM25 混合检索与来源引用角标。
5. **Web 智能家居虚拟控制台**：11 房间 26 台虚拟设备模拟控制、8 套预设场景（含电竞房模式）、能源功耗汇总与变更日志、HA 配置管理（AES-GCM Token 加密托管）。
6. **Web 3D 家庭数字孪生**：基于 `docs/test.jpg` 示例户型的 11 房 3D 场景、5 套风格热切换、房间镜头聚焦与室内第一视角、点击 3D 设备/悬浮标控制、SSE 同步。
7. **Windows 本地开发控制台**：`deploy/jarvis-console.ps1` 一键启停开发三端服务。

### 3.2 当前尚未完成 / 存在关键缺口的功能清单
1. **Web 语音输入与连续对话**（`T-014` 未启动，本地 ASR `model.bin` `BLOCKED`）：页面无麦克风按钮与语音播报，仅有后端 WS 网关与引擎骨架。
2. **桌面小狗宠物**（`T-015`/`T-051` 未开发，`T-016` 待真实小狗照片）：尚无桌面悬浮窗口与小狗动作状态机。
3. **多端客户端**（`T-015`/`T-037`/`T-047` 未开发）：Windows EXE、Android APK、iOS App、玄关中控屏均未开工。
4. **家庭高频扩展功能**（`NOT_STARTED`）：儿童教育（M10）、家庭日程与主动提醒（M11）、摄像头宠物视觉（`T-043`）、真实摄像头 RTSP 流、真实 HA 硬件与 WebSocket 实时订阅。
5. **生产级家庭服务器运维与发布体系**（M15 未闭环）：Win10 生产隔离部署、开机自启、自动备份、自愈巡检、Docker/Mini PC 迁移包、客户端自动更新。
6. **本轮验收新暴露的 P2/P3 缺陷**（`T-049`/`T-050` 待修）：`MEMBER` 越权自批门锁/总闸、审批缺少过期与防并发竞态、离线设备未拒控、3D 校准未生效重绘与 PDF 叠加不兼容。

---

## 4. 关键缺失模块专项分析与补齐方案

### 4.1 语音输入缺失情况与补齐方案（M03）
- **现状分析**：后端网关（`/api/voice/ws` + 一次性 `ws-ticket`）、`ai-service`（`/v1/voice/ws`、`FasterWhisperAsrProvider`、`EdgeTtsProvider`）与协议测试已通；**但存在三处断链**：① `web/src/` 前端**零语音 UI**（未立项 `T-014`）；② `faster-whisper-small` `model.bin` 因 Hugging Face 访问受阻仍 `BLOCKED`，生产启动会退回 `MockAsrProvider`；③ `ChatService.loadVoiceContext` 尚未注入 `smart_home_summary`，且无离线本地 TTS 备选。
- **补齐方案（纳入 M3）**：
  1. `T-013-P3 / T-033`：提供国内镜像/离线包预置脚本解除 `model.bin` 阻塞；引入 **Piper TTS**（MIT/ONNX）作为离线本地 TTS 备选；增加 VAD 静音门限防游戏声误触发。
  2. `T-014`：在 `web/src/` 接入麦克风采集与 `@ricky0123/vad-web`，对接 `/api/voice/ws`，实现 `tts_segment` 音频分段排队播放、随时语音打断、语音/文字无缝切换与清晰状态指示。
  3. 配合 `T-049` 在 `loadVoiceContext` 注入 `smart_home_summary`，打通“语音一句话控制电竞房/灯光”。

### 4.2 小狗桌面宠物缺失情况与补齐方案（M09）
- **现状分析**：仓库不存在 `desktop/` 工程；`T-015`（桌面端基座）、`T-051`（悬浮宠物框架）与 `T-016`（真实小狗形象）均未启动。另明确区分：**桌面小狗伙伴**与**摄像头宠物视觉识别（`T-043`）**属于两个独立模块。
- **补齐方案（纳入 M3，不因缺少小狗照片阻塞开发）**：
  1. `T-015`：使用 **Tauri 2** 构建 Windows 桌面端（主窗口加载统一 Web 控制台、系统托盘、开机自启、家庭服务器地址配置）。
  2. `T-051`：在 `T-015` 上实现透明置顶、鼠标穿透空白区的桌面右下角悬浮窗，先用中性犬类矢量/序列帧占位形象落地完整动作状态机（趴/坐/站/思考/说话/开心/睡觉/游戏免打扰）与 SSE 状态订阅、空闲/前台应用感知（严禁记录按键文字/密码）。
  3. `T-016`：待用户提供真实小狗照片后，严格还原真实毛色、脸型与体型替换占位素材（严禁拟人/穿衣服）。

### 4.3 Windows 桌面端与手机 App 实际开发状态（M13）
- **Windows 桌面端**：**尚未开发**（仅规划选型 Tauri 2，现有 `deploy/jarvis-console.ps1` 为开发启停控制台，非面向终端用户的独立桌面应用）。
- **Android / iOS App**：**尚未开发**（仓库无移动工程，待 M5 按 `T-037` + `T-054` 先行补齐后端 Refresh Token/多端会话后再构建统一连接家庭服务器的移动端）。
- **玄关中控屏**：**尚未开发**（待 M5 `T-047`）。

---

## 5. 研发治理与全量交付七分类索引（独立隔离）

- **研发上下文治理域（与产品运行态记忆 `layered_memories` 物理隔离）**：
  - `T-025`（L0–L3 热冷分层与归档）：**`DONE`**（`7b2a73e`、`09c6e6f`）。
  - `T-026`（最小 Brief 与 60 行/4KB 规范）：**`DONE`**（`context-hygiene.md` 与 5 个 Skills）。
  - `T-028`（跨聊天恢复与 25k–45k Token 冷启动实测）：**`DEFERRED`**（暂缓，待批）。

| 七分类 | 明确归属项 |
|---|---|
| **已完成** | M01 全部、M02 核心(DeepSeek/切换/配置/加密/日志)、M04(调度/拆解/工具/结果/异常)、M05(路由/混合检索)、M06(发现/日志)、M07(抽象模型)、M08(3D引擎/联动/示例标)、M11(待办)、M12(上传/检索/问答)、M14(审计日志) |
| **部分完成** | M02(多模型/Token)、M04(注册/协作)、M06(插件中心/校验/权限)、M07(AI工具/HA适配器/审批)、M08(上传校验/尺寸校准)、M11(成员)、M12(表格/真语义向量)、M13(Web无语音/登录/同步)、M14(角色/权限/审批/数据隔离)、M15(开发部署/日志/健康/回滚) |
| **尚未开发** | Web 语音 UI(`T-014`)、Windows 桌面端(`T-015`)、桌面小狗框架(`T-051`)、M09 宠物视觉(`T-043`)、M10 儿童教育(`T-035`)、M11 日程提醒通知(`T-036`)、M13 Android/iOS/玄关中控(`T-037`/`T-054`/`T-047`)、M15 自启/备份/版本中心/Docker(`T-038`/`T-048`/`T-055`) |
| **等待用户素材** | `T-016`（桌面真实小狗形象，等小狗照片）、`T-042`（真实房屋 3D 户型校准与视觉迭代，等户型图/参考视频） |
| **等待真实设备** | `T-053`（真实 Home Assistant 实例与 IoT 硬件）、`T-043`（真实摄像头与 NVR/Frigate 视频流）、`T-047`（物理中控屏真机测试） |
| **等待用户批准** | `T-049`（P2 安全加固修复）、`T-050`（P3 校准与文档对齐）、`T-027`/`T-028`（暂缓项恢复）、以及启动 M3 开发的最终批准 |
| **需要后续开发** | Pre-M3 修复及 M3–M7 全部路线任务（详见 [NEXT-ROADMAP-AND-TASK-PLAN.md](./NEXT-ROADMAP-AND-TASK-PLAN.md)） |
