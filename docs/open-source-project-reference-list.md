# Project JARVIS｜开源项目调研与选型参考清单

> 文档定位：遵循 `GEMINI.md` 第 1 条核心研发原则（开源优先，严禁盲目从零造轮子或强行引入重型复杂度），持续记录 Project JARVIS 各核心模块调研评估过的开源项目、License、兼容性、依赖实测及最终决策。

---

## 一、阶段二（M2）语音引擎开源选型记录（已落地 `T-013`）

| 模块 | 选型/候选项目 | GitHub / 来源 | License | 兼容性与实测要点 | 评估结论 |
|---|---|---|---|---|---|
| **本地 ASR + VAD** | **faster-whisper** (`1.2.1`) | `SYSTRAN/faster-whisper` | MIT | CTranslate2 + 内置 Silero VAD ONNX，无需 PyTorch；Win10/Py3.12 CPU `int8` 可运行 | **已采用**（复用内置 Silero VAD，零 `torch`） |
| **TTS 隔离插件** | **edge-tts** (`7.4.2`) | `rany2/edge-tts` | LGPLv3 | 零本地算力占用，实测 `zh-CN-XiaoxiaoNeural` MP3 24kHz 可用，需联网 | **已采用为隔离可选插件**（禁作唯一强依赖） |

---

## 二、阶段二点五（M2.5）Agent 核心引擎、多模型与知识库（RAG）开源调研（`T-017`）

### 2.1 向量检索与存储（`VectorStore`）

| 候选项目 | 来源 | License | 本机 Win10 + Py3.12 实测与资源评估 | 优缺点与迁移成本 | 决策 |
|---|---|---|---|---|---|
| **Qdrant (`qdrant-client`)** | `qdrant/qdrant-client` (`1.20.0`) | **Apache-2.0** | `pip --dry-run` 仅需新增 **7 个纯净依赖包**（`qdrant-client`, `grpcio`, `h2`, `hpack`, `hyperframe`, `portalocker`, `urllib3`），零 `torch`/`kubernetes`，与既有 `numpy==2.5.5`、`onnxruntime==1.32.0`、`pydantic==2.14.4` 完全兼容；本地嵌入式路径模式无需 Docker | 优势：本地嵌入式（`path=...`）零后台运维，Payload 元数据过滤天然支持 `user_id`/`kb_id` 隔离，未来数据量超 5 万点可无缝切换独立 Qdrant 容器无需重写业务 API；注意 Windows 下单进程持有本地存储目录锁 | **推荐采用**（挂载于统一 `VectorStore` 抽象下） |
| **ChromaDB** | `chroma-core/chroma` (`1.5.9`) | **Apache-2.0** | 虽为嵌入式 SQLite，但 `1.5.9` 传递依赖含 `kubernetes>=28.1.0`、`opentelemetry-exporter-otlp-proto-grpc`、`typer`、`bcrypt`、`build`、`mmh3` 等重型包，本机 `pip --dry-run` 解析超过 30s 超时，且默认 embedding 行为可能触发隐式模型拉取 | 优势：社区普及度高；缺点：当前版本传递依赖过于臃肿，与“零重型无关依赖”原则相悖 | **仅作参考 / 可插拔备选**（暂不作为默认安装） |
| **Milvus Lite** | `milvus-io/milvus-lite` | Apache-2.0 | 强依赖 `faiss-cpu` + `pyarrow`，空闲内存约 150–300MB+，Windows pip extras 常有打包摩擦 | 面向数十万级以上大规模聚类检索，超出家庭中枢单机定位 | **不采用** |
| **pgvector** | `pgvector/pgvector` | PostgreSQL License | 需额外部署与运维 PostgreSQL 数据库 | 与 JARVIS 既定主库 **MySQL 8.4** 形成双关系库割裂，增加家用 Mini PC 运维成本 | **不采用** |

### 2.2 文档解析（PDF / DOCX / TXT / Markdown）

| 候选项目 | 来源 | License | 兼容性与安全要点 | 优缺点 | 决策 |
|---|---|---|---|---|---|
| **pypdf** (`7.3.1`) | `py-pdf/pypdf` | **BSD-3-Clause** | 纯 Python，Py3.12 Win10 秒级解析无冲突 | 轻量、无商业传播限制，适合通用 PDF 分页文本提取 | **已采用安装** |
| **python-docx** (`1.2.0`) | `python-openxml/python-docx` | **MIT** | 纯 Python + `lxml`（`6.2.1`），Py3.12 安装顺滑 | 稳定提取段落与表格文本 | **已采用安装** |
| **pdfplumber** (`0.11.11`) | `jsvine/pdfplumber` | **MIT** | 传递依赖 `pdfminer.six`（6.6MB）在本机直连 PyPI CDN 时超时卡顿 | 适合复杂表格提取，但不必作为强依赖；代码层可保留 Try-Import 可选增强 | **可选增强（未强装）** |
| **PyMuPDF (`fitz`)** | `pymupdf/PyMuPDF` | **GNU AGPLv3 / 商业双许可** | 虽 C 绑定最快，但网络服务场景受 AGPLv3 传染限制 | 合规风险与 JARVIS 未来多端分发原则冲突 | **明确规避** |

### 2.3 混合检索与 Embedding 策略

- **Embedding 统一接口（`EmbeddingProvider`）**：
  - 鉴于本机实测访问 Hugging Face 官方源拉取百兆级模型权重易卡死，初期选用 **OpenAI 兼容 `/embeddings` 接口适配器**（支持 DeepSeek/OpenAI/本地 Ollama Embeddings 服务），并搭配 **纯 Python 离线轻量确定性稀疏/哈希词向量 + BM25 关键词混合检索（不依赖外部大模型下载即可在离线测试与无 Key 环境精确召回中文词组与专有名词）**。
  - 保留 `OnnxEmbeddingProvider` 扩展位，待后续离线模型就位可零改动热插拔。
- **中文分词与 BM25 关键词检索**：
  - 参考成熟 **BM25 (`Okapi BM25`)** 算法原理（搭配中文字符二元组 + 英文单词切分），核心仅 60 余行纯 Python（零外部权重、确定性可复现），与向量检索得分做归一化加权融合（`HybridRetriever`）并支持来源切片可观察与阈值过滤。

### 2.4 Agent 任务规划编排与多模型接入

| 领域 | 调研对象 | License | 评估与适配判断 | 决策 |
|---|---|---|---|---|
| **Agent 编排** | **LangGraph** / **Pydantic-AI** vs **原生轻量 `asyncio` DAG 编排器** | MIT（LangGraph / Pydantic-AI） | LangGraph 图检查点很强，但会引入整套 LangChain 状态范式，与 JARVIS 既有 Spring `PendingAction` 审批表、WebSocket `cancel_event` 及 MySQL `agent_tasks` 表双源割裂；Pydantic-AI 的强类型依赖注入设计极适合 FastAPI | **参考 LangGraph DAG 状态机与 Pydantic-AI 强类型思想，在 `ai-service` 内置原生轻量 `asyncio` DAG 引擎 + Spring/MySQL 状态持久化** |
| **多模型统一层** | **LiteLLM Proxy** vs **扩展现有 `OpenAICompatProvider` + HTTP 适配器** | LiteLLM（核心 MIT，企业模块付费） | LiteLLM Proxy 需常驻独立网关服务且内存占用达数百 MB~数 GB（集群需 Redis）；而 JARVIS 已有 `ModelProvider` + `httpx` + `OpenAICompatProvider` | **扩展现有原生 `ModelProvider`**（新增能力声明、Token 统计、连接测试、可配置路由表与有限降级），省 90%+ 内存且端到端可控 |


---

## 三、阶段三及全平台拓展（M07–M15）开源项目评估与决策（2026-12-17）

> 说明：本节严格遵守 P-ALL 第十二章评估维度（GitHub 活跃度、近期更新、社区规模、License、依赖与安全、技术栈兼容性、维护状况、部署难度、二次开发成本）并给出明确结论（`直接集成` / `二次开发` / `参考设计` / `不采用`）。

| 领域 | 候选开源项目 | 来源 / License | 活跃度与生态 | 依赖、安全与兼容性评估 | 部署与二开成本 | 评估结论 |
|---|---|---|---|---|---|---|
| **智能家居底层中枢** | **Home Assistant Core** | `home-assistant/core` / **Apache-2.0** | 极高（GitHub 75k+ Stars，月度高频发版） | Python/Docker 独立部署；官方提供标准化 REST API（`/api/states`、`/api/services`）与 WebSocket 事件流，生态覆盖数千品牌 IoT 协议；与 JARVIS Spring Boot 后端通过局域网 HTTP+Token 隔离对接，零代码耦合 | Docker 单容器即可运行，JARVIS 侧通过适配器对接几乎零二开侵入 | **直接集成**（作为底层设备接入中枢，采用方案 B 由 JARVIS 自研上层 AI 与 3D UI） |
| **Zigbee / MQTT 网关** | **Zigbee2MQTT** + **Eclipse Mosquitto** | `Koenkk/zigbee2mqtt` (**GPLv3**) / `eclipse-mosquitto` (**EPL-2.0**) | 极高（活跃持续维护） | 仅以独立协议桥接容器接入 Home Assistant 或局域网 Broker，不与 JARVIS Java/Python 源码静态链接，无 GPL 传染风险 | 需 USB Zigbee 协调器硬件与 Docker 容器 | **参考设计 / 后续独立容器接入**（硬件采购就位后经 HA 接入） |
| **3D 数字孪生渲染引擎** | **Three.js** | `mrdoob/three.js` / **MIT** | 极高（100k+ Stars，WebGL 事实标准） | 纯 TypeScript/WebGL2 零后端强耦合，原生支持 `@types/three` 与 React 19 `useRef` 挂载，支持 PBR 材质、软阴影、OrbitControls 与 GLTF/GLB 模型热替换 | 中等（通过 `web/src/home3d/` 引擎封装与业务逻辑彻底解耦） | **直接集成**（M08 3D 家庭数字孪生唯一核心渲染引擎） |
| **React 3D 封装层** | **@react-three/fiber (R3F)** | `pmndrs/react-three-fiber` / **MIT** | 高 | 对 React 主版本内部 reconciler 高度敏感，项目当前使用 `react@19.0.0`，易产生 peerDependencies 与版本升级摩擦，且容易将 3D 渲染状态耦合进 React 组件树 | 低（但后续维护与升级脆弱） | **不采用**（原生 Three.js 实例更可控、性能更稳、完全解耦） |
| **重型游戏 3D 引擎** | **Babylon.js** | `BabylonJS/Babylon.js` / **Apache-2.0** | 高 | 功能完备但核心运行时包体远大于原生 Three.js，且针对住宅数字孪生轻量化控制面存在明显功能过剩 | 中高 | **不采用** |
| **实时视频流与 NVR** | **go2rtc** / **Frigate** | `AlexxIT/go2rtc` (**MIT**) / `blakeblackshear/frigate` (**MIT**) | 极高 | `go2rtc` 轻量支持 RTSP 转 WebRTC/MSE/HLS 供浏览器低延迟预览；`Frigate` 为完整 NVR 方案，独立容器运行，不重复造轮子 | 低（Docker 独立容器，JARVIS 仅保留 URL/状态集成位） | **直接集成（后续独立容器，本阶段预留接口）** |
| **离线本地 TTS** | **Piper TTS** | `rhasspy/piper` / **MIT** | 高（Home Assistant 官方生态同源） | 基于 ONNX Runtime 的极速本地神经网络 TTS，无 PyTorch 重依赖，完美契合 Windows/Mini PC 离线中文播报需求 | 低（`P-M3B` `T-033` 引入独立插件） | **参考设计 / `P-M3B` 集成** |
| **Windows 桌面应用** | **Tauri 2** | `tauri-apps/tauri` / **MIT / Apache-2.0** | 极高 | 基于系统 WebView2 + Rust 原生窗口，内存占用远低于 Electron，原生支持透明置顶无边框悬浮窗（`T-015`/`T-016` 小狗伙伴刚需） | 中（`P-M3C` `T-015` 开展技术验证） | **参考设计 / `T-015` 阶段集成** |
| **宠物视觉识别** | **ONNX Runtime + 轻量公开检测模型**（规避 Ultralytics AGPLv3） | **MIT / Apache-2.0** | 极高 | `ultralytics` YOLO 默认采用 **AGPLv3**，与产品多端分发合规红线冲突；应选用 Apache-2.0/MIT 预训练权重导出 ONNX 在 `onnxruntime` 运行 | 中（`P4` 宠物视觉阶段实施） | **参考设计（ONNX Runtime）；不采用 AGPL 组件** |
| **家庭服务器部署** | **Docker Compose + Caddy** | **Apache-2.0** | 极高 | 声明式多容器编排，Caddy 自动 HTTPS 与局域网反向代理配置极简，适合 Mini PC 家庭服务器稳定托管 | 低（`P7` 生产部署阶段交付） | **直接集成（P7 阶段落地）** |
