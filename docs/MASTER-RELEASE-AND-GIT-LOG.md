# Project JARVIS｜阶段发布与本地 Git 提交台账（MASTER-RELEASE-AND-GIT-LOG）

> **Git 策略**：本地分阶段提交至 `master`，**严禁 `git push`、`git tag` 或公开发布**，最终由 Human Supervisor 统一审阅并决定推送。  
> **起始基线**：`4469a165b4ecdc8be65c4b497e9435ede3dfa9bd`（`feat(jarvis): complete T-024 integration regression`）

---

## 1. 阶段提交记录表

| 阶段 | 任务编号 | Commit SHA（完整） | Commit Message | 修改范围摘要 | 测试与 Verifier 结论 |
|---|---|---|---|---|---|
| 基线 | `T-024` | `4469a165b4ecdc8be65c4b497e9435ede3dfa9bd` | `feat(jarvis): complete T-024 integration regression` | M2.5 回归收口 | 历史基线已验收 **GO** |
| **阶段 0（Pre-M3）** | `T-029`–`T-032`, `T-039`–`T-041`, `T-049` | `9fe78963cc5e0b9d5a51d30b5caa53735b5214fb`<br/>`b1cb294ddc2e66cc35971bef3f26cddb7109b3f3` | `docs(plan): establish P0-P3 baseline and master auto-dev roadmap`<br/>`fix(smart-home): complete P2/P3 baseline and T-049 security remediation` | 文档台账 + P2/P3 底座 + `T-049` 全栈加固 | `mvn test` 51/51 PASS、`pytest` 67/67 PASS、`web build` PASS、Browser E2E PASS（0 error）、Verifier **GO** |
| **阶段 1（M3）** | `T-014`, `T-013-P3`, `T-015`, `T-051` | `34132ac875b10dff318ff914de40a5eae3962e3e`<br/>`107bae126a10436214201941568a24482361bb09`<br/>`01d6cb7de13da072bfa72a2340cbf9e561e52b30` | `feat(voice): complete Web voice interaction`<br/>`feat(desktop): complete Windows desktop client`<br/>`feat(pet): complete desktop pet framework` | Web 语音 + Electron 桌面端 + 小狗基础框架 (`BASE_FRAMEWORK_DONE`) | `mvn test` PASS、`pytest` 67/67、`web` build+test 4/4、`desktop` test 5/5+`--smoke-test`+`dist:win` EXE、Browser E2E PASS、Verifier **GO** |
| **阶段 2（M4）** | `T-034`, `T-027`, `T-052`, `T-035`, `T-036`, `T-043`, `T-046`, `T-053` | `7e38927decf157dd2aaae513cf6ec6527a81d87a`<br/>`870e0c01145295e135c1a89b69de77e01a286581`<br/>`721245c31a112ad9bc1f83605ab5feb2a2066cf7` | `feat(agent): complete agent orchestration`<br/>`feat(ai): complete multi-model and knowledge capabilities`<br/>`feat(smart-home): complete smart home integration` | Claude/Gemini/Grok + RAG Rerank/评测 + 预算熔断 + 儿童教育/`CHILD`隔离 + 家庭日程/通知 + 宠物视觉隐私门 + HA WS/红外/模拟能源 + `#/family` | `mvn test` 55/55、`pytest` 71/71、`web` build+test 4/4、`desktop` test 5/5、`#/family` E2E PASS（0 error）、Verifier **GO** |
| **阶段 3（M5）** | `T-037`, `T-054`, `T-047` | `6956a757b229084e6052069bff3890cc132e8624`<br/>`8914cd2447ed6384b8041f0618b322164f50e7b2`<br/>`6e5f419343fcfd26058ca32d6d8641d6612100c4` | `feat(android): complete Android client`<br/>`feat(ios): complete iOS client`<br/>`feat(tablet): complete home control panel` | 统一设备会话与 `/api/auth/{refresh,sessions}` + `mobile/`（Android/iOS 标 `CODE_COMPLETE`）+ Web `#/control-panel` 横屏触控面板 | `mvn test` PASS、`pytest` 71/71、`web` build+test 4/4、`mobile` build+test 3/3、`desktop` test 5/5、`#/control-panel` E2E PASS（0 error）、Verifier 复核闭环 |
| **阶段 4（M6）** | `T-038`, `T-048`, `T-055` | `1b7bfb3dd2d7ae72959f8004b02a2beb388587ff`<br/>`407e9a46921e18fdf7b525238ed17d55b738df2c`<br/>`2c6fb8de135b0b4015fd9dc0f92fb48ae1efc115` | `feat(deploy): complete Windows home server deployment`<br/>`feat(backup): complete backup and recovery`<br/>`feat(update): complete update management` | `deploy/prod-win10/`（参数化、自启、AutoRecover看门狗、日志轮转）+ `backup/restore` + `SystemVersionController` + `deploy/docker/`（标 `CODE_COMPLETE`） | AST 10脚本 PASS、MySQL 临时库真备份恢复 `2:m6-drill-alpha,m6-drill-beta` PASS、`M6SystemVersionTests` PASS、Verifier 观察已修复并提交 |
| **阶段 5（M7）** | `T-056` | `80523cabfb11d7d9c1726f2ee30621cb426ac640`<br/>`9c1bc7ac92a610170f7fb969f84ba14f5837e9f7` | `feat(platform): complete multi-user and multi-home architecture`<br/>`feat(plugin): complete modular extension system` | `V20261217_05` + 多家庭创建/单次邀请/调权与预算隔离 + 7 内建模块/`PluginRegistryController` | `mvn test` + `M7PlatformPluginTests` + 全栈 5 模块 PASS、Verifier **GO** |
| **阶段 6（3D 调研+总交付）** | `3D-EVAL`, `FINAL-DOCS` | `057dde73459531ed3b39ef5b981221c129362400`<br/>`87bfe0f3f5c686b970b00179ae2b91c089cfe79f` | `docs(research): complete 3D visual engine evaluation`<br/>`docs(release): complete master delivery documentation` | `research/3d-visual-evaluation/` 9+4 仓库核验 + `3D-ENGINE-VISUAL-UPGRADE-EVALUATION.md` + 全套 `MASTER-*.md` 总交付包 | 5 模块回归全绿；`home3d/` 零改动；3D 浏览器实机截屏因 429 配额记 `PARTIAL` |
| **M7 最终验收收尾** | `T-056` | *本轮独立收尾提交（见 `git log -n 1`）* | `feat(m7): complete M7 family/plugin frontend consistency, tests and acceptance docs` | Web `#/family` 多家庭治理与插件注册中心前端页签、`pluginState.test.ts`、扩充 `M7PlatformPluginTests`、`M7-FINAL-ACCEPTANCE-AND-GIT-REPORT.md` 与台账同步 | `server` 59/59、`pytest` 71/71、`web` build+test 8/8、`mobile` 3/3、`desktop` 5/5、独立 Verifier **GO** |

---

## 2. 严禁跟踪清单（Commit 前必须核查）

- `.env`、`*.key`、`*.pem`
- `docs/dfc26b2ceae0552fc1219cd8125d3d5e.mp4`、`docs/项目设计执行方案.txt`
- `logs/`、`data/`、`target/`、`dist/`、`node_modules/`、`.venv/`、大型模型文件（`*.bin`, `*.onnx`, `*.gguf`）
