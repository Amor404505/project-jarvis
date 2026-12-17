# Project JARVIS｜M08 3D 家庭数字孪生架构与开发规范

> 覆盖 P-ALL §8 与 §17 全部 3D 文档要求：技术选型、场景架构、房屋数据结构、模型资源规范、设备映射、视觉风格配置、参考素材迭代流程、临时户型开发、真实户型导入与 HA 联动规范。

---

## 1. 技术选型与总体路线（方案 B）

- **技术路线**：采用 P-ALL §8.1 确定的 **方案 B**——由 JARVIS 在 `web/src/home3d/` 自主建设 3D 数字孪生渲染与交互层，后端统一由 JARVIS Spring Boot 对接虚拟 IoT 沙盒及 Home Assistant API。
- **渲染内核**：选用 **Three.js（MIT）** 原生 TypeScript 封装，不采用 `@react-three/fiber`（避免 React 19 reconciler 耦合），保证渲染循环、材质与几何体生命周期完全独立于业务 API。

---

## 2. 3D 场景架构与模型/业务解耦设计

`web/src/home3d/` 目录采用 7 个低耦合纯模块：

| 文件 | 职责边界 | 依赖范围 |
|---|---|---|
| `types.ts` | 定义 `FloorPlanLayout`、`RoomPolygon`、`WallSegment`、`FurnitureSpec`、`DeviceAnchor`、`VisualStylePresetId` 等纯数据结构 | 零业务、零 Three.js API |
| `sampleFloorPlan.ts` | 基于 `docs/test.jpg` 空间比例生成的临时示例户型数据（11 房间 + 完整家具 + 设备锚点） | 仅依赖 `types.ts` |
| `stylePresets.ts` | 定义 4 套可热切换的视觉风格预设（`modern_warm`、`realistic_minimal`、`stylized_3d`、`digital_twin_tech`） | 仅依赖 `types.ts` |
| `materials.ts` | 离线 HTML5 Canvas 程序化 PBR 纹理（橡木地板、大理石砖、厨卫砖、织物/地毯/木纹），带材质缓存与 `dispose` | Three.js |
| `furnitureBuilder.ts` | 多组件精致 3D 家具与设备模型构建器（沙发/床/餐桌椅/双屏电竞桌/衣帽间/空调/窗帘/灯具/风扇/电视/电箱/门锁） | Three.js + `materials.ts` |
| `assetRegistry.ts` | 可替换资产注册表（支持按 `assetKey` 注册自定义构建器或替换外部模型，不触碰业务控制代码） | `furnitureBuilder.ts` |
| `Home3DEngine.ts` | 场景、相机、OrbitControls 阻尼交互、平滑镜头插值、Raycaster 点击选中、实时状态驱动（灯光/窗帘/风扇/屏幕）与生命周期清理 | Three.js + 上述纯渲染模块 |

**解耦铁律**：`Home3DEngine` 不发起任何 HTTP/SSE 请求，不直接感知 Home Assistant 或数据库；它只接收 `FloorPlanLayout`、`VisualStylePresetId` 与 `devices[]` 状态快照，并通过 `onSelectDevice(deviceKey)` / `onSelectRoom(roomCode)` 回调通知 `Home3DPage.tsx` 打开统一业务控制面板。

---

## 3. 房屋数据结构（`FloorPlanLayout`）

```json
{
  "widthMeters": 13.6,
  "depthMeters": 11.4,
  "wallHeight": 2.75,
  "rooms": [
    { "code": "living_room", "name": "客厅", "roomType": "living", "x": 8.0, "z": 5.5, "w": 3.8, "d": 4.2, "floorStyle": "marble", "cameraOffset": [2.2, 4.2, 4.5] }
  ],
  "walls": [
    { "x1": 0, "z1": 0, "x2": 13.6, "z2": 0, "thickness": 0.22, "exterior": true, "openings": [{ "type": "window", "offset": 1.2, "width": 1.6 }] }
  ],
  "furniture": [
    { "id": "sofa_main", "kind": "l_sofa", "roomCode": "living_room", "x": 6.9, "z": 7.4, "rotY": 1.57, "w": 2.5, "d": 1.6, "h": 0.8 }
  ],
  "deviceAnchors": [
    { "deviceKey": "living_main_light", "x": 8.1, "y": 2.55, "z": 7.3, "rotY": 0, "mountType": "ceiling" }
  ]
}
```

---

## 4. 模型资源与可替换规范

- 每个家具与设备均绑定 `assetKey`（如 `device.ac`、`device.light_ceiling`、`furniture.esports_desk`）。
- 若后续需要替换为精细 Blender 导出的 `.glb/.gltf` 模型，只需在 `assetRegistry.ts` 中注册对应 `assetKey` 的异步加载器/替换器即可，无需改动 `SmartHomePage`、`Home3DPage` 或后端控制接口。

---

## 5. 设备映射规范（虚拟 IoT <-> Home Assistant <-> 3D）

- 所有 3D 设备锚点仅通过 `deviceKey`（如 `study_esports_light`、`living_ac`）与后端 `smart_home_devices` 关联。
- 后端决定该 `deviceKey` 当前由 `VirtualIoTAdapter` 模拟还是由 `HomeAssistantAdapter` 映射真实 `haEntityId`（如 `light.study_rgb`）。
- 3D 场景状态同步统一消费标准化 `state` 字段（`power`、`brightness`、`colorTemp`、`rgb`、`position`、`speed`、`mode`、`targetTemp`、`locked`），与设备品牌彻底隔离。

---

## 6. 视觉风格配置预设（4 套可热切换风格）

1. **`modern_warm`（现代暖调住宅）**：米白墙体、暖橡木地板、柔和日光与暖色氛围灯（默认首版）。
2. **`realistic_minimal`（极简写实）**：浅灰微水泥墙、冷调大理石地砖、中性自然光与高对比软阴影。
3. **`stylized_3d`（精致 3D 游戏风）**：饱满配色、清晰轮廓对比与高亮材质质感。
4. **`digital_twin_tech`（科技数字孪生）**：深海蓝夜景基底、发光网格辅助线、青蓝色空间边界与高可视设备光效。

---

## 7. 参考图片 / 截图 / 案例视频视觉迭代流程

当用户后续提供参考图片、截图或案例视频时，按以下步骤形成可落地的视觉迭代任务（不重构后端业务）：
1. **元素拆解**：记录参考素材中的镜头运动轨迹、墙体半剖高度、色调与材质质感、光源色温、家具细节与 UI 浮层布局；
2. **增量映射**：将需求拆分为 `stylePresets.ts` 配色参数、`materials.ts` 贴图生成或 `assetRegistry.ts` 模型替换；
3. **运行态验证**：在真实浏览器核查帧率流畅度、房间切换过渡、灯光反馈及设备控制功能无回归。

---

## 8. 基于 `docs/test.jpg` 的临时示例户型开发规范

- 严格按 `docs/test.jpg`（四室两卫带露台户型）还原空间拓扑：
  - 北侧（z 较小）：北次卧（`esports_study`，内含电竞双屏书桌与衣帽间大衣柜）、北中卧（`north_mid_bedroom`）、厨房（`kitchen`）、入户玄关（`entryway`）；
  - 中部：客餐厅连通空间（`dining_room` 居中偏右、西北侧为公卫 `guest_bathroom` 与主卫 `master_bathroom`）；
  - 南侧（z 较大）：南主卧（`master_bedroom`）、南次卧（`south_bedroom`）、客厅（`living_room`）及南外延露台（`terrace`）。
- 界面与数据库均以 `isSample = true` 清晰标注“示例户型（基于 `docs/test.jpg`），非真实房屋”。

---

## 9. 真实户型导入与人工尺寸校准方案（第二阶段底座）

- 支持上传 `.png` / `.jpg` / `.jpeg` / `.pdf` 真实户型图，服务端安全持久化至 `data/floorplans/`。
- 在 `Home3DPage.tsx` 提供“户型导入与校准”面板：可叠加半透明户型底图到 3D 地面，支持手动录入实际总长宽（米）、调整房间边界名称及设备 3D 点位坐标，并保存为新版本户型切换激活。
- **诚实声明**：图片导入作为底图叠加参考与人工尺寸校准，不虚假宣传为 100% 全自动高精度建筑 CAD 逆向识别。

---

## 10. 3D 与 Home Assistant / 虚拟 IoT 实时联动规范

- 前端通过带 JWT 鉴权的 SSE（`GET /api/smart-home/events`）实时接收 `device_updated`、`scene_activated` 与 `floor_plan_activated` 事件；
- 任何来源（3D 点击、SmartHome 控制台、AI 对话工具、审批通过或 HA 同步）引起的设备变更均会即时广播并更新 3D 灯光亮度/色温/RGB、窗帘开合比例、风扇旋转、电视/电竞屏亮灭及电箱/门锁状态灯。
