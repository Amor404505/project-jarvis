# Project JARVIS｜跨会话交接历史归档（T-001～T-022）

> 本文件完整保留原 `docs/TEAM_TASKS.md` 第 4 节全部跨会话交接记录（`T-004`–`T-021`），并按时间倒序补录 `T-022` 与 `T-001`–`T-003` 归档索引（L3 冷归档）。相对链接已校准为从 `docs/context/archive/` 指向目标路径。

---

### 2026-12-11｜T-022｜多 Agent 运行时动态调度、分层记忆整合与跨端契约修复已提交（`ec78eda`，基于提交与看板补录）
- **核心交付（22 文件，+6211 / -46 行，提交 `ec78eda`）**：
  - `ai-service`：新增 `app/agent/scheduler.py`、`app/agent/memory_context.py`，升级 `app/main.py`、`app/models/schemas.py`、`app/orchestrator.py`，新增 `test_multi_agent_scheduler.py` 与 `test_t022_cross_end_contract.py`。
  - `server`：新增 `LayeredMemoryEntity` / `LayeredMemoryRepository` / `LayeredMemoryService` / `LayeredMemoryController`，升级 `AgentTaskService`、`ChatService`、`VoiceWebSocketHandler`、`AgentTaskController`、`ApiDtos`，新增 `MultiAgentIntegrationTests.java`。
  - `docs`：补充 `docs/contracts/M2.5-agent-models-rag-contract.md` 6+1 项跨端契约修复并更新台账。
- **验收结论**：独立复测 `60/60 + 38/38 + 真实联调全 PASS`（`Verifier GO`），已合入 `master`（`ec78eda`）。

### 2026-12-10｜T-021｜Agent 核心引擎、DAG 规划控制面与统一工具安全治理验收通过（`Verifier GO`，已提交 `12d512e`）
- **核心交付**：
  - `ai-service`：新增 `app/agent/tool_safety.py`（三档风险单调防降级与 `LoopGuard` 参数规范化循环检测）与 `app/agent/planner.py`（`classify_intent` `FAST`/`COMPLEX_DAG` 分流、Kahn 环依赖/缺失前置/重复 key/超步数校验 `validate_dag_steps`、结构化规划与多角色降级模板 `generate_agent_plan`）；`app/tools/registry.py` 统一纳管 11 个工具（含新增 `search_knowledge` 强制 `user_id`+`allowed_kb_ids` 过滤与 `<untrusted_knowledge_context>` 包裹、`list_project_tasks` 只读进度查看）、实现禁用拦截、`asyncio.wait_for` 超时与不可降级敏感工具拦截；`orchestrator.py` 接入禁用过滤与 `LoopGuard`；`main.py` 挂载内部 `/v1/agent/intent` 与 `/v1/agent/plan`。
  - `server`：新增 `AgentTaskEntity`/`AgentTaskStepEntity`/`AgentToolConfigEntity`（严格对齐 `V20261210_01`）与仓库、`ToolConfigService`/`ToolConfigController`（`/api/tools` 11 个双端一致种子工具，ADMIN-only 修改与 `request_sensitive_action` 防降级）、`AgentTaskService`/`AgentTaskController`（`/api/agent/tasks` 创建规划、用户+KB 归属 403 拦截、`PendingAction` 自动建单、严格 `pause`/`resume`/`cancel`/`retry` 控制面）与 `WorkspaceService.resolveAction` 审批联动（批准推动步骤 `READY`、拒批置 `FAILED`，且敏感步骤 `retry` 强制重新发起 `PendingAction` 绝不绕过审批）。
- **复审闭环与回归**：初审 Verifier 捕获 `plan_summary`/`input_payload`/`tool_hints` 字段对齐与被拒敏感步骤 `retry` 收口项；整改并补充契约与防绕过单测后，独立 Verifier 复审全项 PASS（`GO`），`ai-service pytest 51/51`、`server mvn -q test 34/34`、`web npm run build 0 error`、`git diff --check` 退出码 `0`。

### 2026-12-10｜T-020｜知识库管理、安全文档解析与 Qdrant+BM25 混合检索验收通过（`Verifier GO`）
- **核心交付**：
  - `ai-service`：新增 `app/rag/`（`parser.py` 原生 `pypdf`+`python-docx`+UTF-8/GB18030 多格式解析与按段/句重叠分块、`pdfplumber` 仅可选 try-import；`embeddings.py` 离线 256 维哈希向量 `LocalHybridEmbeddingProvider` 与 `OpenAICompatEmbeddingProvider`；`retriever.py` 懒加载 `QdrantHybridStore` + 中英文 Okapi BM25 融合检索与 `<untrusted_knowledge_context>` HTML 转义防注入封装），在 `main.py` 挂载受 `X-Internal-Token` 保护的 `/v1/rag/{parse-chunk,index,delete,search}`，未改动 M1/M2 对话及语音逻辑。
  - `server`：落地与 `V20261210_01` 一致的 `KnowledgeBaseEntity` / `KnowledgeDocumentEntity` / `KnowledgeChunkEntity`、仓库、`AiClientService` RAG 内部调用、`KnowledgeService`（文件名正则清洗 + `..`/分隔符拒绝 + 规范路径前缀校验 + SHA-256 + 独立事务状态更新 + `ownerUserId` 强隔离与可复用多库检索）及 `KnowledgeController`（`/api/knowledge/**` 8 个端点）；同步更新 `.gitignore` 忽略 `data/`、`.env.example` 与 `application.yml` Multipart 上限。
- **验收与非阻塞观察**：独立只读 Verifier 复审 **V1–V8 全数 PASS（`GO`）**，`ai-service pytest 43/43`、`server mvn test 29/29`、`web npm run build 0 error`、`git diff --check` 通过。非阻塞记录：`openai_compat` Embedding 运行态配置注入待后续按需开启（默认 `local_hybrid` 完整可用）。

### 2026-12-10｜T-019｜可解释智能路由、受限单步降级与 Token 用量统计验收通过（`Verifier GO`）
- **核心交付**：
  - `ai-service`：`ModelRouter.resolve_plan` 支持按场景（`chat_default`/`complex_reasoning`/`coding`/`planning`/`voice`）+ `require_tools` 能力过滤与中文可解释 `route_reason`，`orchestrator`（同步 + `stream_chat` + `stream_chat_voice`）实现“未吐 token 前最多 1 次同工具要求兼容的受限降级”、流式 `usage` 提取及字符长度确定性兜底；`main.py` 语音 WS `start_turn` 默认 `scene_key="voice"` 并透传 `max_retries`（限幅 `0..2`）与 `require_tools`。
  - `server`：`ModelUsageLogEntity` / `ModelUsageLogRepository`、`ModelRoutingService`（`GET/PUT /api/models/routing/**`、`GET /api/models/usage` 按用户隔离统计与近 50 条明细）、`ChatService`（同步/流式/语音失败均独立 `REQUIRES_NEW` 记账，`fallback_used` 标注入库并全程脱敏 `api_key`）与 `VoiceWebSocketHandler`（仅向内部上游注入 `voice` 场景路由与加密配置，上游出错时脱敏记账）。
- **复审闭环与回归**：初审 Verifier 指出 `require_tools` 下传、`fallback_used`/`max_retries` 透传及语音 WS 路由记账 3 项阻塞；双端整改后经独立 Verifier 复审 **R-01–R-04 全 PASS（`GO`）**，`ai-service pytest 37/37`、`mvn test 25/25`、`npm run build 0 error`，保持 M1 `meta` 与 M2 兼容性完好。

### 2026-12-10｜T-018｜多模型统一抽象、Provider 适配与 AES-GCM 安全托管验收通过（`Verifier GO`）
- **核心交付**：`ai-service` 新增 `ModelCapabilities`、`RuntimeProviderConfig`、`TokenUsage`、`ModelTestRequest/Response` 与 `POST /v1/models/test`，`OpenAICompatProvider` 支持能力防错（`tools=False`/`streaming=False`）、`usage` 解析、401 脱敏与有限重试；`server` 新增 `ModelProviderEntity`、`ApiKeyCryptoService`（AES-256-GCM 12B 随机 IV + 拦截默认/示例口令 + `apiKeyMask` 脱敏）、`/api/models/providers/**` 全部接口与越权/路由置空保护，`ChatService` 注入嵌套 `capabilities` 与 `require_api_key`。
- **实测与复核闭环**：初审发现 Java→Python `capabilities` 平铺键失配后双端快速对齐并补测；复核 **6/6 PASS（GO）**，`ai-service pytest 30/30`、`mvn test 21/21`、`npm run build 0 error`。

### 2026-12-10｜T-017｜M2.5 开源调研、MySQL 增量迁移与跨端契约就位（`Verifier GO`）
- **前置收尾与编号预留**：工作区既有的 `deploy/` 控制台（`ca41bba`）与 `T-013-P3` 文档（`6b949d0`）均已显式本地提交；明确预留 `T-014`（Web 语音）与 `T-015`–`T-016`（M3 桌面端与真实小狗），M2.5 专项正式排定 `T-017`–`T-024`。
- **增量迁移与隔离依赖验证**：新增 `V20261210_01__m25_agent_models_kb.sql`（10 张新表，保留全部 7 张旧表及现有数据）与逆序回滚脚本，并在本地 `MySQL 8.4` 实测完成 `7 -> 17 -> 7 -> 17` 幂等重跑零丢数验证；隔离安装 `qdrant-client==1.20.0`、`pypdf==7.3.1`、`python-docx==1.2.0`（零 PyTorch/AGPL/chromadb），三端回归全通（`pytest 23/23`、`mvn test` 退出码 `0`、`npm run build 0 error`）。
- **独立审核提醒已登记**：`T-018` 落地 `SECRET_ENCRYPTION_KEY` 与路由外键清理、`T-020` 确保 `pypdf` 独立解析及 `pdfplumber` Try-Import 兜底。

### 2026-12-10｜T-013-P3｜真实语音三端联调、Edge TTS 性能实测、BLOCKED 边界记录与提交归档（`6b949d0`）
- **HF 官方模型阻断核查**：在保持官方源、不切换镜像、不改动系统代理且保留元数据缓存（`config.json`、`tokenizer.json`、`vocabulary.txt`）前提下，40 秒超时探测 `hf_hub_download("Systran/faster-whisper-small", "model.bin")` 仍因官方通道卡死阻断（`.incomplete` 为 `0 bytes`），故**真实 `faster-whisper-small` 中文识别准确性与 ASR 性能指标严格标记为 `BLOCKED`**，绝不伪造数据。
- **不依赖本地模型的真实环境全链路联调（实机 `Ryzen 5 5600X / Win10 / 31.89GB`，说明：B1–B3 由 `VOICE_ASR_PROVIDER=mock` 输入驱动下游真实 DeepSeek + Edge TTS + 网关 + DB 链路）**：
  1. `VOICE_ENABLED=false` 默认门控：经 `Vite 5173 -> Spring Boot 8080 -> FastAPI 8001` 真实握手与回合，返回 `audio/pcm` 回退、MySQL 落库成功，未触发真模型/外网 TTS。
  2. 受控进程开启 `VOICE_ENABLED=true` + 真实 `Edge TTS`（`zh-CN-XiaoxiaoNeural`，`audio/mpeg 24kHz`）：直接合成 17 字/29 字中文实测首包延迟 `2655.5ms / 2408.5ms`、总耗时 `3219.3ms / 3680.9ms`、`PyAV` 确认 `24000Hz 1ch` 真实 MP3（`3.888s / 6.504s`），内存 `42.23MB -> 60.02MB`。
  3. 三端全双工 WebSocket + DeepSeek + Edge TTS 联调：多句回合（`segs=2`、`ttfb_ms=3635.7ms`、`total_ms=10795.4ms`）MP3 分段解码正常且 MySQL 写入 `user`/`assistant`；3 轮连续上下文 + `tool` 工具调用稳定；`barge_in` 打断实测 `1.2ms` 返回 `interrupted`（0 尾包泄漏）并同连接立即恢复；流中强制断连健康恢复 + 缺失 ASR 模型目录报错中文隔离；同实例 M1 `/api/chat` 与 `/api/chat/stream`（`conversation -> meta -> token -> done`）全数 `PASS`；联调期间 `ai-service` RSS `50.16MB -> 92.69MB`，测试后服务全部清理归零，`MySQL84` 保持运行。
- **独立 Verifier 裁决与门禁**：`Edge TTS` / 网关多轮 / `barge_in` / 故障隔离 / M1 SSE / 资源清理均 `PASS`；因本地 ASR `model.bin` 属于关键阻塞 `BLOCKED`，严格遵从 `Verifier` 裁决**暂停第三阶段自动提交（HOLD）**，二阶段已提交本地 `master`（`1d5ba3151d9a3d7b494b6e5459c26d69df1f950c`），等待 Human Supervisor 最终裁决后续处理方式。

### 2026-12-10｜T-013-P2｜真实语音引擎与 `tts_segment` 契约通过独立审核（`Verifier GO`）
- **第一阶段闭环与环境现状**：已按 Human Supervisor 批准方案冻结 `ai-service/requirements-voice.txt` 精确版本（`faster-whisper==1.2.1`、`ctranslate2==4.9.2`、`onnxruntime==1.32.0`、`av==19.0.2`、`huggingface-hub==2.6.0`、`tokenizers==0.23.3`、`numpy==2.5.5`、`edge-tts==7.4.2`、`aiohttp==3.14.5`，零 PyTorch / 独立 `silero-vad`）并在 `ai-service\.venv` 验证安装；`Systran/faster-whisper-small` 本地缓存保留 `config.json`/`tokenizer.json`/`vocabulary.txt`，`model.bin` 仍呈 `incomplete`。
- **第二阶段实现与复核修复**：Coordinator 冻结 `docs/contracts/M2-voice-ws-contract.md` 的 `tts_segment` 分段事件契约并补充 `config.py`/`.env.example`；`@ai` 实现 `FasterWhisperAsrProvider`、`EdgeTtsProvider`、`VoiceRouter` 门控与 `main.py` 句级分段，并按独立 Verifier 初审意见补齐 `_acquire_lock_with_cancel` 外部强杀防占锁保护、`threading.Lock` 保护 `_loop_locks` 及 `main.py` 子任务清理，补测至 `pytest 23/23 PASS`。
- **三端回归与独立验收**：`ai-service pytest 23/23 PASS`（1.47s，默认离线零真网/零模型下载）、`server mvn test` 退出码 `0`（15/15 PASS）、`web npm run build` 0 error；独立 Verifier 复核 **V1–V6 全部 PASS（GO）**；工作区 `deploy/` 下既有的桌面开发控制台脚本变更继续保持现场隔离未混入。

### 2026-12-10｜T-012｜Spring WebSocket 网关提交（`a0a1bd8`）并启动 T-013 第一阶段只读审查
- **T-012 验收与提交**：独立 `Verifier` 18/18 全 `PASS`（`mvn test` 15/15、`npm run build` 0 error、`pytest` 13/13、真机跨端 WS + Vite 代理 + MySQL 落库 + `barge_in` + 异常断连全部通过），Human Supervisor 正式验收通过并批准显式提交 `a0a1bd81f3f03a66a4319961777002859f9e3582`（12 文件），`v0.1-mvp`（`d5a03e0`）保持未动；3 条非阻塞观察已登记至第 1 节。
- **当前授权执行 T-013 第一阶段**：严格只读开展 `Silero VAD`、`faster-whisper`、`edge-tts` 及对应模型权重的技术、许可证、`Win10 + Python 3.12.7` 与 `i7-9700 / 32GB RAM` CPU 推理可行性及 Mock 抽象兼容审查（不提前 `pip install`、不下模型权重、不启动 `T-014`）。

### 2026-12-10｜T-011｜ai-service 语音抽象层提交（`8eeb697`）并启动 T-012
- **T-011 验收与提交**：独立 `Verifier` 7/7 核心核查 `PASS`（`pytest` 13/13、`mvn test` 9/9、`npm run build` 0 error，零真实语音依赖安装），Human Supervisor 正式验收通过并批准提交 `8eeb6976d9f54a4cc23b9e8f81f3c06a5cb9e9ee`（9 文件），`v0.1-mvp`（`d5a03e0`）保持未动；3 条非阻塞观察已登记至第 1 节。
- **当前授权执行 T-012**：在 `server/` 实现 `POST /api/auth/ws-ticket`（短效单次消费防重放）、`VoiceHandshakeInterceptor`（精确放行 `/api/voice/ws` 并拒收无效票据返回 401）、`VoiceWebSocketHandler` + `UpstreamVoiceConnector`（内部携带强 `X-Internal-Token` 代理至 `ai-service`，禁止客户端获知与禁止空 Token 回退，管理 `conversation` 下行与 `ChatService` 语音回合持久化/敏感操作建单）、并落实 CORS 白名单与通配符回退单测。

### 2026-12-10｜T-010｜M2 公共契约与隔离配置提交（`7b8da7a`）并启动 T-011
- **T-010 验收与提交**：独立 `Verifier` 12 项全 `PASS`，Human Supervisor 正式验收通过并批准显式提交 `7b8da7a5b798f5520866f7765ea30a18ff886e5a`（10 文件），`v0.1-mvp`（`d5a03e0`）保持未动；`Verifier` 的 3 条非阻塞 CORS/WS 放行建议已登记待 `T-012` 落地。
- **当前授权执行 T-011**：在 `ai-service/` 内实现纯 Mock 语音抽象层（`AsrProvider`、`TtsProvider`、`VoiceRouter`、`MockAsrProvider`、`MockTtsProvider`）、`/v1/voice/ws`、`asyncio.Event` 取消与 `barge_in` 打断测试（不安装 `requirements-voice.txt`、不改 M1 `/v1/chat/stream` SSE）。

### 2026-12-10｜T-008 & T-009｜跨会话冷启动验收与阶段二技术规划批复
- **T-008（PASS）**：通过 `ConversationService` 启动全新独立会话 `86292280-0d04-4ea7-b90f-42ea6288b847`（`cache_read_tokens=0`），在严格只读下准确恢复 `GEMINI.md`、协议 v1.3、`TEAM_TASKS.md`、Git 分支/5 笔历史/`v0.1-mvp` 标签与未批准任务；已通过独立 Verifier 审核及用户验收，“模糊指令下自主恢复与越权拦截”列为长期观察项。
- **T-009（PASS 含改进建议）**：完成 ASR/TTS/VAD/唤醒/桌面端/小狗渲染开源 7 维调研、源码兼容性核查与 M2/M3 渐进架构规划；Human Supervisor 批复 M2 采用**路线 B**（`Silero VAD` + `faster-whisper CPU int8` 起步候选 + 隔离可选 `edge-tts`，保留 `Kokoro v1.1-zh` 与 `sherpa-onnx` 可替换能力），明确 `edge-tts` 不得作为唯一强依赖、语音依赖隔离、真实集成前重核 License、保持现有 JDK 环境不升级，M3 暂不启动。
- **后续授权**：批准启动 **T-010**（公共契约与隔离配置就位，严禁自动启动 `T-011` 或提前下载语音模型/系统依赖）。

### 2026-12-10｜T-007｜M1 缺陷修复与独立补证复审（`Verifier GO`）
- **并行执行与测试**：`@backend`（`share` worktree，已合并清理）、`@frontend`（`web/src/`）与 Coordinator（`deploy/start-dev.ps1`、`README.md`）按审批边界完成改造；集成后主仓执行 `mvn test`（**9/9 PASS**）、`npm run build`（**0 error**）、`pytest`（**4/4 PASS**）。
- **真机与浏览器补证**：
  - 全接口与异常契约脚本实测（409 重名、401 错密、403 未授权、400 校验/坏 JSON、`/api/chat/stream` 返回 `application/json` 非 406、DeepSeek 天气与敏感门禁）；
  - `A6b` 停掉 8001 后实测 `/api/health` 返回 HTTP 200 `unreachable`（0 NPE）、同步 `/api/chat` 返回 503 中文、SSE 错误气泡稳定保留 + 点击“重试”恢复回复；
  - `A10` 临时 90s 受控超时验证同步 `503`（90.05s）与流式 `event:error`（90.06s）均返回中文超时提示并自动清理临时进程；
  - 独立 `browser` 子智能体补齐 `A1–A9` 全部 9 张截图并由独立只读 `jarvis_verifier` 逐张查验，给出 **`GO`** 结论（`A1–A13` 全 `PASS`，`0 FAIL`）。
- **学习记录归档**：新增 [T-007-M1缺陷修复与全链路补证复盘.md](../../learning/T-007-M1缺陷修复与全链路补证复盘.md)。
- **正式验收与基线落地**：Human Supervisor 已正式验收通过 T-007 与阶段一 M1（`A1–A13`），批准两笔显式提交（第一笔代码与项目文档 `5f1b2eb`；第二笔台账与 `docs/learning/` 沉淀）并在 `master` 创建本地标签 `v0.1-mvp`（未推送远程）；后续阶段二开发待用户另行审批启动。

### 2026-12-10｜T-006｜M1 阶段一 A1–A14 全链路实测与学习资料沉淀
- **实测环境与工具**：本地常驻 `MySQL84`（8.4.13）+ `server`（Tomcat 8080，commit `ef6915d`）+ `ai-service`（FastAPI 8001，`deepseek-chat`）+ `web`（Vite 5173），结合 `browser` 子智能体与 Python `httpx` 全链路脚本完成实测，并由独立只读 `jarvis_verifier` 审核原始日志与截图。
- **核心结论**：
  - `T-005 V5` 真实容器闭环：**PASS**（20+ 轮真实 SSE 对话与断连后 `logs/server.out.log` 中 `AuthorizationDeniedException` 归 `0`）。
  - `A1–A14` 独立验收：**7 PASS**（`A4, A6a, A7, A8, A9, A11, A12`）、**4 FAIL**（`A1, A2, A6b, A10`）、**4 待确认**（`A3, A5, A13, A14`）→ **拦截打 `v0.1-mvp` tag**。
- **本轮工作区新增/改动文件**：
  - 新增：`docs/learning/` 下 9 份中文技术学习文档与团队从零搭建教程。
  - 更新：`docs/TEAM_TASKS.md`（同步 `T-005 V5`、`T-006` 验收与学习归档）。
- **待用户批准事项**：
  1. 审阅本轮 **项目验收报告** 与 **个人技术学习报告**；
  2. 批复是否批准开启下一轮 M1 缺陷小步修复与复审补证（及是否认领 1 项独立实践）；
  3. 确认是否先把 `docs/learning/` 与 `docs/TEAM_TASKS.md` 独立提交，或随 M1 修复验收后一并走 Git 门禁。

### 2026-12-10｜T-005｜后端 SSE 异步鉴权修复提交（`ef6915d`）
- 提交 `ef6915d58e5af3830eed1daf663caa02ff46eddf`，涵盖 `SecurityConfig.java`、`JwtAuthFilter.java`、`ChatService.java`、`JarvisApplicationTests.java`、`docs/TEAM_TASKS.md`（`mvn test` 5/5 通过）。

### 2026-12-10｜T-004｜原生 Swarm 协作机制试运行验收与清理
- 6 Worker（`planner`、`researcher`、`executor`、`verifier`、`shard-1`、`shard-2`）全部实测通过并已 `kill` 清理，`swarm-executor-555ee404` worktree 已删除，主仓干净。

### 2026-12-09～12-10｜T-001～T-003｜团队基座搭建归档索引（基于台账与 Git 记录补齐）
- **T-001**：第一阶段只读盘点与多智能体可行性评估（零修改）。
- **T-002**：补充 `.gitignore` 排除 `*.tsbuildinfo`，完成 62 个基准文件敏感检查与第一笔基准提交（`7f08314`）。
- **T-003**：核实 Antigravity 2.38.0 规范，创建团队底座与修正协议引用并提交（`c8f9d32`）。
