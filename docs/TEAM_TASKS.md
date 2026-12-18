# Project JARVIS｜研发团队任务看板与交接台账

> 本文件为活跃任务与近期交接入口；热态基线见 [CURRENT_STATE.md](./context/CURRENT_STATE.md)，生效决策见 [ACTIVE_DECISIONS.md](./context/ACTIVE_DECISIONS.md)，分层索引见 [CONTEXT_INDEX.md](./context/CONTEXT_INDEX.md)，产品连续性与新路线图见 [PRODUCT_ROADMAP.md](./product/PRODUCT_ROADMAP.md)，完整协议见 [多智能体研发团队执行协议 v1.3.md](./多智能体研发团队执行协议%20v1.3.md)。

---

## 1. 当前基线入口

- **当前阶段**：**已完成 Pre-M3～M7 全部软件研发阶段、阶段 6（`057dde7` / `87bfe0f`）与 M7 最终验收及前后端一致性收尾；全栈 5 模块回归全绿（`server` 59/59、`pytest` 71/71、`web` 8/8、`mobile` 3/3、`desktop` 5/5），待独立 Verifier 复核后执行 M7 收尾独立 Commit（不 Push）**（`T-050` 维持 `DEFERRED`，3D 业务代码保持零改动；`T-016` 待照片；外部阻塞诚实登记）。总控路线见 [MASTER-ROADMAP.md](./MASTER-ROADMAP.md)，总验收报告见 [MASTER-PROJECT-FINAL-ACCEPTANCE.md](./reports/MASTER-PROJECT-FINAL-ACCEPTANCE.md)，M7 终验报告见 [M7-FINAL-ACCEPTANCE-AND-GIT-REPORT.md](./reports/M7-FINAL-ACCEPTANCE-AND-GIT-REPORT.md)。
- **热态与决策**：完整当前基线、Git 状态、阻塞边界与生效技术决策见 [CURRENT_STATE.md](./context/CURRENT_STATE.md) 与 [ACTIVE_DECISIONS.md](./context/ACTIVE_DECISIONS.md)。
- **产品规划与连续性基线**：全项目历史连续性（**45 项历史追踪项**：T 系列 30 项 + 非 T 系列 15 项；39 项已完成并验收）、**52 项产品功能**完成度、追踪矩阵与 M3+ 重建路线图位于 [docs/product/](./product/PRODUCT_ROADMAP.md)。
- **历史归档（L3）**：`T-001`–`T-022` 全量任务、7 项历史遗留观察与 M2/M2.5 前期决策无损归档于 [TASKS_HISTORY_T001_T022.md](./context/archive/TASKS_HISTORY_T001_T022.md)。

---

## 2. 活跃、预留与待办任务看板

| 任务 ID | 所属里程碑 | 目标 | 逻辑负责人 | 依赖 | 允许改动范围 | 状态 | Verifier 结论 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| T-001～T-022 | M1 / M2 / M2.5 前期 | 已验收并提交的历史任务全量记录（含 `T-013-P1/P2/P3`、`T-017`–`T-022`，已提交至 `ec78eda`） | Coordinator + 各执行/验收角色 | — | 已无损归档至 [TASKS_HISTORY_T001_T022.md](./context/archive/TASKS_HISTORY_T001_T022.md) | **已归档** | **见归档明细** |
| T-014 | M3 语音交互 | Web 语音输入/播报/打断/连续对话、可替换双引擎（WS 全双工 + 浏览器原生）及 `/api/voice/status` + `download-voice-models.ps1` | `@frontend` + `@backend` + `@ai` + `@qa` | `T-013` | `web/`、`server/`、`ai-service/`、`deploy/` | **已完成并提交（`34132ac`）** | `web` build + test 4/4、`VoiceGatewayTests`、`Browser E2E` + **GO** |
| T-015 | M3 桌面端 | Windows 独立 Electron 桌面客户端（系统托盘、全局快捷键、开机自启、桌面通知、断网重连、自动更新接口、安装包 `Project JARVIS-0.3.0-win-x64.exe`） | `@desktop` + `@qa` | `M2` | `desktop/` | **已完成并提交（`107bae1`）** | `desktop` test 5/5、`--smoke-test` PASS、`dist:win` + **GO** |
| T-051 | M3 桌面小狗框架 | 透明置顶右下角悬浮窗、拖拽记忆、趴/坐/站自然动作状态机、8 态 JARVIS 联动与换肤接口（禁止拟人/穿衣） | `@desktop` + `@qa` | `T-015` | `desktop/` | **已提交（`01d6cb7`，`BASE_FRAMEWORK_DONE`）** | `desktop` test 5/5、`--smoke-test` 8 态 PASS + **GO** |
| T-016 | M3 桌面伙伴（待照片） | **预留编号（真实小狗形象还原）**：等待 Human Supervisor 提供真实小狗照片后替换 `desktop/assets/pet-skins/` | — | `T-051` + 真实照片 | `desktop/assets/` | **`BLOCKED`（等待用户真实小狗照片）** | — |
| T-023 | M2.5 前端 | **批次 G：Web 统一工作流、多模型与知识库管理界面**（已提交至 `dee77b7`） | `@frontend` + `browser` + `@verifier` | `T-018, T-019, T-020, T-022` | `web/` | **已完成并提交（`dee77b7`）** | 独立 Verifier **GO**（`7 PASS / 0 FAIL`）；Browser E2E 全通 |
| T-024 | M2.5 整体验收 | **批次 H：全链路集成回归、安全测试与总验收**（含敏感动作提示修复、`coordinator_summary` 成本归属修复、ADMIN 路由与 DAG 重试 Browser E2E，已提交至 `4469a16`） | Coordinator + `browser` + `@verifier` | `T-023` | `ai-service/`、`server/`、`web/`（已收口） | **已完成并提交（`4469a16`）** | `pytest` 62、`mvn test` 40、`tsc/build` PASS；Browser E2E & 独立 Verifier **GO** |
| T-025 | 上下文治理 | 建设 `docs/context/` 热数据入口、无损归档 `T-001`–`T-022` 历史交接、瘦身 `TEAM_TASKS.md` 并保持轻量 `GEMINI.md` | Coordinator + `@verifier` | `ec78eda` | `docs/context/`、`docs/TEAM_TASKS.md`、`GEMINI.md` | **已完成（7b2a73e 追认 + 09c6e6f 收口）** | T-025/T-026 联合实质核验 11/11 PASS；路径 B 追认最终 **GO** |
| T-026 | 上下文治理 | 新增 `jarvis-context-handoff` 技能、子 Agent 最小 Brief 模板与 `context-hygiene.md`，升级现有 4 个 Skills | Coordinator + `@verifier` | `T-025` | `.agents/skills/`、`.agents/rules/context-hygiene.md` | **已完成（7b2a73e 追认 + 09c6e6f 收口）** | T-025/T-026 联合实质核验 11/11 PASS；路径 B 追认最终 **GO** |
| T-027 | M4 模型预算熔断 | 模型预算阈值表与 `ModelBudgetService` 实时日/月预算熔断（继承 `model_usage_logs`） | `@backend` | `T-024` | `server/`、`docs/db/` | **M4 已实现并实测（待 Verifier 与提交）** | `M4CapabilitiesTests` PASS |
| T-028 | 上下文治理（并入 `P-M4`） | 新窗口冷启动实测与跨聊天恢复（**继承 `T-025`/`T-026` 与现有会话/记忆/知识库/任务状态**，不重复建独立记忆系统） | — | `T-026, T-027` | 只读实测 | **暂缓（未批准实施）** | — |

| T-029 | P0 审计继承 | 全量审计、历史需求继承矩阵、开源选型扩展、架构与契约冻结 | Coordinator + Architect | `4469a16` | `docs/` | **已完成并验收** | **GO**（Verifier 核查 PASS） |
| T-030 | P2 智能家居 | 增量 6 表 SQL 迁移、`VirtualIoTAdapter`（11 房/26 设备/8 场景）与 `PendingAction` 敏感审批闭环 | `@backend` + `@verifier` | `T-029` | `docs/db/`、`server/.../smarthome/` | **已完成并验收** | `mvn test` 45/45 + **GO** |
| T-031 | P2 智能家居 | `HomeAssistantAdapter`（AES-GCM Token 脱敏）、SSE 事件流与摄像头/能源/户型后端接口 | `@backend` + `@verifier` | `T-030` | `server/.../smarthome/` | **已完成并验收** | `SmartHomeAndFloorPlanTests` + **GO** |
| T-032 | P2 智能家居 | Web 智能家居控制台（`SmartHomePage.tsx`）+ 修复 `T-024` `MEMBER` 按钮置灰观察项 | `@frontend` + `browser` | `T-030, T-031` | `web/src/` | **已完成并验收** | Browser E2E PASS + **GO** |
| T-039 | P2 AI 工具 | 新增 4 个智能家居治理工具（含门锁/总闸升级 `PendingConfirmation`）并接入 `ChatService` | `@ai` + `@backend` | `T-030` | `ai-service/`、`server/` | **已完成并验收** | `pytest` 66/66 + **GO** |
| T-040 | P3 3D 数字孪生 | Three.js 强解耦 `home3d/` 引擎、4 套视觉风格预设与 `docs/test.jpg` 示例户型建模 | `@frontend` (3D) | `T-029` | `web/src/home3d/` | **已完成并验收** | 解耦核查 PASS + `npm run build` PASS |
| T-041 | P3 3D 数字孪生 | 3D 交互页（`Home3DPage.tsx`）、SSE 状态联动、设备控制抽屉与真实户型上传校准底座 | `@frontend` + `browser` | `T-031, T-040` | `web/src/` | **已完成并验收** | Browser E2E (WebGL/风格/控制) + **GO** |
| T-042 | P3（后续） | 真实新房户型 1:1 校准、装修点位预演与案例视频参考视觉迭代 | — | `T-041` + 用户素材 | `web/src/home3d/` | **等待用户提供真实户型/参考素材** | — |
| T-049 | Pre-M3 安全加固 | 修复 `MEMBER` 自批门锁/总闸越权、审批过期/并发防重/失败回滚、离线设备拒控、`verifySsl` 与数字强转、前端滑块同步及语音家居摘要 | `@backend` + `@frontend` + `@qa` + `@verifier` | `P0-P3` | `server/`、`ai-service/`、`web/src/`（禁改 `home3d/`） | **已完成并提交（`b1cb294`）** | `mvn test` 51/51、`pytest` 67/67、`web build` PASS、Browser E2E + **GO** |
| T-050 | P3 遗留（**暂缓**） | 3D 户型校准联动、PDF 叠加边界与 3D 文档对齐（**仅允许阶段 6 独立目录调研，严禁改现有 3D 业务代码**） | — | `T-041` | 禁止修改 `web/src/home3d/*` 与 `Home3DPage.tsx` | **`DEFERRED`（不影响 M3/M4 推进）** | — |
| T-034, T-035, T-036, T-043, T-046, T-052, T-053 | M4 AI 与智能家居深化 | Claude/Gemini/Grok 适配器、DAG 专职角色与 `provider` 透传、XLSX/PPTX 与 Rerank 评估、KB 分类/预览、儿童教育与 `CHILD` 隔离、家庭日程/通知、HA WebSocket/红外/模拟能源、宠物视觉隐私授权 | `@ai` + `@backend` + `@frontend` + `@qa` | `M3` | `docs/db/`、`ai-service/`、`server/`、`web/src/` | **已完成并提交（`7e38927`/`870e0c0`/`721245c`）** | `mvn test` 55/55、`pytest` 71/71、`web build & test` 4/4、`desktop test` 5/5、`#/family` E2E + **GO** |
| T-037, T-054, T-047 | M5 移动端与玄关中控屏 | 统一设备会话与 `/api/auth/{refresh,sessions}`、`mobile/` Android/iOS/Tablet 统一客户端、Web `#/control-panel` 横屏触控中控屏（含触控锁定、室温/光线联动与模拟能源标识） | `@backend` + `@frontend` + `@mobile` + `@qa` | `M4` | `docs/db/`、`server/`、`mobile/`、`web/src/` | **已完成并提交（`6956a75`/`8914cd2`/`6e5f419`；原生 APK/IPA 标 `CODE_COMPLETE`）** | `M5MobileSessionTests`、`mobile` build+test 3/3、`#/control-panel` E2E PASS（0 error） |
| T-038, T-048, T-055 | M6 服务器部署/备份/更新 | `deploy/prod-win10/`（参数化 `-RuntimeRoot`、启停/自启/看门狗）、`backup-jarvis.ps1`+`restore-jarvis.ps1` 真库备份恢复演练、`SystemVersionController` 更新接口、`deploy/docker/` 迁移包 | `@devops` + `@backend` + `@qa` | `M5` | `deploy/prod-win10/`、`deploy/docker/`、`server/` | **已完成并提交（`1b7bfb3`/`407e9a4`/`2c6fb8d`；Docker 标 `CODE_COMPLETE`）** | AST 10 脚本 PASS、临时库真备份恢复 `2:m6-drill-alpha,m6-drill-beta` PASS、`M6SystemVersionTests` PASS |
| T-056 | M7 多家庭与插件架构 | `V20261217_05` 迁移、多家庭创建/单次邀请/角色治理与跨家庭数据/预算隔离、`PluginRegistryController` 模块化启停、自定义扩展插件与 Web 前端一致性控制台 | `@backend` + `@frontend` + `@qa` | `M6` | `docs/db/`、`server/`、`web/src/` | **已验收并收尾（`80523ca`/`9c1bc7a` + M7 收尾 Commit）** | `M7PlatformPluginTests`、`pluginState.test.ts` 与全栈 5 模块回归 PASS + **GO** |
| 3D-EVAL, FINAL-DOCS | 阶段 6（收官） | 独立目录 `research/3d-visual-evaluation/` 核验 9+4 个 3D 开源项目、`3D-ENGINE-VISUAL-UPGRADE-EVALUATION.md`（保持 `T-050 = DEFERRED`）+ 第十六章全套总交付文档 | Coordinator + `@research` + `@verifier` | `M7` | `research/`、`docs/`（禁改 `web/src/home3d/`） | **已提交（`057dde7`/`87bfe0f`；3D 浏览器截屏因 429 配额标 `PARTIAL`）** | `server` 59/59、`pytest` 71/71、`web` 8/8、`mobile` 3/3、`desktop` 5/5、`home3d/` 零改动 |
| P-HOME-3D | 体验驱动专项增强 | 基于真实四室两厅两卫 130.1㎡ 户型重构 Home 3D 视觉表现与流畅度，落盘 `UnifiedHouseModel` v2、后端版本历史/409 乐观锁、Adaptive/High-Balanced-Tablet 分档与轻量“户型与同步”抽屉 | `@backend` + `@frontend` + `@qa` + `@verifier` | `M7` | `docs/db/`、`server/.../smarthome/`、`web/src/`、`docs/contracts/`（零改参考仓） | **已验收（Verifier GO）并纳入阶段性统一提交（不 push）** | `mvn test` 63/63、`web` 13/13、Chrome CDP 实测与 6 截图 + **GO** |

### 2.1 M2.5 收口遗留与后续观察（已转入 `docs/product/FEATURE_TRACEABILITY.md`）
- **`T-024` 观察项 1（已修复）**：`web/src/pages/ModelsPage.tsx` 场景路由“保存策略”按钮已补充 `disabled={!isAdmin || isSaving}`。
- **`T-024` 观察项 2**：`docs/learning/` 尚缺 `T-024` 集成回归复盘文档，后续可按需补记。

---

## 3. 个人技术学习入口

- **学习归档与进度矩阵**：原 `3.1`–`3.3`（11 篇 `docs/learning/` 技术文档、掌握矩阵与 5 项待学习队列）已完整迁移至 [LEARNING_TRACKER.md](./context/archive/LEARNING_TRACKER.md)，对应教材正文位于 `docs/learning/`。

---

## 4. 最近交接摘要（完整历史见归档）

> 历史全量交接（`T-001`–`T-022`）见 [HANDOFF_ARCHIVE_T004_T022.md](./context/archive/HANDOFF_ARCHIVE_T004_T022.md)。本节仅保留最近 2 轮精简交接。

### 2026-12-18｜P-HOME-3D｜Home 3D 高精度视觉升级、交互性能优化与统一户型同步（已验收 Verifier GO，纳入阶段性提交）
- **交付范围**：`V20261218_01` 户型历史版本表、`SmartHomeService`/`Controller` 乐观锁（409）与版本恢复/设备绑定同步接口、`FloorPlanVersionSyncTests`、`web/public/floorplans/real-4br-spec.json`、统一数据模型 `jarvis.house.v2` 与闭环多边形求解器、`Home3DEngine`（正交默认视角/拖拽跳过 Raycast/静态阴影烘焙/动态降载）、高精家具与 `Adaptive` 主题、轻量“户型与同步”抽屉，以及 `M07-M08` 跨端契约同步。
- **实测证据**：`mvn.cmd test` 63/63 PASS、`web build + test` 13/13 PASS、`pytest` 73/73 PASS；真实 Chrome CDP（`AMD Radeon RX 6600 XT`，0 console errors）桌面 High/Balanced 持续拖拽 120 FPS、模拟平板 CPU 4× 拖拽 67.8 FPS / 触摸 56.2 FPS（P5 22.6–29.5 FPS，DrawCalls 344–406 已诚实披露）、10 轮进出 GPU 资源 `geometries 360->360`/`textures 17->17`、同步 A–F 全通与 6 视角真机截图留证；独立 Verifier **GO**，已按用户授权纳入本地阶段性提交（不 push）。

### 2026-12-15｜全项目连续性审计、定点修订与路线图重建（待审阅）
- **交付范围**：新建并修订 `docs/product/` 下 5 份核心文档（[PROJECT_CONTINUITY_REGISTER.md](./product/PROJECT_CONTINUITY_REGISTER.md)、[PRODUCT_FEATURE_CATALOG.md](./product/PRODUCT_FEATURE_CATALOG.md)、[FEATURE_COMPLETION_MATRIX.md](./product/FEATURE_COMPLETION_MATRIX.md)、[PRODUCT_ROADMAP.md](./product/PRODUCT_ROADMAP.md)、[FEATURE_TRACEABILITY.md](./product/FEATURE_TRACEABILITY.md)），并同步更新 `CURRENT_STATE.md`、`CONTEXT_INDEX.md` 与本文件至 `4469a16` 基线。
- **规划核心**：明晰 **45 项历史追踪项**（T 系列 30 项 + 非 T 系列 15 项；39 项已完成并验收）与 **52 项产品功能**统计口径；确认智能家居核心方向属 A 类（HA 方案待评估、硬件清单待深化、`T-029`～`T-032` 待批）；解耦 `T-015`/`T-016`；明确 `T-027`～`T-038` 成果继承关系与 `T-027`/`T-028` 暂缓保护；待 Human Supervisor 最终批准。

### 2026-12-15｜T-024｜M2.5 全链路集成回归与收尾提交（已提交 `4469a16`）
- **交付范围**：共提交 9 个文件（`ai-service/` 4 文件、`server/` 2 文件、`web/src/` 3 文件），完成敏感操作重复触发防护、DAG 步骤重试基数与 `max_retries` 预算修复、`PENDING`/`FAILED` 用量日志修正、`coordinator_summary` 真实模型与 `UNKNOWN` 成本归属修复，以及 ADMIN 路由与 DAG 重试真实 Browser E2E。
- **验收证据**：`pytest` 62 passed、`mvn test` 40 passed、`tsc --noEmit` 与 `npm run build` 退出码 `0`、Browser E2E 全通、独立只读 `@verifier` 给出 **GO**。

### 2026-12-17｜M3 里程碑完成（Web 语音交互 + Windows Electron 桌面端 + 小狗桌面宠物框架）
- **交付范围**：
  - `T-014` Web 语音交互：`ai-service/app/main.py`（`/v1/voice/status`）、`VoiceController.java`（`/api/voice/status`）、`deploy/download-voice-models.ps1`、`web/src/voice/{types.ts,voiceEngine.ts}`（`WsVoiceEngine` + `BrowserSpeechEngine` 可替换双引擎、连续对话、插话打断、暂停/继续/停止、设备选择、状态广播）、`VoiceControlBar.tsx`、`ChatWorkflowPage.tsx`；
  - `T-015` Windows 桌面端：`desktop/`（Electron + TS 独立桌面应用，托盘、全局快捷键、开机自启、桌面通知、迷你悬浮窗、断网重连、自动更新预留、Windows NSIS/便携版安装包 `Project JARVIS-0.3.0-win-x64.exe`）；
  - `T-051` 桌面小狗基础框架：`desktop/renderer/pet.*` + `desktop/src/petState.ts` + `desktop/assets/pet-skins/`（透明置顶右下角、拖拽、趴/坐/站自然动作、8 态 JARVIS 联动，严格非拟人/不穿衣，状态标 `BASE_FRAMEWORK_DONE`；`T-016` 维持 `BLOCKED` 等真实照片）。
- **实测证据**：`mvn test` PASS、`pytest` 67/67 PASS、`web` build + test 4/4 PASS、`desktop` test 5/5 + Electron `--smoke-test` PASS（8 态）+ `dist:win` 生成 EXE、Browser E2E (`#/chat` 语音控制栏) PASS（0 console error）。

### 2026-12-17｜Pre-M3 收尾（`T-049` 安全加固与主控台账建立）
- **交付范围**：
  - 主控台账：`docs/MASTER-ROADMAP.md`、`docs/MASTER-REQUIREMENTS-COVERAGE.md`、`docs/MASTER-AUTODEV-EXECUTION-PLAN.md`、`docs/MASTER-RELEASE-AND-GIT-LOG.md`；
  - `T-049` 后端：`WorkspaceController.java`、`WorkspaceService.java`（ADMIN/MEMBER 权限隔离、`expiresAt` 410、`REQUIRES_NEW` 并发原子抢占、执行失败落 `FAILED`）、`SmartHomeService.java`（离线 409 拒控、场景跳过离线、同设备待审批防重、HA 亮度安全解析）、`VirtualIoTAdapter.java`、`HomeAssistantAdapter.java`（`verifySsl` 与安全数字解析）、`ChatService.java` / `VoiceWebSocketHandler.java` / `ai-service/app/main.py`（语音 `smart_home_summary` 上下文）；
  - `T-049` 前端：`DeviceControlPanel.tsx`（滑块同步与离线禁用）、`types.ts`、`SmartHomePage.tsx`（管理员审批限制）；严格零改动 `web/src/home3d/*` 与 `Home3DPage.tsx`。
- **实测证据**：`mvn.cmd test -q` 51/51 PASS（含 `T049SmartHomeSecurityTests` 6 项）；`pytest -q` 67/67 PASS；`npm run build` PASS；Browser E2E (`http://127.0.0.1:5173`) 全通（0 console error）；`T-050` 保持 `DEFERRED` 并确认对 M3 无阻塞依赖。
