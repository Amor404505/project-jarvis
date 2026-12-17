# Project JARVIS｜上下文分层索引（CONTEXT_INDEX）

> L1/L2 导航入口。新会话按 L0 -> L1 顺序启动，严禁默认全量加载 L3 冷归档或需求/协议全文。

| 层级 | 加载时机 | 文件范围 | 用途说明 |
| --- | --- | --- | --- |
| **L0 常驻** | 平台自动加载 | [../../GEMINI.md](../../GEMINI.md) | 团队定位、八条原则、角色边界与热启动入口 |
| **L1 热入口** | 新会话首读（仅此 3 份） | [CURRENT_STATE.md](./CURRENT_STATE.md)、[ACTIVE_DECISIONS.md](./ACTIVE_DECISIONS.md)、[../TEAM_TASKS.md](../TEAM_TASKS.md) | 掌握当前进度、Git 基线、生效决策与活跃任务 |
| **L2 按需** | 触发对应任务时读取 | `.agents/skills/*/SKILL.md`、[../../.agents/rules/context-hygiene.md](../../.agents/rules/context-hygiene.md)、`docs/contracts/*.md`、[../product/PROJECT_CONTINUITY_REGISTER.md](../product/PROJECT_CONTINUITY_REGISTER.md)、[../product/PRODUCT_FEATURE_CATALOG.md](../product/PRODUCT_FEATURE_CATALOG.md)、[../product/FEATURE_COMPLETION_MATRIX.md](../product/FEATURE_COMPLETION_MATRIX.md)、[../product/PRODUCT_ROADMAP.md](../product/PRODUCT_ROADMAP.md)、[../product/FEATURE_TRACEABILITY.md](../product/FEATURE_TRACEABILITY.md)、目标模块源码 | 规划/开发/验收/Git 门禁、产品连续性档案与模块契约 |
| **L3 冷归档** | 仅排查历史或学习时读取 | [archive/TASKS_HISTORY_T001_T022.md](./archive/TASKS_HISTORY_T001_T022.md)、[archive/HANDOFF_ARCHIVE_T004_T022.md](./archive/HANDOFF_ARCHIVE_T004_T022.md)、[archive/LEARNING_TRACKER.md](./archive/LEARNING_TRACKER.md)、[../多智能体研发团队执行协议 v1.3.md](../多智能体研发团队执行协议%20v1.3.md)、[../requirements.md](../requirements.md)、`docs/learning/` | 历史台账、交接全文、学习记录与完整协议/需求基线 |

## 归档与瘦身铁律
1. **先迁后改**：历史任务与交接必须先完整迁入 `docs/context/archive/` 并核验 0 丢失后，方可瘦身 `docs/TEAM_TASKS.md`。
2. **指标实事求是**：分层索引旨在降低常规启动冗余，**不宣称 25k–45k Token 启动预算已达成**，实际效果由 `T-028` 新窗口实测验证。
