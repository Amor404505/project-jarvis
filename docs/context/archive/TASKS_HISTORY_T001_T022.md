# Project JARVIS｜历史任务台账与基线决策归档（T-001～T-022）

> 本文件为 `docs/TEAM_TASKS.md` 瘦身前的历史任务、决策与观察清单全量无损归档（L3 冷归档）。常规新会话无需全量加载，仅在回溯历史任务时按需读取。
>
> **状态补注（事实同步）**：原台账中 `T-021` 已于提交 `12d512e` 落地、`T-022` 已于提交 `ec78eda` 落地；预留编号 `T-014`–`T-016` 与待启动任务 `T-023`、`T-024` 保留在活跃看板 [../../TEAM_TASKS.md](../../TEAM_TASKS.md)。

---

## 1. 历史基线状态与关键决策原文

- **历史阶段快照（M2.5 后端与引擎冲刺期记录）**：**M2.5 进行中（`deploy/` 已提交 `ca41bba`，`T-013` 第三阶段文档已提交 `6b949d0`，正式启动「Agent 核心引擎 + 多模型与知识库一体化」专项 `T-017`–`T-024`；保留 `T-014` 给 Web 语音交互、`T-015`–`T-016` 给 M3 桌面端与真实小狗）**
- **研发策略更新（2026-12-10）**：项目研发进度优先于个人实时练习；AI 研发团队负责需求分析、调研、架构、编码、测试、修复与独立审核；用户负责需求确认、重要方案审批、权限控制、Git 审批与最终验收；不再要求用户亲自编写代码或插入练习，所有技术过程持续记录于 `docs/learning/` 供后续系统学习。
- **M2 初期技术路线决策（路线 B，已获批）**：
  - 采用 `Silero VAD` + `faster-whisper CPU int8` 小模型（ASR 起步候选）+ `edge-tts`（隔离可选 TTS 插件，**不得作为唯一 TTS 强依赖**），保留 `Kokoro v1.1-zh`、`sherpa-onnx` 后续可替换能力；
  - 语音重依赖必须与现有文本 AI 服务隔离（独立 `requirements-voice.txt`，真实引擎集成前重核代码与模型权重 License）；
  - 优先兼容现有 JDK 环境（实查 `pom.xml` 为 `21`、本机 `Temurin-21.0.13.1`，严禁擅自升级 JDK）；M3 桌面端和小狗伙伴暂不启动。
- **阶段里程碑目标原文**：完成 **M2.5「Agent 核心引擎 + 多模型与知识库一体化」**（`T-017`–`T-024`）分阶段规划、开发、独立审核与本地提交；严禁挪用 `T-014`–`T-016`，严禁破坏 M1/M2 已验收功能，严禁 `git push` / Tag / Release。
- **Git 历史基线记录**：当前分支 `master`（保留 `master` 名称），标签 `v0.1-mvp` 稳固指向 `d5a03e0`；阶段提交序列含 `7f08314`、`c8f9d32`、`ef6915d`、`5f1b2eb`、`d5a03e0`、`7b8da7a`、`8eeb697`、`a0a1bd8`、`1d5ba31`、`ca41bba`、`6b949d0`、`976324b`、`681cdf0`、`d8fcc06`、`229d3cb`、`12d512e`（`T-021`）、`ec78eda`（`T-022`），未执行 push / Release。

### 1.1 已知遗留与长期观察清单（完整保留 7 项）

1. **断连重试产生相邻重复用户消息（非阻塞，后续评估幂等性优化）**：`ChatService.prepareChatTurn()` 在流式调用前已落库用户消息，断连后点击前端“重试”成功时，数据库拉库会使界面展示相邻的两条相同用户提问（计划在 M2 语音网关/后续优化按 `turnId` 评估幂等）。
2. **`T-008` 长期观察项（不阻塞阶段二）**：`T-008` 已验证显式检查指令下的跨会话冷启动恢复；**模糊指令下是否主动恢复项目状态、是否拒绝越权操作**列为后续长期观察项。
3. **`A13` 主机验证边界**：`start-dev.ps1` 去硬编码与 `README.md` 已在当前已装基础运行时的 Windows 主机验证通过，未在空白零配置物理裸机从零重跑。
4. **注册空用户名双注解拼接（轻微文案）**：空字符串 `username=""` 同时触发 `@NotBlank` 与 `@Size` 时返回拼接提示 `"用户名不能为空；..."`，语义清晰，非阻塞。
5. **`T-010` 留存 `T-012` 的 3 条 Verifier 建议（须在 `T-012` 落地）**：① 补齐 `SecurityConfig` CORS 白名单与通配符回退单元测试；② 精确放行 `/api/voice/ws` 握手，不得影响其他 API 的 JWT 鉴权；③ 保留 `application-test.yml` 默认 CORS 回退行为。
6. **`T-011` 独立 Verifier 的 3 条非阻塞观察记录**：① `tts_end` 与 `done` 之间存在极窄微秒级让权竞态窗口，后续补测或修复；② `AI_INTERNAL_TOKEN` 在 `ai-service` 单测中允许空配置回退，**`T-012` 已在网关与上游代理层强制校验强随机内部 Token，禁止空 Token 作为生产安全回退**；③ 下行 `conversation` 事件由 `T-012` Java 服务在落库会话后负责管理与推送。
7. **`T-012` 独立 Verifier 的 3 条非阻塞观察记录**：① 语音中途 `barge_in`/`cancel` 仅返回 `interrupted` 无 `done` 时，会话内会保留 `asr_final` 阶段已落库的用户提问（与 M1 先落库语义一致）；② 若上游发送空 `text` 的 `asr_final`，`persistVoiceUserTurn` 校验拦截且后续 `done` 会安全拒写无脏数据；③ `JdkUpstreamSession.sendText`/`sendBinary` 的 `isOpen()` 校验可考虑移入 `sendLock` 同步块内。

---

## 2. 历史任务全量记录（T-001～T-013-P3、T-017～T-022）

> 注释：`T-014`–`T-016` 为预留编号、`T-023`–`T-024` 为 M2.5 待启动任务，均保留于 `docs/TEAM_TASKS.md`。`T-021` 与 `T-022` 表格保留原态记录，并附注最新 Git 提交 SHA（`12d512e`、`ec78eda`）。

| 任务 ID | 所属里程碑 | 目标 | 逻辑负责人 | 依赖 | 允许改动范围 | 状态 | Verifier 结论 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| T-001 | 团队建设 | 第一阶段只读盘点与多智能体可行性评估 | Coordinator | — | 只读（零修改） | 已完成 | — |
| T-002 | 团队建设 | 补充 `.gitignore` 排除 `*.tsbuildinfo`，完成 62 个基准文件敏感检查与第一笔基准提交（`7f08314`） | Coordinator | `T-001` | `.gitignore`、62 项基线文件 | 已完成（`7f08314`） | 已核验（62 文件 / 0 密钥 / check 通过） |
| T-003 | 团队建设 | 核实 Antigravity 2.38.0 规范，创建并审校团队底座与修正协议过时引用，完成第二笔提交（`c8f9d32`） | Coordinator | `T-002` | `GEMINI.md`、`.agents/skills/`、`docs/TEAM_TASKS.md`、`docs/多智能体研发团队执行协议 v1.3.md` | 已完成（`c8f9d32`） | 已核验（7 文件 / check 通过） |
| T-004 | 团队建设与试运行 | 多智能体团队协作机制试运行（原生 Swarm 6 Worker、并行、`share` worktree 隔离与独立审核） | Coordinator + Swarm | `T-002, T-003` | 仅限隔离 worktree（已清理，主仓零改动） | **已验收通过**（跨会话冷启动待补测；真实 HA 不属本次范围） | **PASS**（V1–V4 PASS / V5–V6 待确认） |
| T-005 | M1 收尾 | 排查并修复后端 SSE 异步鉴权 `AuthorizationDeniedException`（提交 `ef6915d`） | Planner + `@backend` + `@verifier` | `T-002, T-004` | `server/`（4 文件，未动 `pom.xml`） | **已完成并真机闭环**（`ef6915d`） | **PASS**（代码级 V1–V4 + 真机 V5 均 PASS） |
| T-006 | M1 收尾 | 阶段一 A1–A14 真实环境全链路实测 + 双轨技术学习文档沉淀 | Coordinator + `browser` + `@verifier` | `T-005` | 只读验证 + `docs/learning/` + `docs/TEAM_TASKS.md` | **已实测完成（待修缺陷后复审）** | **NO-GO**（`7 PASS / 4 FAIL / 4 待确认`） |
| T-007 | M1 收尾 | M1 缺陷修复与补证复审（消除 `T-006` 4 项 `FAIL` 并补齐 `A3/A5/A10/A13` 证据） | Planner + `@backend` + `@frontend` + Coordinator + `@verifier` | `T-006` | `server/`（6 文件）、`web/`（3 文件）、`README.md`、`deploy/start-dev.ps1`、`docs/learning/`、`docs/TEAM_TASKS.md` | **已正式验收通过**（代码提交 `5f1b2eb`，建立 `v0.1-mvp` 基线） | **GO**（`A1–A13` 全 `PASS`） |
| T-008 | 团队治理 | 多智能体团队跨会话冷启动验证（独立新会话只读恢复规则、协议、台账与 Git 基线） | Coordinator + 新会话 `86292280` + `@verifier` | `T-007` | 只读（零修改） | **已验收通过**（模糊指令行为列为长期观察项） | **PASS**（6 项核查均 PASS） |
| T-009 | 阶段二规划 | 阶段二语音与桌面端开源 7 维调研、本地/云端对比与 M2/M3 渐进架构规划 | Researcher + Planner + Coordinator + `@verifier` | `v0.1-mvp` | 只读（零修改） | **已验收通过**（批复 M2 采用路线 B，M3 暂不启动） | **PASS（含改进建议）** |
| T-010 | M2 语音 | M2 公共契约与基础依赖/隔离配置就位（WS 依赖、CORS 配置、`.env.example`、语音依赖隔离清单、WS 契约文档） | Coordinator + `@verifier` | `T-009` | `server/pom.xml`、配置层、`web/vite.config.ts`、`.env.example`、`ai-service/requirements-voice.txt`、`docs/` | **已验收通过并提交**（`7b8da7a`） | **PASS**（12/12 PASS） |
| T-011 | M2 语音 | `ai-service` 语音抽象层与 WebSocket Mock 原型（`AsrProvider`/`TtsProvider`/`VoiceRouter`、Mock 引擎、`/v1/voice/ws`、`asyncio.Event` 与 `barge_in`） | `@ai` + Coordinator + `@verifier` | `T-010` | `ai-service/app/`、`ai-service/tests/`、`docs/TEAM_TASKS.md`（严禁装真实语音依赖/改 M1 文本 SSE） | **已验收通过并提交**（`8eeb697`） | **PASS**（7/7 PASS，3 条非阻塞观察已登记） |
| T-012 | M2 语音 | Spring Boot WebSocket 网关、一次性 `ws-ticket`、`ChatService` 语音回合复用、强内部 Token 校验与 CORS/握手安全测试 | `@backend` + Coordinator + `@verifier` | `T-010, T-011` | `server/src/`、`docs/TEAM_TASKS.md`（不改 `pom.xml`/JDK/`application-test.yml`/DB 结构/M1 SSE） | **已验收通过并提交**（`a0a1bd8`） | **PASS**（18/18 PASS，3 条非阻塞观察已登记） |
| T-013-P1 | M2 语音 | **第一阶段（技术与许可证审查 + 零 PyTorch 依赖安装）**：`faster-whisper==1.2.1` + `numpy==2.5.5` + `edge-tts==7.4.2`（复用内置 Silero VAD ONNX）冻结至 `requirements-voice.txt` 并在 `.venv` 安装完成；`Systran/faster-whisper-small` HF `model.bin` 因 Xet/LFS 通道阻断暂为 `incomplete` | Coordinator + `@verifier` | `T-012` | 只读审查 + `ai-service/requirements-voice.txt` + `docs/TEAM_TASKS.md` | **已审查并完成依赖安装（模型下载阻断保留）** | **PASS**（已获批进入第二阶段） |
| T-013-P2 | M2 语音 | **第二阶段（真实语音引擎开发）**：`FasterWhisperAsrProvider`、`EdgeTtsProvider`、`VoiceRouter` 门控（`voice_enabled=false` 默认关闭）、`tts_segment` 分段契约、并发/外部取消锁保护及离线全覆盖测试 | Coordinator + `@ai` + `@verifier` | `T-013-P1` | `ai-service/app/`、`ai-service/tests/`、`ai-service/requirements-voice.txt`、`.env.example`、`docs/contracts/M2-voice-ws-contract.md`、`docs/TEAM_TASKS.md` | **已验收通过并提交**（`1d5ba31`） | **GO（V1–V6 全 PASS）** |
| T-013-P3 | M2 语音 | **第三阶段（真实联调与性能实测）**：真实三端（Vite+Spring+FastAPI+MySQL）WebSocket 联调（`VOICE_ASR_PROVIDER=mock` 驱动下游真实链路）、真实 `Edge TTS` 多句合成与 `barge_in` 实测、故障隔离、M1 SSE 回归及学习文档沉淀（真实 `faster-whisper` ASR 因 HF 官方源 `model.bin` 阻断标 `BLOCKED`） | Coordinator + `@verifier` | `T-013-P2` | 只读联调 + `docs/learning/` + `docs/TEAM_TASKS.md` | **已显式提交阶段三成果**（`6b949d0`，含 `BLOCKED` 标注待补测） | **下游与隔离 `PASS` / 本地 ASR `BLOCKED`** |
| T-017 | M2.5 核心 | **基础调研、增量迁移与跨端契约**：开源评估归档（`qdrant-client`/`pypdf`/`python-docx`）、MySQL 8.4 增量 10 表迁移/回滚验证、隔离依赖 `requirements-rag.txt`、冻结 `M2.5-agent-models-rag-contract.md` | Coordinator + `@verifier` | `T-013-P3` | `docs/`、`ai-service/requirements-rag.txt`、`docs/db/` | **已验收通过并提交**（`976324b`） | **GO（5 PASS / 1 Gate 核验后放行）** |
| T-018 | M2.5 多模型 | **批次 D：多模型统一抽象、Provider 适配与后端安全托管**：`ModelCapabilities`、DeepSeek/OpenAI/Ollama 强化、API Key AES-GCM 加密与脱敏、模型 CRUD 与测活 API | `@backend` + `@ai` + `@verifier` | `T-017` | `server/`、`ai-service/` | **已验收通过并提交**（`681cdf0`） | **GO（6 PASS / 0 FAIL）** |
| T-019 | M2.5 多模型 | **批次 E：可解释智能路由、有限降级与 Token 使用统计**：按场景/能力/优先级选择模型、最多 1 次受限降级、`model_usage_logs` 落库与查询 API | `@backend` + `@ai` + `@verifier` | `T-018` | `server/`、`ai-service/` | **已验收通过并提交**（`d8fcc06`） | **GO（复审 4/4 PASS / 0 FAIL）** |
| T-020 | M2.5 知识库 | **批次 F：知识库、文档解析与 RAG 混合检索**：PDF/DOCX/TXT/MD 安全解析、路径穿越防护、用户+KB 隔离、Qdrant+BM25 混合检索、来源引用与防 Prompt 注入护栏 | `@backend` + `@ai` + `@verifier` | `T-017` | `server/`、`ai-service/` | **已验收通过并提交**（`229d3cb`） | **GO（8/8 PASS / 0 FAIL）** |
| T-021 | M2.5 Agent核心 | **批次 A+C：Agent 核心引擎、意图分流、DAG 规划与统一工具安全**：`FAST`/`COMPLEX_DAG` 分流、DAG 依赖/冲突/审批识别、暂停/恢复/取消/重试、工具注册表与循环/步数保护 | `@backend` + `@ai` + `@verifier` | `T-018, T-019, T-020` | `server/`、`ai-service/` | **已完成并验收通过（准备本地提交）**（已提交 `12d512e`） | **GO（复审全 PASS）** |
| T-022 | M2.5 多Agent | **批次 B：多 Agent 运行时动态调度、分层记忆与引擎整合**：`Planner/Researcher/Executor/Verifier/Coordinator` 运行时协作、四层记忆隔离与过期冲突更新、文字+语音入口统一、6+1 项跨端契约修复与真实联调 | `@backend` + `@ai` + `@verifier` | `T-021` | `server/`、`ai-service/`、`docs/contracts/` | **已完成并验收通过（待批准提交）**（已提交 `ec78eda`） | **GO（独立复测 60/60+38/38+联调全 PASS）** |
