# Project JARVIS｜3D 家庭数字孪生视觉升级独立评估报告

> **任务状态**：`T-050 = DEFERRED`（主项目 `web/src/home3d/*` 与 `web/src/pages/Home3DPage.tsx` 自 `b1cb294` 起**零修改**）。  
> **调研目录**：`research/3d-visual-evaluation/`（独立沙盒，克隆源码已由 `.gitignore` 隔离）。  
> **诚实证据声明**：全部 9 个历史候选仓库及 4 个高星基准仓库均已通过 GitHub API 实测核验存在性与维护状态；`laanlabs/openPlan3D` 与 `yuyou-dev/OpenHome3D` 已完成本地浅克隆、依赖安装、渲染管线源码审查与本地 Vite 服务实测启动（HTTP 200：`127.0.0.1:5191` 与 `127.0.0.1:5192`）。本地自动浏览器实时截屏在调用 `browser` 子 Agent 时触发 `RESOURCE_EXHAUSTED (429)` 个人配额上限，故实时浏览器多视角截屏对比如实记为 **`PARTIAL（因浏览器模型配额 429 暂未完成实机截屏；本地服务就绪与源码渲染管线核查已完成）`**，未虚构未观测到的截屏结果。

---

## 1. 候选项目全量真实核验矩阵（9 个清单项目 + 4 个行业基准）

| 项目仓库 | 真实存在 | Stars | 最近推送 | 许可证 | 技术栈 | 在线 Demo / 官网 | 核心视觉与定位核验 |
|---|---:|---:|---|---|---|---|---|
| `laanlabs/openPlan3D` | 存在 | 415 | 2026-12-16 | **MIT** | TypeScript + SvelteKit 5 + Three.js 0.182 + `three-gpu-pathtracer` | https://app.openplan3d.com/ | 2D/3D 户型编辑 + `MeshStandardMaterial` + `PCFSoftShadowMap` + `renderLab/viewer.ts` GPU 路径追踪 GI；支持 Apple RoomPlan 导入、Walkthrough 漫游、DXF/PDF/JSON 导出 |
| `yuyou-dev/OpenHome3D` | 存在 | 228 | 2026-09-05 | **MIT** | TypeScript + React 19 + R3F 9.7 + Drei + Three.js 0.185 | https://yuyou-dev.github.io/OpenHome3D/ | 内置 **337 个 CC0 家具模型** + 18 类参数化家具；但默认渲染为**卡通赛璐璐（`MeshToonMaterial` + `<Outlines>`）**，非写实室内渲染 |
| `img2threejs/plugin-interior` | 存在 | 280 | 2026-12-09 | NOASSERTION | Python + Blender/Three.js 导出插件 | https://img2threejs.io/ | 偏向图像/插件转 Three.js 室内场景工作流；许可证未明确标注，商用/再分发存在版权审查风险 |
| `yunfanye/openhouse-3d` | 存在 | 148 | 2026-09-26 | MIT | Python | https://yunfanye.github.io/openhouse-3d/ | Python 侧三维房屋生成/研究项目，非 Web React 实时前端引擎 |
| `darkspock/bigbangplanner` | 存在 | 11 | 2026-10-26 | MIT | JavaScript | https://juanmacias.com/bigbangplanner/ | 轻量 2D/3D 规划器，社区维护体量小、写实材质与光照管线较基础 |
| `cosimtaiuz/floorplan-to-render` | 存在 | 8 | 2026-10-01 | MIT | TypeScript | — | 平面图转渲染流程原型，早期体量小、缺少完整实时交互与智能家居绑定 |
| `mikeypikey7/modular-home-configurator` | 存在 | 1 | 2026-05-10 | **NONE** | JavaScript | https://modular-home-configurator-xi.vercel.app | 无开源许可证（默认保留所有权利），不可直接集成 |
| `ironadd/threejs-interior` | 存在 | 1 | 2026-11-05 | **NONE** | JavaScript | https://ironadd.github.io/threejs-interior/ | 无开源许可证，仅作单场景 Three.js 室内示例参考 |
| `andrejvysny/HomeStudio` | 存在 | 0 | 2026-11-22 | **NONE** | TypeScript | https://andrejvysny.github.io/HomeStudio/ | 无开源许可证且社区零星维护，不建议采用 |
| *基准* `gkjohnson/three-gpu-pathtracer` | 存在 | 2,174 | 2026-12-10 | **MIT** | Three.js WebGL GPU Path Tracing | https://gkjohnson.github.io/three-gpu-pathtracer/ | Web 端实现真实全局光照（GI）、软阴影、玻璃折射与 PBR 反射的开源标杆 |
| *基准* `pmndrs/react-three-fiber` | 存在 | 34,459 | 2026-12-08 | **MIT** | React + TypeScript + Three.js | https://docs.pmnd.rs/react-three-fiber | React 生态最成熟的 Three.js 声明式渲染栈（搭配 `@react-three/drei` / `postprocessing`） |
| *基准* `furnishup/blueprint3d` | 存在 | 2,012 | 2021-01-20 | MIT | TypeScript + Three.js（已停更） | — | 经典平面图转 3D 架构参考，但源码停更于 2021 年，渲染管线落后 |
| *基准* `cvdlab/react-planner` | 存在 | 1,493 | 2024-04-20 | MIT | React + Three.js（较旧） | https://cvdlab.github.io/react-planner | 2D/3D 户型编辑架构参考，但材质偏基础着色，非写实 PBR |

---

## 2. 重点候选深度源码与本地运行评估（`openPlan3D` vs `OpenHome3D`）

### 2.1 `laanlabs/openPlan3D`（本地 `127.0.0.1:5192` HTTP 200 就绪）
- **渲染与光照能力**：实时视图采用 `Three.js 0.182` + `MeshStandardMaterial` + `PCFSoftShadowMap`；独立 `src/lib/renderLab/viewer.ts` 集成 `three-gpu-pathtracer`（`WebGLPathTracer` + `DenoiseMaterial`）与高各向异性贴图，支持接近效果图级别的渐进式全局光照（GI）与软阴影。
- **家具资产与版权**：`MODEL_SOURCES.md` 明确梳理并引用 **CC0** 合法开源模型库（Kenney Furniture/Nature Kit、Quaternius Stylized Nature/Home Interior，支持 GLB/glTF），代码为 MIT 协议，**版权风险低**。
- **与 React + TypeScript 兼容性**：UI 宿主基于 **SvelteKit 5 + Svelte 5**，无法直接作为 React 组件嵌入；若整体替换需改写宿主或采用 iframe 隔离通信。
- **与 JARVIS 设备控制层集成成本**：**中高**（若整体替换，需重新打通 JARVIS SSE 设备状态流、3D 悬浮设备浮标、门锁/总闸审批抽屉及多家庭权限）；若**仅吸收其渲染管线与 `three-gpu-pathtracer` RenderLab 方案**，集成成本为**中低**。

### 2.2 `yuyou-dev/OpenHome3D`（本地 `127.0.0.1:5191` HTTP 200 就绪）
- **渲染与光照能力**：基于 `React 19 + @react-three/fiber + Three.js 0.185`，但核心着色器刻意走 **卡通赛璐璐（`src/lib/toon.ts` `MeshToonMaterial` + `<Outlines>` 描边）**，与 Human Supervisor 期望的“专业室内设计展示级写实效果”方向不符（其仓库自带写实效果依赖本地 AI 重绘静态图，而非实时 3D 渲染）。
- **资产与复用价值**：内置 337 个 CC0 家具模型与参数化家具工具（MIT 许可），可作为家具资产清单与尺寸规范参考。

---

## 3. 风险分析与最终推荐方案

| 风险维度 | 评估结果与缓解措施 |
|---|---|
| **资产版权风险** | 严禁采用无许可证仓库（`HomeStudio`、`modular-home-configurator`、`threejs-interior`）或 `NOASSERTION` 资产；所有新引入的贴图、HDRI 与家具 GLB 必须限定为 **CC0 / MIT / Apache-2.0**（如 Poly Haven HDRI/PBR 材质、Kenney/Quaternius CC0 模型）。 |
| **Web 性能风险** | 实时路径追踪（`three-gpu-pathtracer`）在集显/平板上帧率较低，必须采用**双模式架构**：交互漫游态用实时 PBR（`MeshPhysicalMaterial` + HDRI `PMREM` + 轻烘焙/N8AO + `PCFSoftShadowMap` 维持 60fps），静止视角或“高清出图模式”再渐进启动 GPU Path Tracer 降噪渲染。 |
| **架构与返工风险** | 若直接替换为 SvelteKit 宿主（`openPlan3D`），会导致 React 主应用割裂、智能家居状态联动与 3D 审批抽屉重写。 |

### 推荐方案（等待 Human Supervisor 拍板，当前暂停一切 3D 代码改动）
- **不建议直接整套替换主项目的宿主引擎**；推荐保留现有强解耦的 `web/src/home3d/` React+TS 边界，在 Human Supervisor 确认参考视频/视觉风格并提供真实新房户型图后，按 **“吸收 `openPlan3D` PBR/PathTracer 渲染管线 + 引入 Poly Haven/CC0 写实材质与高精度 GLB 家具资产”** 路径升级：
  1. 实时交互态升级：HDRI 环境反射（`PMREMGenerator`）+ PBR 粗糙度/法线/AO 贴图 + 房间动态区域光与软阴影 + 剖切墙体半透自动隐藏 + 第一人称室内漫游。
  2. 效果图展示态：借鉴 `openPlan3D/src/lib/renderLab/viewer.ts` 接入 `three-gpu-pathtracer`（MIT）实现一键写实全局光照静态渲染。
  3. 保持智能家居 26 设备 / HA 实体 / SSE 实时联动契约零破坏。

> **下一步动作**：停止一切 3D 开发，`T-050` 保持 `DEFERRED`；等待 Human Supervisor 确认上述升级路线、提供目标参考视频与真实户型图后再立项实施（如需实时浏览器多视角截屏对比，待浏览器模型配额恢复后直接重跑 `5191`/`5192` 本地 Demo 即可）。
