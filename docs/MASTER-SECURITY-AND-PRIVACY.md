# Project JARVIS｜安全与隐私架构说明（MASTER-SECURITY-AND-PRIVACY）

## 1. 密钥与数据保护
- `.env` 已被 `.gitignore` 严格忽略，仓库仅跟踪无密钥模板 `.env.example`；后端对模型 API Key 与 Home Assistant Access Token 采用 AES-GCM 加密入库，前端展示统一脱敏。
- 备份脚本（`backup-jarvis.ps1`）仅通过子进程环境变量 `$env:MYSQL_PWD` 传密并在 `finally` 立即清除；备份清单 `backup-manifest.json` 仅记录配置键名，明确标注 `includesSecrets = false`；拷贝 KB 文件时显式排除 `.env*`、`*.key`、`*.pem`。
- 恢复脚本（`restore-jarvis.ps1`）在导入数据库前强制执行全量 `SHA256SUMS.txt` 校验，不一致立即终止。

## 2. 高危操作与人工审批边界（`T-049` 加固）
- 门锁（`front_door_lock`）、主电箱总闸（`main_breaker`）及敏感系统操作强制进入 `PendingAction` 审批链：
  - 仅 `ADMIN` 角色可执行审批/驳回，`MEMBER` / `CHILD` 越权审批返回 `403 FORBIDDEN` 并写入审计日志。
  - 审批单带 `expiresAt` TTL，过期返回 `410 GONE`；通过 `REQUIRES_NEW` 数据库条件抢占更新防止并发重复执行；底层控制失败写回 `FAILED`，绝不伪造 `APPROVED`。
  - 离线设备（`online=false`）强制返回 `409 CONFLICT` 拒控，场景批量联动自动跳过离线设备。
  - Home Assistant 适配器默认开启 `verifySsl=true`，支持显式配置校验证书。

## 3. 多用户、多家庭与儿童安全隔离（`M4` + `M7`）
- **儿童角色（`CHILD`）沙盒**：
  - 后端禁止 `CHILD` 执行智能家居设备控制、场景触发、模型与预算修改、插件管理及家庭管理（返回 `403`）。
  - AI Service `tools/registry.py` 强制拦截 `CHILD` 调用敏感家居控制与不受限联网搜索工具（返回 `status="REJECTED"`）。
- **多家庭数据与预算隔离（`M7`）**：
  - 家庭成员、邀请码（单次使用防重放 `409`、过期 `410`）、日程通知、儿童档案、摄像头隐私策略、插件配置及 `ModelBudgetService` Token 用量统计均按 `family_id` 严格隔离；跨家庭调权与跨用户吊销设备会话均返回 `403`。

## 4. 语音与摄像头隐私红线
- **语音隐私**：麦克风由用户手动点击开启，页面明示本地/服务端处理通道；严禁未经授权将录音上传第三方云服务。
- **摄像头宠物视觉（`T-043`）**：默认 `authorized=false, privacyMode=true, enabled=false`，且内置插件 `camera-vision` 默认停用；未获管理员显式授权或开启隐私遮蔽时，后端与 AI Service 均拒绝图像分析请求。

## 5. 网络暴露与 Git 发布红线
- MySQL `3306`、AI Service `8001`、Qdrant `6333` 仅限本机或 Docker 内部网络访问，严禁暴露公网；外网访问必须走加密 VPN。
- 本轮全自动研发仅执行本地阶段 `git commit`，严禁自动 `git push`、`git tag` 或公开发布。
