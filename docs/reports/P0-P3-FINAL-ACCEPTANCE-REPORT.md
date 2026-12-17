# Project JARVIS｜P0–P3 第一轮正式验收报告（P0-P3-FINAL-ACCEPTANCE-REPORT）

> **验收日期**：2026-12-17  
> **Git 基线**：`master` 分支 `HEAD = 4469a16`（`feat(jarvis): complete T-024 integration regression`），标签 `v0.1-mvp`（`d5a03e0`）  
> **工作区保护状态**：本轮验收严格遵守只读代码审计与保护现存资产原则，**未修改任何业务源代码、未覆盖任何历史文档或未知文件、未执行 `git commit`/`push`/`reset --hard`**。  
> **综合验收结论**：**CONDITIONAL GO（条件放行，须先修 `T-049`/`T-050` 后方可进入 M3）**（核心功能底座真实可用且自动化测试全绿，但独立 Verifier 核实存在 **1 项高危权限越权 `P2-C1`** 与审批/校验/同步等遗留项，且本轮未重跑浏览器 E2E，不满足无条件放行，严禁跳过修复直接启动 M3）。

---

## 1. Git 工作区与已有证据复核边界

### 1.1 Git 分支与工作区盘点
- **当前分支**：`master`（保留 2 个历史 subagent worktree：`subagent-BE-Exec-...-dd62702b`、`subagent-T-022-AI-Scheduler-...-58ed8aaf`）。
- **既有未提交改动（P0–P3 交付与用户资产）**：
  - 已跟踪修改（19 个文件，`+1707 / -68` 行）：`README.md`、`ai-service/app/{models/schemas.py,orchestrator.py,tools/registry.py}`、`docs/{TEAM_TASKS.md,context/CONTEXT_INDEX.md,context/CURRENT_STATE.md,open-source-project-reference-list.md}`、`server/.../{ChatService.java,ToolConfigService.java,WorkspaceService.java,AgentCoreTests.java}`、`web/{package.json,package-lock.json,src/App.tsx,src/api.ts,src/pages/ModelsPage.tsx,src/styles.css,src/types.ts}`。
  - 未跟踪文件（50 个文件）：含 `docs/product/*`（5 份）、P0 文档（6 份）、`docs/db/{V,R}20261217_01*`、`server/.../smarthome/*`（20 文件 + `SmartHomeAndFloorPlanTests.java`）、`ai-service/tests/test_smart_home_tools.py`、`web/src/home3d/*`（7 文件）、`web/src/pages/{Home3DPage.tsx,SmartHomePage.tsx}`、`web/src/components/{DeviceControlPanel.tsx,EnergyDonutCard.tsx}`、`web/public/floorplans/sample-test-floorplan.jpg`、`docs/testing/P0-P3-VERIFICATION-REPORT.md` 以及用户资产 `docs/test.jpg`、`docs/dfc26b2ceae0552fc1219cd8125d3d5e.mp4`、`docs/项目设计执行方案.txt`。
- **密钥隔离核查**：`git ls-files .env` 返回空，`.gitignore` 已屏蔽 `.env`、`.env.local`、`logs/`、`data/`、`target/`、`.venv/`。

### 1.2 本轮独立复验执行记录（2026-12-17）

| 核验维度 | 实际执行命令 / 方法 | 实测结果 | 证据边界说明 |
|---|---|---|---|
| **Java 后端测试** | `D:\dev-tools\maven\bin\mvn.cmd test -q`（目录：`server/`） | **45 passed / 0 failed / 0 errors / 0 skipped**（耗时 21.7s，exit 0） | 本轮亲自重跑 `surefire-reports` 全量核对：`AgentCoreTests`(5), `JarvisApplicationTests`(9), `KnowledgeBaseTests`(4), `ModelManagementTests`(6), `ModelRoutingAndUsageTests`(4), `MultiAgentIntegrationTests`(6), `SmartHomeAndFloorPlanTests`(5), `VoiceGatewayTests`(6) |
| **Python AI 测试** | `.\.venv\Scripts\python.exe -m pytest -q`（目录：`ai-service/`） | **66 passed / 0 failed**（耗时 57.24s，exit 0） | 本轮亲自重跑，含 `test_smart_home_tools.py` 4 项及 M1/M2/M2.5 全部回归 |
| **Web 前端构建** | `npm run build`（`tsc -b && vite build`，目录：`web/`） | **PASS**（耗时 3.03s，1622 modules，exit 0） | 本轮亲自重跑；存在非阻断的 Vite 大包提示（`index-*.js` 1,032.04 kB，因 Three.js 未拆 chunk） |
| **实时浏览器 E2E** | 核查 `docs/testing/P0-P3-VERIFICATION-REPORT.md` | **历史前序证据 PASS**（`http://127.0.0.1:5173`） | 本轮未重新拉起本地服务执行二次 Browser E2E，故将实时 UI 交互标记为**继承前序 E2E 证据（本轮代码+单测复核）**，严禁冒充本轮重跑 |

---

## 2. P0：历史需求与架构验收（2.1）

### 2.1 检查对象核对
已逐一核对全部 6 份文档：
- `docs/historical-requirements-inheritance.md`
- `docs/open-source-project-reference-list.md`
- `docs/architecture/SYSTEM_ARCHITECTURE.md`
- `docs/task-management/P-ALL-MASTER-PLAN.md`
- `docs/contracts/M07-M08-smarthome-3d-contract.md`
- `docs/3d-home/3D_HOME_ARCHITECTURE.md`

### 2.2 逐项验收结论

| 验收项 | 核查结论 | 事实依据与发现的偏差 |
|---|---|---|
| **1. 历史需求完整继承** | **PASS（基本完整）** | `T-001`–`T-028` 与 `A1`–`A14` 全部保留在 `historical-requirements-inheritance.md` 与 `TEAM_TASKS.md`，预留项 `T-014`/`T-015`/`T-016` 与暂缓项 `T-027`/`T-028` 未被篡改。 |
| **2. M01–M15 对应实现状态** | **PASS（部分模块待后续）** | M01/M02/M04/M05/M06/M07/M08/M12/M14 有明确代码；M03 有后端网关/引擎但缺 Web UI（`T-014`）；M11 仅有待办；M13 仅有 Web；M15 仅有开发脚本；M09/M10 尚未开发（完整统计见全项目覆盖报告）。 |
| **3. 架构与代码一致性** | **PARTIAL（存在文档滞后，记为 `P0-D3`）** | 主拓扑一致（React -> Spring Boot -> FastAPI -> MySQL/Qdrant，VirtualIoT/HA 隔离）。**但存在 4 处实现超前或不一致**：① `3D_HOME_ARCHITECTURE.md` 写 4 套视觉风格，实际 `stylePresets.ts` 实现 **5** 套（含新增 `cinema_dark`）+ 室内第一视角/逐间点亮/用电浮层/`h3d-pin` 浮标；② `M07-M08` 契约写 `POST/PUT /scenes` 允许 `ADMIN`/`MEMBER`，实际 `SmartHomeService.upsertScene:315` 强制 `requireAdmin`；③ `historical-requirements-inheritance.md` §2 仍标注 M07/M08 为“推进中”；④ `CURRENT_STATE.md` §2 未提及工作区内的 P0/P2/P3 代码变动。 |
| **4. 模块间独立性** | **PASS** | `web/src/home3d/` 零业务请求与 HA 耦合；`SmartHomeAdapter` 隔离虚拟 IoT 与 HA；`ai-service` 通过 `X-Internal-Token` 与 `SmartHomeService` 解耦；`requirements-voice.txt`/`requirements-rag.txt` 依赖隔离；`layered_memories` 与 `docs/context/` 双域物理隔离。 |
| **5. 只有文档、没有实际代码的功能** | **已识别（诚实记录）** | `T-014` Web 语音 UI、`T-015` Windows 桌面端、`T-016` 小狗伙伴、M09 宠物视觉、M10 儿童教育、M11 日程通知、M13 移动端/中控屏、M15 生产 Docker 部署、`T-027`/`T-028` 暂缓项、HA 真实设备与摄像头 RTSP 实时视频流（仅有 `PREVIEW_RESERVED` 占位）。 |
| **6. 代码已实现、文档未及时记录的功能** | **已识别（`P0-D3`）** | `Home3DEngine.ts` & `Home3DPage.tsx` 中的 `cinema_dark` 第 5 套风格、室内第一视角飞入漫游（`focusRoomInterior`）、“逐间点亮演示”（`LIGHT_SHOW_SEQUENCE`）、`EnergyDonutCard.tsx` 用电环图浮层及 `ProjectedDevicePin` 3D 悬浮状态标签尚未回写进 `3D_HOME_ARCHITECTURE.md`。 |
| **7. 旧任务遗漏或编号冲突** | **已识别（`P0-D1` & `P0-D2`）** | ① **编号冲突/漂移**：`docs/product/` 未更新同步，`PRODUCT_ROADMAP.md` 仍将智能家居记为“全栈零实现”且把 `T-029` 定义为智能家居开源评估，而 `P-ALL-MASTER-PLAN.md` 将 `T-029` 改为 P0 总审计并用 `T-035/T-044`、`T-036/T-045`、`T-037/T-047`、`T-038/T-048` 组合编号；② **模块口径差异**：`historical-requirements-inheritance.md` 写 M05=插件工具、M06=记忆知识库，而当前产品基线已明确 M05=多模型和知识库、M06=插件和工具系统。 |

---

## 3. P2：智能家居统一控制底座验收（2.2）

### 3.1 基础功能核验清单

| 检查项 | 真实状态 | 代码定位与实测依据 |
|---|---|---|
| **房间与设备初始化** | **PASS**（虚拟/Mock 底座） | `SmartHomeSeedService.java:53-195` `@PostConstruct` 幂等初始化 **11 房间**、**26 台虚拟设备**（含 2 台敏感设备 `front_door_lock`、`main_breaker` 与 2 台预留摄像头）、**8 预设场景**。 |
| **设备列表和详情** | **PASS** | `SmartHomeController.java:33-46`，支持按 `roomCode` 过滤，`toDeviceView` 派生 `isVirtual` 并附带 `state`、`capabilities`、`position3d`。 |
| **虚拟设备控制（灯/空调/窗帘/风扇/电视）** | **PASS**（模拟实现） | `VirtualIoTAdapter.java:49-175` 完整处理 `LIGHT`（开关/亮度/色温/RGB）、`AC`（模式/温度/风速/扫风）、`CURTAIN`（开合度/action）、`FAN`（开关/1-3档/摇头）、`TV`（开关/音量/信号源）及 `WASHER`/`PC_STATION`/`SWITCH`/`PLUG`，并按状态动态计算实时功率 `powerWatts`。 |
| **设备状态同步（前/后/DB）** | **PARTIAL（后端+SSE 通，前端滑块有小瑕疵 `P2-M4`）** | 后端 `SmartHomeService.applyAndPersistControl:233-267` 持久化到 `smart_home_devices` 并重算总电表功率后通过 `SmartHomeEventBroker` 推送 SSE；**缺陷 `P2-M4`**：`DeviceControlPanel.tsx:14-18` 仅用 `useState` 初值初始化滑块且 `Home3DPage.tsx:720` 未传 `key={selectedDevice.deviceKey}`，切换设备或外部 SSE 变更后滑块本地数值不会自动刷新。 |
| **场景管理与 `esports_mode`** | **PASS** | `SmartHomeSeedService.java:242-248` 定义 `esports_mode` 联动 4 台设备（`study_esports_pc`、`study_esports_light`、`study_ac`、`study_curtain`）；`SmartHomeAndFloorPlanTests.java:132-149` 实测 `executedCount=4` 且功率 > 300W。 |
| **能源聚合与设备日志** | **PASS**（估算/日志真实落库） | `SmartHomeService.buildEnergyOverview:404-477` 聚合分房/Top8设备功率、≥900W 告警及近 20 条 `smart_home_state_logs`；日用电量（`totalWatts * 8.5h`）与电费（`0.56 元/kWh`）为仿真估算公式。 |
| **AI Agent 智能家居工具** | **PARTIAL（聊天可用，语音上下文未注入）** | `ai-service/app/tools/registry.py:229-290` 注册 4 个工具（`list_smart_home_devices`、`control_smart_home_device`、`activate_smart_home_scene`、`get_smart_home_energy`），`test_smart_home_tools.py` 4/4 PASS；`ChatService.java:484-486` 注入 `smart_home_summary` 并通过 `applySideEffect:603-617` 落库。**缺口**：`ChatService.loadVoiceContext:626-713` 尚未注入 `smart_home_summary`。 |
| **重复操作稳定性** | **PARTIAL（普通设备幂等，敏感设备会生成重复审批单 `P2-M2`）** | 普通设备重复下发相同指令幂等；但敏感设备每次点击都会在 `createSensitivePendingAction` 新建一条 `PENDING` 记录，未做同设备待审批去重。 |
| **设备离线或调用失败反馈** | **FAIL（缺陷 `P2-M3`）** | `SmartHomeService.controlDevice:191` 仅校验 `device.isEnabled()`，**未校验 `device.isOnline()`**！当设备处于离线（`online=false`）时控制虚拟设备不仅未报错，反而被 `VirtualIoTAdapter` 强行置回 `online=true`（第 174 行）。 |

### 3.2 敏感设备审批与权限安全专项检查（重点发现）

| 安全检查项 | 结论 | 代码核查真相与隐患定位 |
|---|---|---|
| **门锁与主电箱总闸强制审批** | **PASS（均被拦截）** | `SmartHomeSeedService.java:133,137` 将 `front_door_lock` 与 `main_breaker` 设为 `sensitiveControl=true`；Web/API 入口 `SmartHomeService.controlDevice:197` 与 AI 入口 `registry.py:867-891` 均强制拦截生成 `PendingAction`（`SMART_HOME_SENSITIVE_CONTROL`）。 |
| **权限复核与 `MEMBER` 越权检查** | **FAIL（高危安全缺陷 `P2-C1`）** | **核心隐患**：`WorkspaceService.resolveAction:140` 仅按 `findByIdAndUserId(actionId, user.userId())` 校验审批人与发起人是否同一账号，**完全没有校验 `ADMIN` 角色**；同时 `SmartHomeController.controlDevice:74` 允许 `MEMBER` 调用敏感设备生成自己的 `PendingAction`。**结果**：普通 `MEMBER` 用户可自己申请开入户门锁或拉断主电箱总闸，然后自己调用 `/api/actions/{id}/resolve` 批准执行！这已在 `SmartHomeAndFloorPlanTests.java:76` 的测试逻辑中被侧面印证（`sh_admin_2` 为第 2 个注册用户，实际角色是 `MEMBER` 而非 `ADMIN`，却成功自批开了门锁）。另 `ModelsPage.tsx:1129` 路由保存按钮已正确补齐 `disabled={!isAdmin || isSaving}`，设备增删改与 HA 配置也已通过 `requireAdmin` 拦截 `MEMBER` 返回 403。 |
| **过期保护（TTL）** | **FAIL（缺陷 `P2-M1`）** | `PendingAction.java` 表及实体**无 `expiresAt` 字段**，`WorkspaceService.resolveAction` 无任何审批有效期校验。 |
| **防重复执行与防重放** | **PARTIAL（缺陷 `P2-M2`）** | 顺序重放已被 `!"PENDING".equals(action.getStatus())` 拦截；但缺乏 JPA `@Version` 乐观锁或数据库原子条件更新，高并发竞态重放存在极小窗口；且 `WorkspaceService.executeApprovedSmartHomeAction:277` `catch (Exception ignored)` 静默吞掉执行失败异常，导致审批单仍标为 `APPROVED`。 |

### 3.3 Home Assistant 适配层核验（无真实 HA 实例）

- **真实 Adapter 实现（PASS，REST 已通、WS 实时监听待补）**：`HomeAssistantAdapter.java` 完整实现 `/api/services/{domain}/{service}` 控制、`/api/` 探测与 `/api/states` 拉取；**待改进**：第 69 行 `((Number) cmd.get("brightness"))` 缺少安全数字解析（前端传字符串时可能 `ClassCastException`），且目前仅支持手动触发同步/探测，尚无基于 `syncIntervalSec` 的后台定时同步或 HA WebSocket 事件自动重连机制。
- **Token AES-GCM 加密与防泄露（PASS）**：`SmartHomeService.java:539` 调用 `ApiKeyCryptoService.encrypt()`（`AES/GCM/NoPadding` + 12 字节随机 IV + 128-bit Tag + SHA-256 派生密钥）入库；`toHaConfigView` 仅返回 `hasToken` + `tokenMask`，`MEMBER` 视图置空掩码；代码检索确认无日志打印明文 Token；连接失败仅抛出安全 HTTP 502/状态枚举（`NOT_CONFIGURED` / `AUTH_MISSING` / `AUTH_FAILED` / `UNREACHABLE`）。
- **Mock 与真实 HA 切换机制（PASS）**：`SmartHomeService.resolveAdapter:802` 按设备 `adapterType`（`VIRTUAL` / `HOME_ASSISTANT`）动态路由，两套适配器实现同一 `SmartHomeAdapter` 接口，上层业务与 3D 零感知。**声明：当前无真实 HA 实例，真实家庭设备尚未接入。**

---

## 4. P3：3D 家庭数字孪生验收（2.3）

### 4.1 核查范围与代码实证
已逐一核查 `web/src/home3d/` 全部 7 个文件（`Home3DEngine.ts`、`sampleFloorPlan.ts`、`stylePresets.ts`、`materials.ts`、`furnitureBuilder.ts`、`assetRegistry.ts`、`types.ts`）与 `web/src/pages/Home3DPage.tsx`。

| 验收要求 | 核查结论 | 事实依据与遗留说明 |
|---|---|---|
| **1–2. 3D 房屋加载与 11 个示例房间显示** | **PASS**（基于代码与前序 E2E） | `sampleFloorPlan.ts` 完整建模 11 个房间（`esports_study`、`north_mid_bedroom`、`kitchen`、`entryway`、`guest_bathroom`、`master_bathroom`、`dining_room`、`master_bedroom`、`south_bedroom`、`living_room`、`terrace`）与家具/设备锚点；WebGL 不可用时 `Home3DPage.tsx:620-625` 提供优雅降级提示。 |
| **3. 房间切换与镜头导航** | **PASS** | `Home3DEngine.ts:273-309` 实现全屋鸟瞰、俯视平面、11 房间平滑插值聚焦（`focusRoom`）与室内第一视角漫游（`focusRoomInterior`）。 |
| **4–5. 点击 3D 设备控制与状态实时同步** | **PASS**（带滑块同步小瑕疵 `P2-M4`） | Raycaster 射线点击 3D 模型及悬浮 `h3d-pin` 标签触发 `onSelectDevice` 打开右侧 `DeviceControlPanel`；控制后通过 `SmartHomeEventBroker` SSE 与 `syncDeviceStates` 实时更新 3D 灯光亮度/色温/RGB、窗帘、风扇、电视/电竞屏与功率看板。 |
| **6. 视觉风格热切换** | **PASS（超额实现 5 套）** | `stylePresets.ts` 实现 5 套预设（`cinema_dark`、`modern_warm`、`realistic_minimal`、`digital_twin_tech`、`stylized_3d`），`setStylePreset` 无需刷新页面即可重绘材质、灯光与 Bloom 光晕。 |
| **7–8. 户型图片上传入口与 PDF/PNG/JPG 校验** | **PARTIAL（缺陷 `P3-M1`）** | 仅 `ADMIN` 可见上传弹窗；`SmartHomeService.uploadFloorPlanImage:699-705` 清洗路径穿越并限制 `.png/.jpg/.jpeg/.pdf`。**缺陷 `P3-M1`**：① 后端仅校验文件名后缀而未校验文件头 Magic Bytes；② `Home3DEngine.rebuildOverlay:591` 使用 `THREE.TextureLoader` 加载底图，**无法将 `.pdf` 文件渲染为 3D 地面叠加纹理**（PDF 上传后叠加会失败）。 |
| **9. 尺寸校准功能** | **PARTIAL（缺陷 `P3-M2`）** | 弹窗支持录入名称、总宽（米）、总进深（米）并调用 `/api/smart-home/floor-plans` 入库激活；**缺陷 `P3-M2`**：`Home3DPage.tsx:390-401` 提交了硬编码的 `layout: SAMPLE_FLOOR_PLAN_LAYOUT`（`13.6×13.6`）且 `Home3DPage` 从未监听 `activeFloorPlan` 变化调用 `engine.loadFloorPlan(...)`，导致校准后的 `widthMeters`/`depthMeters` 保存入库却**不会实际改变 3D 场景与底图叠加尺寸**。 |
| **10. 示例户型明确标识** | **PASS** | 数据库 `isSample=true`，顶部徽标强制展示 `示例户型（基于 docs/test.jpg）· 非真实房屋`。 |
| **11. 3D 引擎与 HA/设备业务逻辑解耦** | **PASS（100% 干净）** | 对 `web/src/home3d/` 执行全量正则扫描（`fetch|axios|/api/|home_assistant|HomeAssistant|EventSource|smart-home`）命中 **0 条**；`assetRegistry.ts` 提供独立可替换资产注册表。 |

---

## 5. 验收问题汇总与拟修复任务清单（未获批准前不动代码）

| 编号 | 级别 | 所属阶段 | 问题描述 | 建议对应任务 |
|---|---|---|---|---|
| **`P2-C1`** | **高危安全** | P2 | `WorkspaceService.resolveAction` 未核验 `ADMIN` 角色，`MEMBER` 可自批门锁/总闸 | **`T-049`**（待批） |
| **`P2-M1`** | 中 | P2 | `PendingAction` 缺乏过期时间（`expiresAt`）校验 | **`T-049`**（待批） |
| **`P2-M2`** | 中 | P2 | 敏感审批缺 `@Version` 并发防重、缺同设备防重复生成、`executeApprovedSmartHomeAction` 静默吞异常 | **`T-049`**（待批） |
| **`P2-M3`** | 中 | P2 | 离线设备（`online=false`）仍可被虚拟控制并置回在线；HA 亮度类型强转缺少防护 | **`T-049`**（待批） |
| **`P2-M4`** | 中低 | P2 | `DeviceControlPanel.tsx` 滑块未随设备切换/SSE 更新；`loadVoiceContext` 未注入家居摘要 | **`T-049`**（待批） |
| **`P3-M1`** | 中 | P3 | 户型上传缺 Magic-Byte 文件头校验，且 `.pdf` 无法通过 `TextureLoader` 作为 3D 叠加底图 | **`T-050`**（待批） |
| **`P3-M2`** | 中 | P3 | `Home3DPage` 保存校准户型未更新 `layout` 尺寸也未调用 `engine.loadFloorPlan` 重绘 | **`T-050`**（待批） |
| **`P0-D1~D3`** | 低（治理） | P0 | `docs/product/`、`3D_HOME_ARCHITECTURE.md`、`M07-M08` 契约与实现/编号存在漂移 | **`T-050`**（待批） |

---

## 6. 独立只读 Verifier 正式复核结论

- **Verifier 会话**：`57386b50-39a7-4bd8-807f-1907dc84fa5a`（纯只读 `research` 子智能体，未参与 P0–P3 及本报告编写）
- **最终裁定**：**CONDITIONAL GO**
- **12 项审计维度结果（8 PASS / 3 FAIL / 1 待确认）**：
  1. 代码真实存在：**PASS**
  2. 功能实际可用：**待确认**（单测与前端构建全绿，但存在 `P3-M2` 校准未重绘、`P2-M4` 滑块滞后，且本轮未重跑浏览器 E2E）
  3. API 打通：**PASS**（语音上下文暂缺家居摘要）
  4. DB 一致：**PASS**（`V20261217_01` 仅增量 6 表+回滚脚本）
  5. 权限可靠：**FAIL**（`WorkspaceService.resolveAction:140` 仅校验 `findByIdAndUserId` 且无 `ADMIN` 核验，`MEMBER` 可自批门锁/总闸，同时 `ADMIN` 反而无法审批 `MEMBER` 发起的请求）
  6. 敏感操作安全：**FAIL**（除 `P2-C1` 外，`PendingAction` 缺 `expiresAt`（`P2-M1`）、缺 `@Version` 并发防重、执行异常被 `catch (Exception ignored)` 吞没仍标 `APPROVED`（`P2-M2`））
  7. 测试真实执行：**PASS**（`mvn test` 45/45、`pytest` 66/66、`npm run build` PASS；E2E 如实标为继承）
  8. 历史无回归：**PASS**
  9. 无 Mock 冒充真实：**PASS**
  10. 无 UI 无业务：**PASS**（`home3d/` 正则扫描 0 业务/HA 耦合）
  11. 无未记录缺失：**PASS**
  12. 无明显安全漏洞：**FAIL**（`P2-C1` 越权、`P2-M1/M2` 审批缺陷、`P2-M3` 离线误控；`.env` 未入库、Token 加密无泄露）
- **Verifier 补充核查发现**：
  - `WorkspaceService.resolveAction` 使用 `findByIdAndUserId`，导致逻辑双向错位：既允许 `MEMBER` 自批门锁/总闸，又阻断 `ADMIN` 代批 `MEMBER` 申请；
  - `HomeAssistantAdapter.java:36-38` 创建 `HttpClient` 未读取 `haConfig.isVerifySsl()`（默认严格校验，但用户在配置中关闭 SSL 校验实际不生效）；
  - `HomeAssistantAdapter.java:69` 对 `brightness` 直接强转 `(Number)` 缺少类型防护。
- **M3 准入裁决**：**严禁跳过修复直接进入 M3**。须经 Human Supervisor 批准后优先完成 `T-049`（含 `resolveAction` 跨用户 `ADMIN` 审批与 `verifySsl` 处理）与 `T-050`，并重跑全量单测、构建及**新一轮真实 Browser E2E**，全部 PASS 后方可启动 M3。
