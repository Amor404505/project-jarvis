# Project JARVIS｜M07 智能家居与 M08 3D 数字孪生跨端契约（M07-M08）

> **适用范围**：`server/`（Spring Boot `/api/smart-home/**`）、`ai-service/`（智能家居工具与 `smart_home_summary`）、`web/`（`SmartHomePage.tsx` & `Home3DPage.tsx`）。  
> **安全边界**：所有接口均受 JWT 鉴权；HA Token 采用 AES-GCM 加密存储且永不回显；敏感设备（门锁、主电箱总闸等 `sensitiveControl=true`）严禁绕过 `PendingAction` 审批直控。

---

## 1. 核心数据模型与字段约定

1. **房间（`SmartHomeRoomView`）**：
   - `id`, `code`, `name`, `roomType`, `floorLevel`, `areaSqm`, `sortOrder`, `layoutJson`
2. **设备（`SmartHomeDeviceView`）**：
   - `id`, `deviceKey`, `name`, `deviceType`（`LIGHT` | `AC` | `CURTAIN` | `FAN` | `TV` | `WASHER` | `PC_STATION` | `SWITCH` | `PLUG` | `SENSOR` | `CAMERA` | `POWER_METER` | `DOOR_LOCK`）
   - `roomCode`, `adapterType`（`VIRTUAL` | `HOME_ASSISTANT`）, `haEntityId`, `online`, `powerWatts`, `sensitiveControl`, `enabled`
   - `state`（JSON 对象，例如灯具 `{power, brightness, colorTemp, rgb}`、空调 `{power, mode, targetTemp, currentTemp, fanSpeed, swing}`、窗帘 `{position, state}`）
   - `capabilities`（声明可控属性与范围）、`position3d`（`{x, y, z, rotY, mountType, assetKey}`）
   - `isVirtual`（布尔派生：`"VIRTUAL".equals(adapterType)`，前端必须明确展示“虚拟 IoT”或“HA 实体”徽标）
3. **场景（`SmartHomeSceneView`）**：
   - `id`, `sceneKey`, `name`, `description`, `icon`, `actions`（`[{deviceKey, command}]`）, `enabled`, `systemPreset`
4. **户型版本（`HomeFloorPlanView` 与历史版本 `HomeFloorPlanVersionSummaryView` / `HomeFloorPlanVersionDetailView`）**：
   - `id`, `planKey`, `name`, `description`, `sourceType`（`SAMPLE_TEMPLATE` | `UPLOADED_IMAGE` | `CUSTOM_JSON`）, `imageRef`, `isSample`, `isActive`, `versionNo`, `widthMeters`, `depthMeters`, `stylePreset`, `layout`（结构化 JSON）
   - **统一户型结构（`UnifiedHouseModel` v2）**：`schemaVersion: "jarvis.house.v2"`、`sourceFormat`（`house-plan-spec` | `designer-plan-v2` | `legacy-jarvis`）、`theme`/`quality` 兼容（`light` / `dark` / `adaptive` 与 `high` / `balanced` / `tablet`，渲染反照率与主题照明解耦）、`rooms`（闭环多边形求解，含 `renderFloor` 去重）、`walls`、`openings`、`furniture`、`devices`。
   - **版本摘要/详情（`HomeFloorPlanVersionSummaryView` / `DetailView`）**：`versionNo`、`planName`、`changeSummary`、`sourceType`、`createdBy`、`createdAt`（`DetailView` 含该版本完整 `layoutJson` 快照）。

---

## 2. Spring Boot REST 与 SSE 接口规范（`/api/smart-home`）

| 方法 | 路径 | 权限 | 说明 |
|---|---|---|---|
| `GET` | `/api/smart-home/overview` | `ADMIN`/`MEMBER` | 返回房间、设备、场景、能源汇总、激活户型及 HA 连接摘要（不含 Token） |
| `GET` | `/api/smart-home/rooms` | `ADMIN`/`MEMBER` | 房间列表 |
| `GET` | `/api/smart-home/devices` | `ADMIN`/`MEMBER` | 设备列表（可选 `?roomCode=`） |
| `POST` | `/api/smart-home/devices` | `ADMIN` | 新增设备/绑定虚拟或 HA 实体 |
| `PUT` | `/api/smart-home/devices/{deviceKey}` | `ADMIN` | 修改设备名称、房间、3D 坐标、HA 实体映射或敏感标志 |
| `DELETE` | `/api/smart-home/devices/{deviceKey}` | `ADMIN` | 删除自定义设备 |
| `POST` | `/api/smart-home/devices/{deviceKey}/control` | `ADMIN`/`MEMBER` | 下发设备控制 `{command, source}`；若 `sensitiveControl=true`，拦截生成 `PendingAction`（`SMART_HOME_SENSITIVE_CONTROL`）并返回 `requiresApproval=true` |
| `GET` | `/api/smart-home/scenes` | `ADMIN`/`MEMBER` | 获取场景列表 |
| `POST` | `/api/smart-home/scenes` | `ADMIN`/`MEMBER` | 新建自定义场景 |
| `PUT` | `/api/smart-home/scenes/{sceneKey}` | `ADMIN`/`MEMBER` | 更新场景 |
| `DELETE` | `/api/smart-home/scenes/{sceneKey}` | `ADMIN` | 删除非系统预设场景 |
| `POST` | `/api/smart-home/scenes/{sceneKey}/activate` | `ADMIN`/`MEMBER` | 批量执行场景动作（遇到敏感设备自动跳过并生成审批提示） |
| `GET` | `/api/smart-home/energy` | `ADMIN`/`MEMBER` | 实时总功率、分房间/分设备功率、最近变更日志、异常耗电告警 |
| `GET` | `/api/smart-home/cameras` | `ADMIN`/`MEMBER` | 摄像头设备与隐私状态列表（明确标记 `PREVIEW_RESERVED` 预留态） |
| `GET` | `/api/smart-home/ha-config` | `ADMIN` | 读取 HA 配置（仅返回 `hasToken` + `tokenMask`） |
| `PUT` | `/api/smart-home/ha-config` | `ADMIN` | 更新 HA URL/Token（AES-GCM 加密入库）/启停 |
| `POST` | `/api/smart-home/ha-config/test` | `ADMIN` | 调用 HA `/api/` 探测连通性 |
| `POST` | `/api/smart-home/ha-config/sync` | `ADMIN` | 从 HA `/api/states` 同步已绑定设备状态 |
| `GET` | `/api/smart-home/floor-plans` | `ADMIN`/`MEMBER` | 户型列表 |
| `POST` | `/api/smart-home/floor-plans` | `ADMIN` | 保存新建/校准后的户型版本（支持 `expectedVersion` 乐观锁，并发冲突返回 `409 Conflict`；支持 `changeSummary` 写入不可变版本快照） |
| `POST` | `/api/smart-home/floor-plans/{id}/activate` | `ADMIN` | 激活指定户型版本 |
| `GET` | `/api/smart-home/floor-plans/{id}/versions` | `ADMIN`/`MEMBER` | 查询指定户型的历史版本列表 |
| `GET` | `/api/smart-home/floor-plans/{id}/versions/{versionNo}` | `ADMIN`/`MEMBER` | 读取指定历史版本详情（含 `layoutJson` 快照） |
| `POST` | `/api/smart-home/floor-plans/{id}/versions/{versionNo}/restore` | `ADMIN` | 将指定历史版本恢复为新的递增版本并激活，同步广播 SSE `floor_plan_activated` |
| `PUT` | `/api/smart-home/floor-plans/{id}/device-bindings` | `ADMIN` | 批量更新设备 3D 坐标与所属房间绑定（不绕过 `sensitiveControl` 审批边界） |
| `POST` | `/api/smart-home/floor-plans/upload-image` | `ADMIN` | 上传 PNG/JPG/PDF 户型底图（正则清洗 + 路径隔离） |
| `GET` | `/api/smart-home/floor-plans/files/{filename}` | `ADMIN`/`MEMBER` | 安全读取已上传户型底图 |
| `GET` | `/api/smart-home/events` | `ADMIN`/`MEMBER` | SSE 实时事件流（`device_updated`、`scene_activated`、`floor_plan_activated`、`ha_synced`） |

---

## 3. AI Service 跨端工具与副作用契约

1. Spring `ChatService` 向 `ai-service` `ChatRequest` 注入 `smart_home_summary`（包含 `rooms`、`devices`、`scenes`、`total_power_watts`）。
2. `ai-service/app/tools/registry.py` 提供 4 个工具：
   - `list_smart_home_devices`（`READ_ONLY`）
   - `get_smart_home_energy`（`READ_ONLY`）
   - `control_smart_home_device`（`SIDE_EFFECT`；命中 `sensitive_control=True` 或门锁/总闸关键字时强制输出 `PendingConfirmation(action_type="SMART_HOME_SENSITIVE_CONTROL")`，不产出直接副作用）
   - `activate_smart_home_scene`（`SIDE_EFFECT`；输出 `SideEffectAction(action_type="ACTIVATE_SMART_HOME_SCENE")`）
3. `ChatService.applySideEffect` 与 `WorkspaceService.resolveAction` 统一驱动 `SmartHomeService` 落库状态、写 `smart_home_state_logs` / `audit_logs` 并广播 SSE。
