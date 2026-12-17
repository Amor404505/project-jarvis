# Project JARVIS｜P-ALL 全平台总任务拆分与进度台账（Master Plan）

> **治理原则**：严格继承 `T-001`–`T-028` 与 `A1`–`A14` 原始定义（严禁篡改预留编号 `T-014`–`T-016` 及暂缓编号 `T-027`–`T-028`）；新增阶段任务从 `T-029` 起顺序编排。

---

## 1. 分阶段任务总表（P0–P7）

| 任务编号 | 所属阶段 | 任务名称 | 需求来源 | 前置依赖 | 负责角色 | 核心交付物与涉及范围 | 验收标准 | 当前状态 |
|---|---|---|---|---|---|---|---|---|
| **T-001～T-013-P2, T-017～T-026, A1～A14** | 历史基线 | M1、M2 网关/引擎、M2.5 多模型/RAG/多 Agent/前端、上下文治理 | `req §2–§4, §12–§13` | — | 已完成历史团队 | 全栈基线代码、`docs/context/`、`.agents/` | 已提交 `master` (`4469a16`)，62 pytest + 40 mvn PASS | **已完成并验收** |
| **T-013-P3 / T-014 / T-033** | P-M3B（语音闭环） | 离线 ASR 缓存解阻、Web 语音交互前端（`T-014` 预留）与离线 TTS/抗噪 | `req §4` / M03 | `T-012` | AI + Frontend + Verifier | `ai-service/app/voice/`、`web/` 语音 UI | 真麦采集 -> ASR -> Agent -> `tts_segment` 播放与打断 | **部分完成（`T-014` 预留未启动）** |
| **T-015** | P-M3C（桌面底座） | Windows 独立桌面应用基座（Tauri 2、Web 承载、悬浮窗、状态订阅，**不阻塞于照片**） | `req §2.1, §5` / M09, M13 | M2.5 | Desktop + Verifier | `desktop/` 工程、悬浮窗口与状态订阅 | 桌面端可启动连后端，悬浮窗不阻鼠标 | **预留（未启动）** |
| **T-016** | P-M3C（桌面小狗） | 桌面真实小狗伙伴外观还原与自然动作（禁拟人/穿衣，待照片） | `req §5` / M09 | `T-015` + 真实照片 | Desktop + Design | 小狗视觉素材与自然状态机 | 外观符合真实小狗照片且不拟人 | **预留（等待用户提供照片）** |
| **T-027** | P4（成本治理） | 基于 `model_usage_logs` 的预算阈值、熔断与生命周期 Hooks | 研发/成本治理 | `T-019`, `T-026` | Backend + Coordinator | 预算熔断策略与 Hooks | 超限预警/降级拦截 | **暂缓（未批准实施）** |
| **T-028** | P4（恢复实测） | 新窗口冷启动实测与跨聊天恢复（继承 `T-025`/`T-026`） | `req §2.1, §3.1` | `T-026`, `T-027` | Coordinator + Verifier | 只读冷启动实测报告 | 跨会话准确还原状态 | **暂缓（未批准实施）** |
| **T-029** | **P0** | 项目全量审计、历史需求继承矩阵、开源选型扩展、架构与契约冻结 | P-ALL §二, §十二, §十七 | `4469a16` | Coordinator + Architect | `historical-requirements-inheritance.md`、`open-source-project-reference-list.md`、`SYSTEM_ARCHITECTURE.md`、`M07-M08-smarthome-3d-contract.md`、`3D_HOME_ARCHITECTURE.md` | 文档与实际代码 100% 一致，历史需求 0 丢失 | **已完成（本波次 P0）** |
| **T-030** | **P2** | M07 智能家居增量 SQL 与统一设备抽象/虚拟 IoT 沙盒/敏感审批闭环 | P-ALL §三 M07 | `T-029` | Backend + Verifier | `docs/db/V20261217_01*`、`server/.../smarthome/`、`SmartHomeAndFloorPlanTests.java` | 11 房/26 虚拟设备/8 场景初始化、门锁总闸走 `PendingAction` 审批、能源聚合、单测全绿 | **已完成并验收** |
| **T-031** | **P2** | Home Assistant REST 适配器、SSE 实时推送与摄像头/能源后端接口 | P-ALL §三 M07 | `T-030` | Backend + Verifier | `HomeAssistantAdapter.java`、`SmartHomeEventBroker.java`、HA 配置加密脱敏 | Token AES-GCM 加密不回显、MEMBER 403、SSE 事件实时到达 | **已完成并验收** |
| **T-032** | **P2** | Web 智能家居控制台（设备/场景/电竞房/能源/HA 配置/摄像头预留）+ `T-024` 观察项修复 | P-ALL §三 M07 | `T-030`, `T-031` | Frontend + QA | `SmartHomePage.tsx`、`ModelsPage.tsx`（修复 `MEMBER` 按钮置灰） | 前后端联调真实控制、敏感审批与 Browser E2E PASS | **已完成并验收** |
| **T-039** | **P2** | AI Agent 智能家居 4 大治理工具接入与敏感设备强制升级拦截 | P-ALL §三 M01, M05, M07 | `T-030` | AI Agent + Backend | `ai-service/app/tools/registry.py`、`schemas.py`、`orchestrator.py`、`ChatService.java`、`test_smart_home_tools.py` | 4 工具单测通过，门锁/总闸触发 `PendingConfirmation` | **已完成并验收** |
| **T-040** | **P3** | M08 3D 家庭数字孪生强解耦引擎（`home3d/`）与 `docs/test.jpg` 示例户型建模 | P-ALL §四 M08 | `T-029` | 3D Developer | `web/src/home3d/`（`Home3DEngine`、`sampleFloorPlan`、`stylePresets`、`materials`、`furnitureBuilder`、`assetRegistry`） | 4 套视觉风格切换、精致家具与灯光、模型/业务完全解耦 | **已完成并验收** |
| **T-041** | **P3** | 3D 数字孪生交互控制台（`Home3DPage.tsx`）、SSE 状态联动与户型图上传校准弹窗 | P-ALL §四 M08 | `T-031`, `T-040` | 3D + Frontend + QA | `Home3DPage.tsx`、`App.tsx`、户型上传与版本激活 API | 点击 3D 设备控制并实时反哺画面、切换 11 房视角无卡顿、Browser E2E PASS | **已完成并验收** |
| **T-042** | **P3（后续）** | 真实新房户型解析/校准深化、装修点位预演与用户案例视频视觉迭代 | P-ALL §8.3.3, §8.5, §8.6 | `T-041` + 用户真实户型/视频 | 3D Developer + Frontend | 点位布线图层、视频参考视觉迭代 | 真实户型 1:1 校准与视觉迭代验收 | **待用户提供真实户型/参考素材** |
| **T-034** | **P4** | Ollama 本地推理实测、多模态视觉输入链路、ONNX 向量、`pdfplumber` 与记忆生命周期 | P-ALL M02, M06 | `M2.5` | AI + Backend | `OpenAICompatProvider`、视觉载荷、ONNX/`pdfplumber` | 离线 Ollama 与视觉对话 E2E 通过 | **待后续波次启动** |
| **T-043** | **P4** | M09 宠物视觉识别引擎（姿态/进食/玩耍置信度检测、隐私删存）与摄像头接口联动 | P-ALL M09 | `T-031`, `T-016` | Vision Developer + AI | 宠物视觉服务与隐私设置 | 置信度标注准确、不提供医疗诊断 | **待后续波次启动** |
| **T-035 / T-044** | **P5** | M10 儿童教育与互动学习系统（分龄分科出题批改、错题本、家长控制与权限隔离） | P-ALL M10, M14 | `M2.5` | Education + Backend + Frontend | 教育模块与 `CHILD` 沙盒权限 | 引导式解题生效、家长时长/内容限制不可绕过 | **待后续波次启动** |
| **T-036 / T-045** | **P5** | M11 家庭管理增强（家庭日程、提醒推送、设备维护记录与事务分配） | P-ALL M11 | `M2.5` | Backend + Frontend | 日程提醒服务与推送渠道 | 到点通知与家庭协作记录闭环 | **待后续波次启动** |
| **T-046 / T-037 / T-047** | **P6** | M12 文件知识库增强 + M13 移动端/平板/玄关中控屏自适应端与跨端同步 | P-ALL M12, M13 | `P2`–`P5` | Frontend + Mobile | 文件预览摘要、平板玄关中控视图、移动入口 | 局域网平板中控屏与跨端会话同步可用 | **待后续波次启动** |
| **T-038 / T-048** | **P7** | M15 家庭 Mini PC Docker Compose 部署、Caddy 反代、健康监控、备份恢复与最终验收 | P-ALL M15, §十八 | 全部前置模块 | DevOps + QA + Verifier | Docker 编排、备份恢复脚本、全量回归与验收报告 | 容器一键起停、备份恢复演练与总验收 GO | **待后续波次启动** |
