# Project JARVIS｜P0–P3 第一波研发与独立验收报告

> **验收日期**：2026-12-17  
> **Git 基线**：`master` 分支 `HEAD = 4469a16`（本波次全部变更保留于工作区，遵守 Git 门禁未执行 `git commit`/`push`）  
> **总体结论**：**GO**（自动化测试、真实浏览器 E2E 与独立只读 Verifier 交叉审核全部通过）

---

## 1. 自动化测试与构建实测记录

| 服务模块 | 执行命令 | 结果 | 覆盖范围说明 |
|---|---|---|---|
| **Java 主后端 (`server/`)** | `D:\dev-tools\maven\bin\mvn.cmd test -q` | **45 passed / 0 failed**（exit 0） | 既有 40 项回归 + 新增 `SmartHomeAndFloorPlanTests` 5 项（11 房间/26 虚拟设备/8 场景初始化、门锁 `PendingAction` 审批闭环、电竞房场景与能源聚合、HA Token AES-GCM 脱敏与 MEMBER 403、户型上传路径安全与激活） |
| **Python AI 服务 (`ai-service/`)** | `.\.venv\Scripts\python.exe -m pytest -q` | **66 passed / 0 failed**（exit 0） | 既有 62 项回归 + 新增 `test_smart_home_tools.py` 4 项（4 智能家居工具、禁用拦截、门锁升级 `PendingConfirmation`、正常控制副作用） |
| **Web 前端 (`web/`)** | `npm run build` (`tsc -b && vite build`) | **PASS**（exit 0，2.12s） | TypeScript 全量类型检查 + Three.js 3D 数字孪生与智能家居页面生产打包 |

---

## 2. 真实浏览器端到端验收（Browser E2E）

- **验证目标**：`http://127.0.0.1:5173`（MySQL 8.4 + FastAPI `8001` + Spring Boot `8080` + Vite `5173` 真实全栈联调）。
- **宿主核实（`BROWSER_HOST_FACTS`）**：`visited_origins: http://127.0.0.1:5173`，`blocked_origins: none`，已核验最新截图留存。
- **验证链路与结果**：
  1. **智能家居控制台（`#/smart-home`）**：房间筛选、SSE 实时连接、`虚拟 IoT 设备` 徽标均正常；“客厅主吸顶灯”开关控制即时生效且总功率从 `900.8 W` 变为 `877.2 W`；“入户智能门锁”远程开锁被安全拦截生成 `PendingAction #9`，人工点击“批准执行”后生效解锁；一键执行“电竞房模式”4/4 动作成功；能源排行/操作日志与摄像头 `PREVIEW_RESERVED` 预留标注完整；ADMIN 打开 HA 配置弹窗正常。
  2. **3D 数字孪生（`#/home-3d`）**：WebGL `<canvas>` 正常渲染 `docs/test.jpg` 对应的示例户型且明确展示“示例户型（基于 docs/test.jpg）· 非真实房屋”徽标；成功切换“科技数字孪生”与“现代暖调住宅”风格、半剖/全高墙体、底图叠加与“北次卧 · 电竞书房/衣帽间”/“客厅”视角；打开设备控制抽屉控制“客厅主吸顶灯”同步更新功率（`0.4 W -> 28.4 W`）；打开“导入/校准户型”弹窗正常；另按 1144px 视口反馈进一步优化 `web/src/styles.css` 媒体查询（`<=1180px` 浮动抽屉）并重跑 `npm run build` 通过。
  3. **既有页签回归**：`#/chat`、`#/models`（含场景路由 5 项策略与 `MEMBER` 按钮禁用修复）、`#/knowledge` 全部正常，JS 控制台 **0** 报错。

---

## 3. 独立只读 Verifier 审核结论

- **结论**：**GO（5/5 核查项全部 PASS）**
  1. **P0 继承与边界（PASS）**：6 份架构/继承/契约/3D 文档完整落盘，`T-014`–`T-016`、`T-027`–`T-028` 保持原定义未被篡改。
  2. **3D 与业务解耦（PASS）**：`web/src/home3d/` 下 7 个 TS 文件零 `fetch`/`/api/`/HA 硬编码。
  3. **安全与权限（PASS）**：敏感设备强制走 `PendingAction`/`PendingConfirmation`，HA Token AES-GCM 加密不回显，上传文件名清洗路径穿越，`ModelsPage.tsx` 已补 `disabled={!isAdmin || isSaving}`。
  4. **诚实标注与 SQL 安全（PASS）**：增量 SQL 仅含 6 条 `CREATE TABLE IF NOT EXISTS`，未触碰既有 17 表；虚拟设备、示例户型、摄像头接口预留均如实标注。
  5. **Git 门禁与保密（PASS）**：无新增 `git commit`/`push`，`.env` 受 `.gitignore` 严格忽略，0 密钥泄露。


---

## 4. M08 3D 精细化视觉升级专项验收（2026-12-17）

- **参考对标**：参照用户提供的 4 宫格 3D 住宅数字孪生风格（暖调精装写实、极简白模、紫蓝半透孪生、夜景灯光氛围与悬浮交互浮标）完成 `web/src/home3d/` 与 `Home3DPage.tsx` 精细化升级。
- **构建验证**：`web/` `npm run build`（`tsc -b && vite build`）退出码 `0`（2.29s）。
- **浏览器实测（`1440×900`，`BROWSER_HOST_FACTS` 核实 `http://127.0.0.1:5173`）**：
  - 4 套风格（`modern_warm` / `realistic_minimal` / `digital_twin_tech` / `stylized_3d`）切换渲染全部正常；
  - `RoomEnvironment` PBR 环境反射、512px 木纹/石材凹凸贴图、白帽半剖墙体、木质踢脚线、半开木门、开放式衣帽间、暖光台灯/橱柜灯带、圆形编织地毯、多叶绿植与接触阴影正常渲染；
  - 悬浮 `h3d-pin` 设备状态浮标点击弹出控制面板、关灯实时更新总功率（`2084.4 W -> 2056.4 W`）与浮标文本、浮标一键显隐（`9 -> 0 -> 9`）、房间平滑镜头聚焦全部通过，JS 控制台错误 **0**。

---

## 5. 视频同款「暗调光影写实（`cinema_dark`）」专项验收（2026-12-17）

- **构建验证**：`web/` `npm run build`（`tsc -b && vite build`）退出码 `0`（2.20s）。
- **解耦检查**：`web/src/home3d/` 检索 `fetch|/api/|home_assistant|haEntityId` 为 0 匹配。
- **浏览器实测（`1440×900`，`BROWSER_HOST_FACTS` 核实 `http://127.0.0.1:5173`）**：
  - 默认 `cinema_dark` 呈现深灰蓝影棚 + 分区暖金室内光晕 + `UnrealBloomPass` 辉光 + 「客厅 有人」雷达脉冲浮标；
  - 「室内第一视角」飞入客厅全高墙体低角度视角、「全屋鸟瞰」恢复半剖视图均平滑流畅；
  - 「客厅主吸顶灯」点击浮标调节 `2800K 暖金` 后吊顶矩形灯带同步变色并亮起；
  - 「逐间点亮演示」依次点亮 6 个区域、「全屋用电」弹出暗色毛玻璃 SVG 环形图看板正常，JS 控制台错误 **0**。
