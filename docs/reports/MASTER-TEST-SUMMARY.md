# Project JARVIS｜全栈自动化测试与实测汇总（MASTER-TEST-SUMMARY）

> **最终全量回归时间**：2026-12-17 19:29（全部 5 个技术栈构建与测试套件均在最新代码上复跑通过，`0` 跳过、`0` 失败）

## 1. 全栈自动化测试总表（最新终态复跑）

| 模块 | 执行目录与命令 | 最新结果 | 明细统计 |
|---|---|---|---|
| **Java 后端** | `server/`: `D:\dev-tools\maven\bin\mvn.cmd test` | **PASS** | `13` 测试类共 **`59`** 项用例全部通过（`fail=0, err=0, skip=0`）：`AgentCoreTests`(5), `JarvisApplicationTests`(9), `KnowledgeBaseTests`(4), `M4CapabilitiesTests`(4), `M5MobileSessionTests`(1), `M6SystemVersionTests`(1), `M7PlatformPluginTests`(2，已扩充跨家庭调权/410过期邀请/预算教育及插件隔离断言), `ModelManagementTests`(6), `ModelRoutingAndUsageTests`(4), `MultiAgentIntegrationTests`(6), `SmartHomeAndFloorPlanTests`(5), `T049SmartHomeSecurityTests`(6), `VoiceGatewayTests`(6) |
| **Python AI 服务** | `ai-service/`: `.\.venv\Scripts\python.exe -m pytest -q` | **PASS** | **`71 passed`** in 23.31s（含 M4 新增多模型/Rerank/儿童工具隔离/宠物视觉门用例） |
| **React Web 前端** | `web/`: `npm run build && npm test` | **PASS** | `tsc -b && vite build` 成功；`voiceEngine.test.ts` (4/4) + `pluginState.test.ts` (4/4) 共 **`8/8`** 通过 |
| **移动端前端** | `mobile/`: `npm run build && npm test` | **PASS** | `tsc && vite build` 成功；`mobile.test.ts` **`3/3`** 通过 |
| **Win 桌面端与宠物** | `desktop/`: `npm test` + 前序 `--smoke-test` / `dist:win` | **PASS** | `desktop.test.ts` **`5/5`** 通过；M3 Electron `--smoke-test`（8 态联动）PASS；生成安装包 `desktop/release/Project JARVIS-0.3.0-win-x64.exe`（81,477,678 bytes） |

---

## 2. 阶段专项实测与真实 Browser E2E 记录

| 验证类别 | 覆盖范围 | 实测方式与关键发现 | 结论 |
|---|---|---|---|
| **Browser E2E（Pre-M3）** | `#/chat` / `#/smart-home` | 真实浏览器验证 `ADMIN`/`MEMBER` 审批隔离、离线设备禁用与滑块同步（0 console error） | **PASS** |
| **Browser E2E（M3）** | `#/chat` 语音控制栏 | 验证引擎切换、麦克风输入、连续对话与播报控制（0 console error） | **PASS** |
| **Browser E2E（M4）** | `#/family` + `#/smart-home` | 验证家庭日程创建、儿童 `小明` 练习题生成、宠物视觉默认关闭与隐私遮蔽开关（0 console error） | **PASS** |
| **Browser E2E（M5）** | `#/control-panel`（`1280x800` 横屏） | 首轮 E2E 真实捕获设备卡片发 `{ on }` 未翻转开关的缺陷；修复为 `{ power }` 后复测客厅吸顶灯/电视状态、开启数与模拟功率真实同步翻转（0 console error） | **PASS** |
| **Win 脚本与真恢复演练（M6）** | `deploy/prod-win10/*.ps1` | 10 个 `.ps1` 全部通过 PowerShell AST 语法解析；针对 `MySQL84` 临时库 `jarvis_backup_drill_tmp` 完成真实 `mysqldump` 备份、删表、全量 `SHA256SUMS` 校验与 `restore-jarvis.ps1` 恢复校验（`2:m6-drill-alpha,m6-drill-beta`）且 `backup-manifest.json` 无密码泄露 | **PASS** |
| **Browser E2E（阶段 6 3D）** | `5191`/`5192` 本地 Demo | 两个本地 Vite 服务均达 HTTP 200；调 `browser` 子 Agent 时遭遇 `RESOURCE_EXHAUSTED (429)`，实时截屏对比如实记为 **`PARTIAL`** | **PARTIAL** |
