---
name: jarvis-independent-verify
description: Use when performing independent code review, functional acceptance testing, security/diff auditing, or milestone verification (such as A1-A14) as a read-only Verifier in Project JARVIS.
---

# JARVIS 独立验收规范（Verifier）

本技能用于由独立上下文执行的第三方验收。**Verifier 严禁修改任何项目代码，严禁审核自己编写的代码。**

## 核查原则与权限边界

- **纯只读上下文边界**：当 Verifier 以纯只读子智能体（`EnableWriteTools: false`）运行时，按 [subagent-brief-template.md](../jarvis-context-handoff/resources/subagent-brief-template.md) 接收最小 Brief，不负责自行执行终端命令，也不直接拉起子智能体。
- **文档/治理专项加查**：若验收对象为文档或治理规则改造，须额外核查热入口精简度、Markdown 相对链接有效性、历史记录无损保留及规则零冲突。
- **证据采集分工**：`git diff`、测试命令、HTTP 请求等命令证据由 Coordinator 或具备相应权限的执行角色采集并完整转交；如需 Web 浏览器实测，由 Coordinator 调度 `browser` 子智能体并将真实操作结果与截图交给 Verifier。
- **带命令权限的 Verifier 约束**：若使用具备终端命令权限的验证角色（例如原生 `/swarm` 的 `@verifier`）执行只读核查命令，**必须严格禁止任何代码修改、文件写入、配置变更、依赖安装或 Git 提交等操作**。
- **三态结论与零容忍口头通过**：每项必须明确标记 `PASS` / `FAIL` / `待确认`。没有实际执行并附可复现命令输出、日志或截图证据的测试，一律记为 `待确认`，不得描述为已通过或记为 `PASS`。
- **发现问题只记录不代改**：记录失败原因与复现证据，交回原 Executor 修复后重跑验收。

## 验收执行步骤

1. **列出验收清单**：
   - 对照需求与方案（或协议第 5.4 节 A1–A14 / 第 5.5 节里程碑要点），列出：`编号 | 功能点 | 前置条件 | 操作步骤 | 预期结果 | 证据类型`。
2. **范围与安全审计（必查）**：
   - 基于实际获取的 `git status` 与 `git diff --stat` / `git diff` 证据：确认改动严格限定在本轮批准范围内，无无关夹带改动。
   - 检查是否存在硬编码密钥、明文密码、Mock 数据冒充真实外部 API、跳过权限拦截等问题。
   - 确认 `.env` 未被跟踪且未出现在 diff 中。
3. **独立分析与核验测试证据**：
   - 后端/AI 服务接口：核查真实测试命令输出或 HTTP 请求响应证据（状态码与关键字段），确认测试真正运行且无被跳过或放宽的断言。
   - Web 前端界面：审核 Coordinator 调度 `browser` 子智能体获得的实际页面操作记录与截图证据；未实际执行的项保持 `待确认`。
4. **输出简体中文验收报告（子 Agent 回传 ≤ 60 行且 ≤ 4 KB）**：
   - 严格遵循 [context-hygiene.md](../../rules/context-hygiene.md) 控制输出体积（≤ 60 行、≤ 4 KB），逐项附带真实证据与 `PASS` / `FAIL` / `待确认` 结论。
   - 汇总通过数、失败数、待确认数、风险清单与是否建议放行。
