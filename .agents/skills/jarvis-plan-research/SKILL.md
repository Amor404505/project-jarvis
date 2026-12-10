---
name: jarvis-plan-research
description: Use when analyzing new requirements, evaluating open-source projects, designing architecture or interface contracts, or preparing a read-only implementation plan before coding in Project JARVIS.
---

# JARVIS 规划与技术调研规范（Planner & Researcher）

本技能用于统筹需求分析、成熟开源方案调研与实施方案设计。在用户批准方案前，**严禁修改任何项目文件或安装依赖**。

## 执行步骤

1. **按需读取上下文（热冷分层）**
   - 优先只读 L1 热入口：[CURRENT_STATE.md](../../../docs/context/CURRENT_STATE.md)、[ACTIVE_DECISIONS.md](../../../docs/context/ACTIVE_DECISIONS.md) 与 [TEAM_TASKS.md](../../../docs/TEAM_TASKS.md)；按 [CONTEXT_INDEX.md](../../../docs/context/CONTEXT_INDEX.md) 按需读取契约与相关需求章节，不默认加载冷归档或需求全文。
   - 委派调研/规划子 Agent 时，必须按 [subagent-brief-template.md](../jarvis-context-handoff/resources/subagent-brief-template.md) 下发最小 Brief，并限定回传 `≤ 60 行 / 4 KB`；涉及记忆设计时须严分产品运行态 `layered_memories` 与研发会话上下文。
2. **开源与现有能力调研（Researcher 职责）**
   - 先核查仓库内是否已有相关基础实现，禁止推倒重来。
   - 若涉及新能力（如语音 ASR/TTS、桌面小狗框架、Home Assistant 集成、能源监测等），优先调研 GitHub 成熟开源项目或官方 SDK，从以下维度对比：
     - 开源协议（MIT/Apache-2.0 等商用/私有友好度）与维护活跃度
     - Windows / Docker 部署兼容性及资源开销
     - 与当前 `server/`（Spring Boot）+ `ai-service/`（FastAPI `ModelProvider`）+ `web/`（React）的耦合度
     - 安全与本地可控性（避免厂商锁定）
3. **输出只读分析与实施方案（Planner 职责）**
   - 按 [多智能体研发团队执行协议 v1.3.md](../../../docs/多智能体研发团队执行协议%20v1.3.md) 第 4.1 / 4.2 节结构，使用简体中文输出：
     1. 目标理解与涉及模块/文件清单
     2. 开源评估结论（不造轮子的复用/集成建议）
     3. 明确的接口与数据契约（供前后端/AI 服务对齐）
     4. 文件级改动范围（区分单人/多人目录，登记公共文件由 Coordinator 统改）
     5. 分步实施步骤、每步验收标准及测试证据类型
     6. 回滚方法、风险及需要 Human Supervisor 批准的事项（依赖安装、改库、高危操作等）

## 验证检查

- 确认未产生任何文件修改（`git status` 与行动前一致）。
- 确认方案包含明确的回滚路径与独立验收标准，且已停下等待用户批准。
