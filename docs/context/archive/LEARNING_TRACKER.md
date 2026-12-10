# Project JARVIS｜个人技术学习记录与进度跟踪归档

> 本文件完整保留原 `docs/TEAM_TASKS.md` 第 3 节内容（L3 冷归档）。相对链接已校准为从 `docs/context/archive/` 指向 `docs/learning/`。

---

### 3.1 学习文档归档清单（`docs/learning/`）
- **产品研发与技术解析（对应 `T-006` A1–A14）**：
  1. [JARVIS阶段一技术解析-认证与权限控制(A1-A3,A11).md](../../learning/JARVIS阶段一技术解析-认证与权限控制(A1-A3,A11).md)
  2. [JARVIS阶段一技术解析-对话SSE流式与模型路由(A4-A7,A12).md](../../learning/JARVIS阶段一技术解析-对话SSE流式与模型路由(A4-A7,A12).md)
  3. [JARVIS阶段一技术解析-工具调用与安全拦截(A8-A10,A13-A14).md](../../learning/JARVIS阶段一技术解析-工具调用与安全拦截(A8-A10,A13-A14).md)（含阶段一学习总结）
  4. [T-007-M1缺陷修复与全链路补证复盘.md](../../learning/T-007-M1缺陷修复与全链路补证复盘.md)（`T-007` 缺陷根因、修复方案与测试复盘）
- **多智能体研发团队搭建全过程教材（对应长期学习任务）**：
  5. [多智能体研发团队从零搭建教程.md](../../learning/多智能体研发团队从零搭建教程.md)
  6. [多智能体团队架构与角色设计.md](../../learning/多智能体团队架构与角色设计.md)
  7. [Antigravity Subagent与Swarm实战指南.md](../../learning/Antigravity%20Subagent与Swarm实战指南.md)
  8. [多智能体研发团队执行协议设计与实践.md](../../learning/多智能体研发团队执行协议设计与实践.md)
  9. [多智能体团队实战案例复盘.md](../../learning/多智能体团队实战案例复盘.md)
  10. [JARVIS产品研发与技术学习路线.md](../../learning/JARVIS产品研发与技术学习路线.md)
  11. [T-013-M2语音引擎接入、分段契约与全双工联调复盘.md](../../learning/T-013-M2语音引擎接入、分段契约与全双工联调复盘.md)（`T-013` 语音抽象接入、并发取消锁缺陷复盘与实机全链路测试记录）

### 3.2 技术掌握矩阵
- **已有实践基础**：多智能体只读分析/方案/审批/独立验收闭环、Git 逐文件安全门禁、`/swarm` + `worktree` 隔离、`Subagent` 调度、Spring Security 6 异步上下文传播机理、真实三端启停与日志/MySQL 排障。
- **需进一步深化实践**：Spring Boot `@RestControllerAdvice` 统一中文异常处理、Java `HttpClient` 断连兜底与空值防御、React `fetch` SSE 错误态 UI 保留、FastAPI 新增自定义工具与 `ModelProvider` 扩展、跨会话全新冷启动恢复。

### 3.3 待学习与记录队列（暂不打断研发进度，待项目主体完成后系统学习）
1. **认证与全局异常处理（对应 A1/A2/A10）**：Spring Boot `@RestControllerAdvice` 全局中文错误体、Bean Validation 中文提示与前端透传机制。
2. **容错与非空防御（对应 A6b）**：Java `HttpClient` 断连异常处理、`Map.of` 禁空陷阱与前端 SSE `finally` 状态保留设计。
3. **Agent 工具扩展（对应 A8/A9）**：FastAPI `TOOL_SCHEMAS` 注册与测试驱动扩展。
4. **跨会话冷启动恢复（对应 T-008）**：独立新会话读取 `GEMINI.md` / `TEAM_TASKS.md` 的上下文恢复机理及模糊越权指令防线观察。
5. **M2 实时语音与 WebSocket 架构（对应 T-009 / T-010）**：Web Audio 16kHz PCM 采集与 AEC 回声消除、`Silero VAD` 抗噪打断（Barge-in）、Spring `WebSocket` 一次性 `ws-ticket` 安全握手、`AsrProvider`/`TtsProvider` 隔离抽象及开源协议合规边界。
