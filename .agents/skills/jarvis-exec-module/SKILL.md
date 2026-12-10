---
name: jarvis-exec-module
description: Use when implementing an approved task or bugfix within a designated module directory (web/, server/, ai-service/, or docs/) in Project JARVIS, enforcing directory boundaries and evidence collection.
---

# JARVIS 模块开发执行规范（Executor）

本技能用于按已批准的实施方案开展代码开发。未获用户批准方案前，禁止进入本流程。

## 执行边界

1. **严格目录锁**：仅修改任务分配清单中允许的目录/文件（`@frontend`->`web/`、`@backend`->`server/`、`@ai`->`ai-service/`、`@docs`->`docs/`）。
2. **禁止越权改公共文件**：`pom.xml`、`package.json`、`vite.config.*`、`.env.example`、`.gitignore`、数据库迁移及跨端契约定义，必须由 Coordinator 统一修改；发现需要调整时立即停下上报。
3. **禁止并发冲突**：多人并行改动时必须在 `workspace="share"` 或 `"branch"` 隔离环境中工作；禁止两人同时修改同一文件。
4. **安全红线**：绝不读取、打印、硬编码或写入 `.env` 真实密钥；安装任何新依赖（npm/Maven/pip/MCP）前必须先说明来源、版本、用途与风险并等待用户批准。

## 实施与自测步骤

1. **实现前核对**：按任务专属最小 Brief 仅读取相关契约及前序 Worker 交付代码（不凭空假设，不泛读冷归档）。
2. **小步实现**：只做本轮批准范围内的改动，不顺手重构无关代码，不重写已完成的基础对话模块。
3. **自测与留证**：
   - 运行对应模块的构建或单元测试（如后端 Maven 测试、AI 服务 `pytest`、前端 `tsc` / 构建），保留真实命令与完整输出摘要。
   - 若修改涉及界面交互，由 Coordinator 调度 `browser` 子智能体开展前端实测，或由 Executor 在报告中明确列出尚待验证的前端项目。
4. **边界自查**：
   - 执行 `git status` 与 `git diff --stat`（及必要的 `git diff`）核对实际修改的文件路径。
   - 如发现任何超出授权范围的改动，立即停止并向 Coordinator 如实报告。

## 交付报告格式（简体中文，≤ 60 行且 ≤ 4 KB）

受 [context-hygiene.md](../../rules/context-hygiene.md) 约束，子 Agent 交付报告正文**严格 ≤ 60 行且 ≤ 4 KB**（仅保留关键命令、退出码与结果摘要）：
- **查看过的路径**：
- **实际改动的文件**：
- **运行的命令与真实输出证据**：
- **未完成项 / 已知风险**：
