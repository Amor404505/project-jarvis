---
name: jarvis-git-gate
description: Use before any Git commit, tag, branch merge, or remote push in Project JARVIS to audit staged files, verify .env and secret exclusion, and obtain explicit Human Supervisor approval.
---

# JARVIS Git 安全门禁规范

本技能用于保护仓库代码安全。**任何验收通过都不代表自动授权提交；`git commit`、`git tag`、`git push` 必须获得用户对具体清单的明确批准。**

## 绝对禁止事项

- 禁止使用 `git add .` 盲目暂存全部文件。
- 禁止提交 `.env`、密钥、密码、令牌、`logs/`、`node_modules/`、`.venv/`、`target/`、`dist/`、`*.tsbuildinfo`。
- 禁止执行 `git push --force`、改写已推送历史、或未经批准执行 `git reset --hard`。
- 禁止擅自将主分支 `master` 改名或直接向远程推送敏感内容。
- 禁止未经批准顺手清理现有 worktree / 备份，或夹带未批准的 Hooks / 监控脚本。

## 提交前标准检查流程

1. **检查工作区与忽略规则**：
   - 运行 `git status --short -uall` 查看全部改动与未跟踪文件。
   - 运行 `git check-ignore -v .env` 与 `git ls-files .env`，确认 `.env` 被忽略且未被跟踪（若 `git ls-files .env` 有输出，立即中止并上报用户）。
2. **敏感信息与产物扫描**：
   - 检查拟提交文件是否包含 API Key、私钥、数据库密码、调试日志或构建缓存（如 `*.tsbuildinfo`）。
3. **热状态与逐文件暂存核对**：
   - 确认 [CURRENT_STATE.md](../../../docs/context/CURRENT_STATE.md) 与 [TEAM_TASKS.md](../../../docs/TEAM_TASKS.md) 已按 [jarvis-context-handoff](../jarvis-context-handoff/SKILL.md) 同步更新（无篡改未授权排期）。
   - 按本轮批准范围使用 `git add -- <file1> <file2> ...` 显式暂存。
   - 运行 `git diff --staged --name-only` 与 `git diff --staged --stat`（必要时查看详细 diff），向用户完整展示拟提交清单与检查结果。
4. **等待明确批准后执行**：
   - 收到用户明确批准具体提交内容与范围后，按格式 `<类型>(<可选范围>): <中文摘要>` 执行 `git commit`。
   - 若为里程碑节点，仅在用户单独批准后才创建对应 `tag` 或执行 `git push` / `git push --tags`。
