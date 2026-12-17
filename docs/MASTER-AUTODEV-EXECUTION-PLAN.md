# Project JARVIS｜全项目自主研发执行计划（MASTER-AUTODEV-EXECUTION-PLAN）

> **任务包编号**：`JARVIS-MASTER-AUTODEV-001`  
> **执行主体**：Antigravity Coordinator + 多 Agent 协同（Backend / Frontend / AI / Desktop / Mobile / QA / Security / DevOps / Independent Verifier）  
> **执行模式**：一次性授权分阶段自主推进，每阶段必须完成自测 + 集成/E2E + 独立只读 Verifier PASS 后方可本地 `git commit`（严禁自动 `git push`）。

---

## 1. 分阶段执行闸门与交付清单

| 阶段 | 范围 | 必过质量门禁 | 计划本地 Commit（通过 Verifier 后） |
|---|---|---|---|
| **阶段 0（Pre-M3）** | 基线审计保护、4 份主控台账建立、`T-049` 全套安全加固与语音家居上下文修复、`T-050` 维持 `DEFERRED` | `mvn test` 全绿（含 `T049SmartHomeSecurityTests`）、`pytest` 全绿、`npm run build` PASS、Browser E2E PASS、`home3d/` 零改动、Verifier GO | `docs(plan): establish P0-P3 baseline and master auto-dev roadmap`<br/>`fix(smart-home): complete P2/P3 baseline and T-049 security remediation` |
| **阶段 1（M3）** | `T-014` Web 语音交互（WS 全双工 + 浏览器原生可替换引擎 + 连续对话/打断）+ `T-013-P3` 模型缓存脚本 + `T-015` Windows Electron 客户端 + `T-051` 小狗悬浮窗框架 | `mvn test`、`pytest`、`web` 单测+构建、`desktop` 单测+Electron `--smoke-test`+打包验证、Browser E2E、Verifier GO | `feat(voice): complete Web voice interaction`<br/>`feat(desktop): complete Windows desktop client`<br/>`feat(pet): complete desktop pet framework` |
| **阶段 2（M4）** | 多模型扩展（OpenAI/Claude/Gemini/Grok/Ollama）、预算熔断（`T-027`）、知识库增强（XLSX/PPTX/Rerank 预留）、Agent 多步骤编排、HA WS 实时订阅与能源/摄像头架构、日程提醒（`T-036`）、儿童教育（`T-035`）、宠物视觉骨架（`T-043`） | DB 迁移、全量后端/AI/Web 测试、HA Mock WS 测试、权限沙盒（`CHILD`）测试、Verifier GO | `feat(agent): complete agent orchestration`<br/>`feat(ai): complete multi-model and knowledge capabilities`<br/>`feat(smart-home): complete smart home integration` |
| **阶段 3（M5）** | 多端 Refresh Token 与会话管理、`mobile/`（Android + iOS + 手机/平板布局）、玄关中控屏专用大按钮横屏视图（`#/control-panel`） | 后端多端认证测试、Web/Mobile 测试与构建、中控屏 Browser E2E、如实标注 Android/iOS 真机限制、Verifier GO | `feat(android): complete Android client`<br/>`feat(ios): complete iOS client`<br/>`feat(tablet): complete home control panel` |
| **阶段 4（M6）** | Win 家庭服务器生产部署脚本（`D:\jarvis-server-runtime\`）、自启与看门狗、MySQL/文件/知识库备份与**真实恢复演练**、Docker/Mini PC 迁移包、版本更新与回滚机制 | 真实备份与临时库恢复演练通过、部署/看门狗/健康检查测试、版本清单 API 测试、Verifier GO | `feat(deploy): complete Windows home server deployment`<br/>`feat(backup): complete backup and recovery`<br/>`feat(update): complete update management` |
| **阶段 5（M7）** | 多用户/多家庭（`families`、邀请、成员权限、全业务表 `family_id` 隔离）、模块与插件注册/启停/配置/权限声明体系 | 多家庭跨户隔离安全测试、插件启停热控制测试、全量回归、Verifier GO | `feat(platform): complete multi-user and multi-home architecture`<br/>`feat(plugin): complete modular extension system` |
| **阶段 6（3D 调研与总交付）** | `research/3d-visual-evaluation/` 9 个候选项目独立运行与截图对比、`docs/reports/3D-ENGINE-VISUAL-UPGRADE-EVALUATION.md`、`docs/MASTER-*.md` 与 `docs/reports/MASTER-*.md` 最终交付包 | 确认 `web/src/home3d/*` 与 `Home3DPage.tsx` 零改动、`T-050 = DEFERRED`、全量回归测试全绿、最终 Verifier GO | `docs(research): complete 3D visual engine evaluation`<br/>`docs(release): complete master delivery documentation` |

---

## 2. 安全与数据保护红线

1. `.env`、API Key、HA Token、JWT Secret 严禁进入源码、日志或 Git 暂存区。
2. 严禁清理用户现有资产（`docs/dfc26b2ceae0552fc1219cd8125d3d5e.mp4`、`docs/test.jpg`、`docs/项目设计执行方案.txt`）与既有 worktree。
3. 所有 SQL 迁移仅限增量脚本 + 配套回滚脚本，严禁清空已有数据。
4. 门锁（`front_door_lock`）与主电箱（`main_breaker`）审批权限永久锁死 `ADMIN`，普通 `MEMBER` 与 `CHILD` 绝不可自批。
