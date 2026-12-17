# Project JARVIS｜M7 最终验收与 Git 收尾报告

> **验收范围**：M7 多家庭隔离（`families` / `family_members` / `family_invites`）与模块化插件注册中心（`jarvis_plugins`）、前端展示一致性及全栈 M1–M7 回归。  
> **所属分支**：`master`（严格本地核验与提交，未执行 `git push`、`git tag` 或历史重写）。

---

## 1. M7 功能验收逐项结论

### 1.1 多家庭隔离（Multi-Family Isolation）

| 编号 | 核验项 | 核心实现与核验依据 | 结论 |
|---|---|---|---|
| `M7-F01` | 家庭创建与管理 | `V20261217_05__m7_multi_family_plugins.sql`、`FamilyManagementController`（`GET /api/families/current`、`POST /api/families`）、Web `FamilyPage.tsx`「多家庭与成员」页签；创建隔离家庭自动赋予创建者 `ADMIN` 并签发含新 `familyId` 的 JWT，前端通过 `onAuthContextUpdated` 立即刷新全站令牌与工作区 | **PASS** |
| `M7-F02` | 单次邀请码机制 | `FamilyManagementService.createInvite` / `joinByInvite`；支持指定 `MEMBER`/`CHILD` 与 TTL；单次消费后 `used=true`，重复使用返回 `409 Conflict`，过期返回 `410 Gone`，非 `ADMIN` 生成邀请码返回 `403 Forbidden`（`M7PlatformPluginTests` 实测） | **PASS** |
| `M7-F03` | 同家庭成员权限调整 | `PATCH /api/families/members/{userId}/role`；仅同家庭 `ADMIN` 可调权（`CHILD <-> MEMBER <-> ADMIN`），跨家庭成员调权返回 `403 Forbidden`，家庭最后一位 `ADMIN` 自降级返回 `409 Conflict` | **PASS** |
| `M7-F04` | 不同 `family_id` 数据隔离 | `FamilyScheduleService`（日程/通知）、`EducationService`（儿童档案/练习/错题）、`WorkspaceService`（待审批单）、`PetVisionController`、`PluginRegistryService` 均按 `user.effectiveFamilyId()` 隔离；`M7PlatformPluginTests` 实测家庭 A 日程与教育档案对家庭 B 不可见，插件启停与注册按家庭隔离 | **PASS** |
| `M7-F05` | 预算及相关资源按家庭隔离 | `ModelBudgetService` + `ModelUsageLogRepository.sumFamilyTotalTokensSince` 按 `family_id` 聚合统计用量与读写 `model_budget_policies`；`M7PlatformPluginTests` 实测家庭 B 的 Token 消耗与预算策略调整均不污染家庭 A | **PASS** |

### 1.2 插件注册中心（Modular Plugin Registry）

| 编号 | 核验项 | 核心实现与核验依据 | 结论 |
|---|---|---|---|
| `M7-P01` | 内置插件注册 | `PluginRegistryService.ensureBuiltinSeeded` 按 `family_id` 自动注册 7 个内置核心模块（`smart-home`、`knowledge-base`、`voice-hub`、`desktop-pet`、`family-schedule`、`children-education`、`camera-vision`），其中 `camera-vision` 默认 `enabled=false`，其余 6 项默认 `enabled=true` | **PASS** |
| `M7-P02` | 自定义插件注册 | `POST /api/plugins/register`；校验 `pluginKey` 格式（`400`）、同家庭重名拦截（`409`）、非 `ADMIN` 拦截（`403`），支持权限列表、工具绑定与初始配置 JSON；前端「插件注册中心」已接入表单 | **PASS** |
| `M7-P03` | 插件启用、停用 | `PATCH /api/plugins/{pluginKey}/toggle`；仅 `ADMIN` 可操作（`MEMBER` 返回 `403`），持久化后通过 `GET /api/plugins` 验证状态一致 | **PASS** |
| `M7-P04` | 插件配置管理 | `PATCH /api/plugins/{pluginKey}/config`；支持 JSON 对象配置更新与回显；前端 `parsePluginConfigJson` 校验仅接受合法 JSON 对象 | **PASS** |
| `M7-P05` | 防止误删除机制 | 后端 `uninstallPlugin` 对 `builtin=true` 模块返回 `409 Conflict` 拒绝卸载；前端 `canUninstallPlugin` 禁用内置模块删除按钮并显示「内置保护（不可卸载）」，自定义扩展插件需二次确认方可卸载（`pluginState.test.ts` 单测覆盖） | **PASS** |
| `M7-P06` | 插件状态与前端展示一致 | Web `web/src/api.ts`、`web/src/utils/pluginState.ts`、`web/src/pages/FamilyPage.tsx` 完整对接 `/api/plugins` 与 `/api/families`；变更操作先以返回结果 `mergePluginUpdate` 更新再重拉 `api.plugins()` 对齐服务端权威状态；状态汇总口径由 `summarizePlugins` 统一计算 | **PASS** |

---

## 2. 自动化测试与回归结果

| 模块 | 执行命令 | 最新实测结果 | 覆盖说明 |
|---|---|---|---|
| **Java 后端 (`server/`)** | `D:\dev-tools\maven\bin\mvn.cmd test` | **PASS（59/59, 0 fail, 0 error, 0 skip）** | 13 个测试类全部通过，含扩充后的 `M7PlatformPluginTests`（覆盖多家庭治理/邀请/调权/预算/教育/插件隔离）及 M1–M6 全部回归类 |
| **Python AI (`ai-service/`)** | `.\.venv\Scripts\python.exe -m pytest -q` | **PASS（71 passed in 23.31s）** | 含 `CHILD` 工具沙盒、多模型、RAG Rerank、语音与宠物视觉门禁回归 |
| **Web 前端 (`web/`)** | `npm run build && npm test` | **PASS（`tsc -b && vite build` 成功；8/8 测试通过）** | `voiceEngine.test.ts`（4/4）+ `pluginState.test.ts`（4/4：防误删、状态同步、汇总口径、配置 JSON 校验） |
| **移动端 (`mobile/`)** | `npm run build && npm test` | **PASS（`tsc && vite build` 成功；3/3 通过）** | 响应式布局、iOS 后台约束、Token 刷新与重连回归 |
| **桌面端 (`desktop/`)** | `npm test` | **PASS（5/5 通过）** | 8 态小狗状态机、皮肤校验、配置与健康监控回归 |

---

## 3. Git 追溯与工作区安全核查

- **当前分支**：`master`
- **M7 既有历史 Commit**：
  - `80523cabfb11d7d9c1726f2ee30621cb426ac640` — `feat(platform): complete multi-user and multi-home architecture`
  - `9c1bc7ac92a610170f7fb969f84ba14f5837e9f7` — `feat(plugin): complete modular extension system`
- **本轮收尾补齐原因**：只读审计发现 Web 前端尚未对接 `/api/families` 与 `/api/plugins`、后端 `M7PlatformPluginTests` 尚缺同家庭调权/过期邀请/教育与跨家庭插件隔离断言、以及交付台账 SHA 未同步，因此完成补齐、全栈回归、独立只读验收后创建 1 笔独立本地收尾 Commit。
- **保护红线**：
  - `.env` 被 `.gitignore` 忽略且 `git ls-files .env` 为空。
  - `web/src/home3d/*` 与 `web/src/pages/Home3DPage.tsx` 自 `b1cb294` 起保持零改动。
  - 用户工作区既有项（`D docs/test.jpg`、`?? desktop/package-lock.json`、`?? docs/home3d/`、`?? docs/项目设计执行方案.txt`）及 2 个历史 worktree 均未改动、未暂存、未清理。
  - 严格未执行 `git push`、`git tag` 或历史重写。

---

## 4. 尚存问题与限制

1. **Web 前端实时浏览器操作**：本次针对前端类型检查、Vite 生产构建及 `pluginState.test.ts` 工具逻辑完成自动化验证，未新启前端开发服务器执行浏览器人工/自动化点击截图（M7 页面新增交互依赖后端实时运行）。
2. **外部硬件与真机环境限制**：延续全项目诚实口径——本地无真实 Home Assistant / RTSP 摄像头 / Android SDK / Xcode / Docker 引擎及用户真实小狗照片，对应能力维持 `MOCK_VERIFIED` / `CODE_COMPLETE` / `BASE_FRAMEWORK_DONE` / `RESERVED`，`T-050` 保持 `DEFERRED`。

---

## 5. 最终状态

- **M7 最终状态**：**`INTEGRATION_VERIFIED`（已验收、全栈回归全绿、文档闭环、待独立只读 Verifier 终签后完成本地独立 Commit）**。
