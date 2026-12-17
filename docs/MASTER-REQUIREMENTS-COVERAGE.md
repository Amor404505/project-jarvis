# Project JARVIS｜全项目需求覆盖总台账（MASTER-REQUIREMENTS-COVERAGE）

> **基线继承**：完整继承 [FULL-PROJECT-REQUIREMENTS-COVERAGE-REPORT.md](./reports/FULL-PROJECT-REQUIREMENTS-COVERAGE-REPORT.md)（97 项产品功能子项 + 研发上下文治理独立域）。  
> **状态口径（严格区分）**：
> - `DONE` / `CODE_COMPLETE` / `MOCK_VERIFIED` / `INTEGRATION_VERIFIED` / `HARDWARE_VERIFIED` / `USER_ACCEPTED`
> - `PARTIAL` / `BACKEND_ONLY` / `UI_ONLY` / `MOCK` / `RESERVED` / `NOT_STARTED` / `BLOCKED` / `DEFERRED` / `BASE_FRAMEWORK_DONE`

---

## 1. 当前阶段推进摘要（全阶段 M3–M7 研发及独立验证闭环；3D 专项完成调研维持 `DEFERRED`，等待终签提交）

| 能力域（M01–M15） | 阶段前基线 | 本轮计划/推进目标 | 外部依赖或延期说明 |
|---|---|---|---|
| **M01 AI 基础对话** | 6/6 `DONE` | 维持 `DONE`（`INTEGRATION_VERIFIED`） | — |
| **M02 模型管理** | 5 `DONE`, 2 `PARTIAL`, 1 `DEFERRED` | **M4 已完成（`MOCK_VERIFIED`/`INTEGRATION_VERIFIED`）**：新增 Claude / Gemini / Grok 适配器与 `ModelBudgetService` 阈值熔断（`T-027`） | 真实外部模型 Key 需用户 `.env` 或页面配置 |
| **M03 语音交互** | 3 `BACKEND_ONLY`, 1 `BLOCKED`, 4 `NOT_STARTED` | **M3 已完成并提交（`34132ac`）**：Web 可替换双引擎（WS + 浏览器原生）、输入/播报/打断/连续对话/设备选择/隐私策略、`GET /api/voice/status` 与 `deploy/download-voice-models.ps1` | 本地 `faster-whisper-small` `model.bin` 仍需用户按需执行缓存脚本下载（不入 Git） |
| **M04 Agent 核心** | 5 `DONE`, 2 `PARTIAL` | **M4 已完成（`INTEGRATION_VERIFIED`）**：DAG `provider/model` 透传修复、领域专职路由（`SMART_HOME`/`EDUCATION`/`FAMILY`）、`CHILD` 角色敏感工具拦截 | — |
| **M05 多模型与知识库** | 2 `DONE`, 1 `RESERVED`, 1 `NOT_STARTED` | **M4 已完成（`INTEGRATION_VERIFIED`）**：扩展 XLSX/PPTX 解析、`LexicalCrossRerankProvider` 与 `/v1/rag/evaluate` Precision/Recall/MRR 检索评估 | — |
| **M06 插件与工具系统** | 3 `DONE`, 2 `PARTIAL` | **M7 (`T-056`) 已完成**：`JarvisPluginEntity`、`PluginRegistryController` 与 Web `#/family` 插件注册中心界面（独立启停/配置/自定义插件注册与卸载/内建模块防删双保险/前后端状态同步/权限与工具绑定） | — |
| **M07 智能家居** | 1 `DONE`, 3 `MOCK`, 3 `PARTIAL`, 1 `RESERVED` | Pre-M3 (`T-049`) 修复审批问题；**M4 (`T-053`) 已完成（`MOCK_VERIFIED`）**：`HomeAssistantWebSocketClient` 实时推送骨架、`InfraredDeviceAdapter`、历史能耗曲线（显式标注 `isSimulated`） | 真实 HA/IoT/摄像头硬件待用户接入（标 `MOCK_VERIFIED`/`RESERVED`） |
| **M08 3D 家庭数字孪生** | 3 `DONE`, 2 `PARTIAL`, 1 `BLOCKED` | **`T-050 = DEFERRED`**（严禁改现有 3D 业务代码）；阶段 6 独立调研 9 个开源项目并输出评估报告 | 等 Human Supervisor 确认 3D 视觉方案与真实户型图 |
| **M09 桌面小狗宠物** | 7 `NOT_STARTED`, 1 `BLOCKED` | **M3 已完成并提交（`01d6cb7`, `BASE_FRAMEWORK_DONE`）**；**M4 (`T-043`) 已完成摄像头宠物视觉隐私授权骨架（`MOCK_VERIFIED`/`RESERVED`，默认关闭需显式授权）** | `T-016` 等真实小狗照片；`T-043` 实流等摄像头 |
| **M10 儿童教育** | 7 `NOT_STARTED` | **M4 (`T-035`) 已完成（`INTEGRATION_VERIFIED`）**：独立儿童教育模块 + `CHILD` 权限沙盒（禁止控家/改预算/联网）+ 档案/出题/作答/错题闭环（Browser E2E PASS） | 暂无真实儿童档案时用隔离测试数据 |
| **M11 家庭管理** | 1 `DONE`, 1 `PARTIAL`, 3 `NOT_STARTED` | **M4 (`T-036`) 已完成（`INTEGRATION_VERIFIED`）**：家庭日程、`@Scheduled` 定时提醒、多端通知分发与 `#/family` 面板（Browser E2E PASS） | — |
| **M12 文件与知识管理** | 3 `DONE`, 2 `PARTIAL` | **M4 (`T-046`) 已完成（`INTEGRATION_VERIFIED`）**：文档 `category`/`tags` 元数据更新、在线 `/preview` 内容预览与权限校验 | — |
| **M13 多端客户端** | 3 `PARTIAL`, 4 `NOT_STARTED` | **M3 已完成 `T-015` Windows Electron**；**M5 已交付 `T-037` Android / `T-054` iOS 统一端 (`mobile/`) 与 `T-047` `#/control-panel` 玄关中控屏（E2E PASS）** | Android APK/iOS 真机签名受本地缺少 Android SDK/Xcode 限制如实标 `CODE_COMPLETE` |
| **M14 权限与安全** | 1 `DONE`, 4 `PARTIAL` | Pre-M3 修复审批隔离；M4 新增 `CHILD`；**M7 完成多家庭 `family_id` 隔离、单次邀请码加入（防重放 409 / 过期 410）、同家庭调权与最后管理员保护、`ModelBudgetService` 家庭级用量隔离、跨家庭篡改拦截（403）及 Web 多家庭治理面板** | — |
| **M15 部署与运维** | 4 `PARTIAL`, 4 `NOT_STARTED` | **M6 (`T-038`, `T-048`, `T-055`) 已完成**：Win 服务器运行套件（`D:\jarvis-server-runtime` 参数化）、真实 `mysqldump`+`SHA256SUMS` 备份与恢复演练 PASS、`SystemVersionController` 更新接口、Docker/Mini PC 迁移方案 | 本地无 Docker 引擎，`deploy/docker/` 诚实标 `CODE_COMPLETE` |

---

## 2. 外部依赖与真实硬件阻塞登记表

| 编号 | 阻塞事项 | 影响任务 | 当前处理策略 | 诚实状态上限 |
|---|---|---|---|---|
| `BLK-01` | 用户真实小狗照片缺失 | `T-016` | `T-051` 完成自然轮廓基础框架与替换接口 | `BASE_FRAMEWORK_DONE` |
| `BLK-02` | 用户认可的 3D 视觉方案与真实户型图 | `T-050`, `T-042` | 冻结主项目 3D 代码；阶段 6 输出独立评估报告 | `DEFERRED` |
| `BLK-03` | 真实 Home Assistant 实例与 IoT 硬件 | `T-053` | 基于 `VirtualIoTAdapter` + Mock HA HTTP/WS 测试 | `MOCK_VERIFIED` |
| `BLK-04` | 真实摄像头 RTSP / Frigate 视频流 | `T-043` | 预留接口、隐私开关与模拟测试 | `RESERVED` / `CODE_COMPLETE` |
| `BLK-05` | 本地缺少 Android SDK / Xcode / Apple 开发者账号 | `T-037`, `T-054` | 交付完整工程、单测与 Web 自适应验证 | `CODE_COMPLETE` |
| `BLK-06` | 本地缺少 Docker Desktop 引擎 | `T-048` | 交付完整 Dockerfile/compose/迁移脚本与静态语法核验 | `CODE_COMPLETE` |
