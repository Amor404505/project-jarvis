# Project JARVIS｜研发团队任务看板与交接台账

> 本文件为活跃任务与近期交接入口；热态基线见 [CURRENT_STATE.md](./context/CURRENT_STATE.md)，生效决策见 [ACTIVE_DECISIONS.md](./context/ACTIVE_DECISIONS.md)，分层索引见 [CONTEXT_INDEX.md](./context/CONTEXT_INDEX.md)，完整协议见 [多智能体研发团队执行协议 v1.3.md](./多智能体研发团队执行协议%20v1.3.md)。

---

## 1. 当前基线入口

- **当前阶段**：**M2.5 进行中**（`T-017`–`T-022` 已提交至 `ec78eda`；`T-025`/`T-026` 已提交至 `09c6e6f`；**`T-023-1`～`T-023-6` 全部完成并获独立 Verifier 最终 `GO`，当前工作区保留 4 个修改文件 + 7 个新增文件待提交审批**；`T-027`/`T-028` 暂缓；**下一待启动任务为 `T-024`（M2.5 整体验收与后续回归）**）。
- **热态与决策**：完整当前基线、Git 状态、阻塞边界与生效技术决策已抽离至 [CURRENT_STATE.md](./context/CURRENT_STATE.md) 与 [ACTIVE_DECISIONS.md](./context/ACTIVE_DECISIONS.md)。
- **历史归档（L3）**：`T-001`–`T-022` 全量任务、7 项历史遗留观察与 M2/M2.5 前期决策已无损归档至 [TASKS_HISTORY_T001_T022.md](./context/archive/TASKS_HISTORY_T001_T022.md)。

---

## 2. 活跃、预留与待办任务看板

| 任务 ID | 所属里程碑 | 目标 | 逻辑负责人 | 依赖 | 允许改动范围 | 状态 | Verifier 结论 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| T-001～T-022 | M1 / M2 / M2.5 前期 | 已验收并提交的历史任务全量记录（含 `T-013-P1/P2/P3`、`T-017`–`T-022`，已提交至 `ec78eda`） | Coordinator + 各执行/验收角色 | — | 已无损归档至 [TASKS_HISTORY_T001_T022.md](./context/archive/TASKS_HISTORY_T001_T022.md) | **已归档** | **见归档明细** |
| T-014 | M2 语音 | **预留编号（M2 Web 语音交互）**：前端麦克风采集、`@ricky0123/vad-web`、`tts_segment` MP3 分段播放与打断交互 | — | `T-013` | `web/` | **预留（未启动）** | — |
| T-015 | M3 桌面端 | **预留编号（M3 Windows 桌面端基座）**：独立 Windows 桌面应用框架搭建与核心对话/语音接入 | — | `M2` | 未来 `desktop/` | **预留（未启动，严禁覆盖）** | — |
| T-016 | M3 桌面伙伴 | **预留编号（M3 桌面悬浮小狗伙伴）**：基于用户提供真实小狗照片的自然动作状态机与桌面协同 | — | `T-015` | 未来 `desktop/` | **预留（未启动，严禁覆盖）** | — |
| T-023 | M2.5 前端 | **批次 G：Web 统一工作流、多模型与知识库管理界面**：模型管理与测活页、知识库管理与检索调试页、统一对话页 DAG 进展/审批与引用角标及 `browser` 实测 | `@frontend` + `browser` + `@verifier` | `T-018, T-019, T-020, T-022` | `web/` | **已完成（T-023-1～T-023-6 全部完成，待提交审批）** | 独立 Verifier 最终 **GO**（`7 PASS / 0 FAIL / 0 待确认`）；Browser E2E 全通；Human Supervisor 已批复验收 |
| T-024 | M2.5 整体验收 | **批次 H：全链路集成回归、安全测试与总验收**：M1 SSE + M2 语音 WS + 多模型 + RAG + 多 Agent 联合实测、`docs/learning/` 沉淀与独立 Verifier 总验收 | Coordinator + `@verifier` | `T-023` | 测试、`docs/learning/`、`docs/TEAM_TASKS.md` | **待启动** | — |
| T-025 | 上下文治理 | 建设 `docs/context/` 热数据入口、无损归档 `T-001`–`T-022` 历史交接、瘦身 `TEAM_TASKS.md` 并保持轻量 `GEMINI.md` | Coordinator + `@verifier` | `ec78eda` | `docs/context/`、`docs/TEAM_TASKS.md`、`GEMINI.md` | **已完成（7b2a73e 追认 + 状态收口）** | T-025/T-026 联合实质核验 11/11 PASS（含 T-025 分层/归档/链接）；原始 Verifier NO-GO（V1.1 门禁异常）；Human Supervisor 路径 B 追认；最终状态：**GO** |
| T-026 | 上下文治理 | 新增 `jarvis-context-handoff` 技能、子 Agent 最小 Brief 模板与 `context-hygiene.md`，升级现有 4 个 Skills | Coordinator + `@verifier` | `T-025` | `.agents/skills/`、`.agents/rules/context-hygiene.md` | **已完成（7b2a73e 追认 + 状态收口）** | T-025/T-026 联合实质核验 11/11 PASS（含 T-026 技能/规范）；原始 Verifier NO-GO（V1.1 门禁异常）；Human Supervisor 路径 B 追认；最终状态：**GO** |
| T-027 | 上下文治理 | 项目级生命周期 Hooks 与上下文预算监控脚本（`T-027`） | — | `T-026` | `.agents/hooks*`、脚本（本轮禁止创建） | **暂缓（未批准实施）** | — |
| T-028 | 上下文治理 | 新窗口冷启动实测与预算达标验证（含 25k–45k Token 启动开销实测） | — | `T-026, T-027` | 只读实测 | **暂缓（未批准实施）** | — |

### 2.1 T-024 / 后续集成回归登记事项（来自 T-023 验收观察）
1. **ADMIN 角色场景路由策略保存真实浏览器测试**：验证管理员账号修改并保存 `routing/{sceneKey}` 的完整交互与持久化。
2. **DAG 失败步骤重试真实浏览器测试**：制造受控失败步骤并实测步骤级 `retry` 按钮恢复流转。
3. **模型测活 `UNREACHABLE` / API 鉴权失败问题排查**：核查外部模型连接测试异常与鉴权提示边界。
4. **DAG Token 消耗、调用次数和成本统计**：核对多 Agent DAG 运行时的 Token 汇总、调用次数记录与成本统计口径。
5. **敏感操作重复触发的 Agent 层安全保障**：防止同一会话连续请求同一敏感操作时模型口头复述而跳过 `request_sensitive_action`。
6. **Citations 跨页签状态保留体验优化**：评估在切换 `#/models` / `#/knowledge` 后切回 `#/chat` 时保留当轮内存中引用角标的体验方案。

---

## 3. 个人技术学习入口

- **学习归档与进度矩阵**：原 `3.1`–`3.3`（11 篇 `docs/learning/` 技术文档、掌握矩阵与 5 项待学习队列）已完整迁移至 [LEARNING_TRACKER.md](./context/archive/LEARNING_TRACKER.md)，对应教材正文位于 `docs/learning/`。

---

## 4. 最近交接摘要（完整历史见归档）

> 历史全量交接（`T-001`–`T-022`）见 [HANDOFF_ARCHIVE_T004_T022.md](./context/archive/HANDOFF_ARCHIVE_T004_T022.md)。本节仅保留最近 2 轮精简交接。

### 2026-12-15｜T-023｜M2.5 Web 前端开发与端到端验收通过（`Verifier GO`，待提交审批）
- **交付范围**：`T-023-1`～`T-023-6` 全部完成，`web/src/` 共 **4 个修改文件 + 7 个新增文件**（`App.tsx`、`api.ts`、`types.ts`、`styles.css`、`AuthGate.tsx`、`ConfirmDialog.tsx`、`CitationList.tsx`、`AgentDagPanel.tsx`、`ModelsPage.tsx`、`KnowledgePage.tsx`、`ChatWorkflowPage.tsx`），当前工作区待提交，`HEAD` 仍为 `09c6e6f`。
- **验收证据**：`tsc --noEmit` 与 `npm run build` 退出码 `0`；真实三端 Browser E2E 覆盖 M1 回归、分层记忆 `USER_FACT` 写入、模型管理与测活、知识库上传与检索、`FAST` 引用展开、`COMPLEX_DAG` 与工单控制面、`PendingAction` 拒绝/批准及刷新防串味；独立 `@verifier` 给出 **GO**（`7 PASS / 0 FAIL / 0 待确认`），Human Supervisor 已批准验收；6 项后续回归事项已登记至 `2.1` 节。

### 2026-12-15｜T-025 & T-026｜路径 B 追认生效与状态收口（已提交 `09c6e6f`）
- **验收与裁决**：独立 `@verifier` 实质核验 **11/11 PASS**，门禁 `V1.1` 原始 **NO-GO**；经 Human Supervisor 路径 B 追认 `7b2a73e` 生效（最终 `GO`），状态收口修改已获批并提交至 `09c6e6f`。
