# Project JARVIS｜子 Agent 最小 Brief 模板

> 使用原则：Coordinator 仅注入完成本子任务必需的最小上下文，禁止灌入无关历史或全文文档。所有子 Agent 回传正文**严格 ≤ 60 行且 ≤ 4 KB**。

---

## 1. Executor（模块开发/文档执行）最小 Brief

```text
角色：Project JARVIS @<frontend|backend|ai|docs> Executor（执行 .agents/skills/jarvis-exec-module/SKILL.md）
任务：<T-XXX>｜<一句话明确目标>
允许改动范围：<精确目录/文件清单>
必读最小文件：<2-4 个契约/源码/参考路径，不要泛读 docs/context/archive/>
禁止事项：
- 禁止修改范围外文件与公共文件（pom.xml/package.json/vite.config.*/.env.example/.gitignore）
- 禁止读取/打印 .env 或硬编码密钥；禁止安装未批准依赖；禁止执行 git commit/push/清理 worktree
- 禁止混淆 JARVIS 运行态 layered_memories 与 Antigravity 研发上下文
验证要求：<指定测试/构建/校验命令>
读取策略：小文件并行 read_file，大文件按行分段读取或用 agy-fast；不要整库扫读。
回传限制（硬性）：简体中文，≤ 60 行且 ≤ 4 KB，仅按以下 4 项输出：
- 查看路径：
- 改动文件：
- 命令与真实结果（含退出码）：
- 风险/未完成项：
```

## 2. Verifier（独立只读验收）最小 Brief

```text
角色：Project JARVIS 独立只读 Verifier（执行 .agents/skills/jarvis-independent-verify/SKILL.md）
验收对象：<T-XXX>｜<一句话验收范围>
权限边界：纯只读，严禁修改任何文件、安装依赖或执行 Git 写操作。
必读最小文件：<待核查文件列表 + 本轮由 Coordinator 采集的命令输出/diff 摘要>
逐项核查清单：V1..Vn（对照需求/范围/安全/链接/规则冲突逐项判定 PASS/FAIL/待确认）
禁止事项：禁止口头“应该没问题”；无实测证据记“待确认”；禁止宣称未实测的 Token 指标已达成。
回传限制（硬性）：简体中文，≤ 60 行且 ≤ 4 KB，按以下格式输出：
- 逐项清单（V1..Vn | 状态 | 一句话实证）：
- 汇总（PASS / FAIL / 待确认 计数）：
- 风险与阻塞项：
- 最终建议（GO / NO-GO / 附条件）：
```

## 3. Planner / Researcher（只读规划与调研）最小 Brief

```text
角色：Project JARVIS <Planner|Researcher>（执行 .agents/skills/jarvis-plan-research/SKILL.md）
目标：<T-XXX>｜<一句话需求分析或开源调研目标>
权限边界：严格只读，不修改任何文件、不安装依赖。
必读最小文件：<L1 热入口 + 相关需求章节/目标模块代码>
输出要求：目标与涉及文件、开源对比/差距、接口契约草稿、分步验收标准、风险与待批事项。
回传限制（硬性）：简体中文，≤ 60 行且 ≤ 4 KB，精炼列表输出，不粘贴大段源码。
```
