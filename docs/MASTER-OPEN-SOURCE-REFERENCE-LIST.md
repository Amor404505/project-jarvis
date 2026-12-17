# Project JARVIS｜开源项目与外部依赖参考清单（MASTER-OPEN-SOURCE-REFERENCE-LIST）

## 1. 已采用核心开源技术栈
| 领域 | 项目 / 组件 | 许可证 | 使用模块 | 用途说明 |
|---|---|---|---|---|
| 后端框架 | Spring Boot 3.4 / Spring Security / Spring Data JPA | Apache-2.0 | `server/` | 主业务网关、鉴权、JPA 持久化与定时任务 |
| JWT 鉴权 | JJWT (`io.jsonwebtoken`) | Apache-2.0 | `server/` | 多端无状态 JWT 签发与校验 |
| 数据库 | MySQL 8.4 / H2 (测试) | GPLv2 / MPL-2.0 | `server/` | 主关系数据存储与内存集成测试 |
| AI 网关 | FastAPI / Uvicorn / Pydantic / httpx | MIT / BSD | `ai-service/` | 模型路由、DAG 调度、RAG 与语音 WS |
| 向量检索 | Qdrant (`qdrant-client`) | Apache-2.0 | `ai-service/` | 本地持久化向量存储与混合检索 |
| 语音能力 | Faster-Whisper / Edge-TTS / Web Speech API | MIT / GPL / W3C | `ai-service/`, `web/` | 可替换本地/云端/浏览器语音识别与合成 |
| Web 前端 | React 18 / TypeScript / Vite / Lucide Icons | MIT / ISC | `web/`, `mobile/` | Web 控制台、玄关中控屏与移动端 UI |
| 桌面端 | Electron / electron-builder | MIT | `desktop/` | Windows 独立安装包与透明置顶悬浮宠物 |
| 移动端桥接 | Capacitor Core | MIT | `mobile/` | Android / iOS 统一混合端工程骨架 |
| 既有 3D | Three.js | MIT | `web/src/home3d/`（冻结） | 现有 3D 预览引擎（`T-050` 暂缓冻结） |

## 2. 阶段 6 调研的 3D 开源候选与参考资产（仅评估，未合入主项目）
- `laanlabs/openPlan3D`（MIT，415 stars）：SvelteKit + Three.js 0.182 + `three-gpu-pathtracer`，推荐借鉴其 PBR/PathTracer 渲染实验管线与 CC0 资产清单。
- `yuyou-dev/OpenHome3D`（MIT，228 stars）：React 19 + R3F + 337 个 CC0 家具模型（卡通渲染风格），推荐参考其 CC0 模型目录而非赛璐璐风格。
- `gkjohnson/three-gpu-pathtracer`（MIT，2,174 stars）：WebGL 实时渐进式路径追踪全局光照库。
- `pmndrs/react-three-fiber`（MIT，34,459 stars）：React 生态 Three.js 声明式框架。
- CC0 材质/模型推荐源：Poly Haven（CC0 HDRI & PBR 材质）、Kenney（CC0 GLB 家具/自然套件）、Quaternius（CC0 室内家具模型）。
- 其他核验仓库：`img2threejs/plugin-interior`、`yunfanye/openhouse-3d`、`darkspock/bigbangplanner`、`cosimtaiuz/floorplan-to-render`、`furnishup/blueprint3d`、`cvdlab/react-planner`（详见 `docs/reports/3D-ENGINE-VISUAL-UPGRADE-EVALUATION.md`）。
