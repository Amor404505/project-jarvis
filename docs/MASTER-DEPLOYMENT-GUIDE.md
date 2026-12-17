# Project JARVIS｜家庭服务器部署与运维总指南（MASTER-DEPLOYMENT-GUIDE）

> **阶段决策**：第一阶段以用户现有 Windows 电脑作为家庭 JARVIS 服务器（默认运行时根目录 `D:\jarvis-server-runtime\`，全脚本参数化），暂不采购 Mini PC；同时提供完整 Docker 迁移包以支持未来无缝迁至 Mini PC 或 Linux 主机。

## 1. 环境前置要求
- Windows 10/11，已安装并运行 `MySQL84`（`mysql.exe` / `mysqldump.exe` 可用）
- JDK 21 + Maven（本地验证：`Java 21.0.13.1`、`D:\dev-tools\maven\bin\mvn.cmd`）
- Python 3.12（`ai-service\.venv` 已配置核心依赖）
- Node.js 22/24 + npm（本地验证：`Node v24.14.1`）

## 2. 配置文件与密钥安全
1. 复制 `.env.example` 为根目录 `.env`，填写 `MYSQL_PASSWORD`、`JWT_SECRET`（≥32 字符）、`SECRET_ENCRYPTION_KEY`（32 字符）、`AI_INTERNAL_TOKEN` 及至少一个模型 Key（如 `DEEPSEEK_API_KEY`）。
2. **严禁将 `.env` 提交至 Git 或拷贝进备份明文清单**。

## 3. Windows 家庭服务器日常运维（`deploy/prod-win10/`）
- **开发模式一键启动 / 停止**：`.\deploy\start-dev.ps1 -WaitReady` / `.\deploy\stop-dev.ps1`
- **生产运行时一键启动**：`.\deploy\prod-win10\start-server.ps1 -RuntimeRoot D:\jarvis-server-runtime`
- **一键停止 / 重启 / 状态巡检**：`stop-server.ps1`、`restart-server.ps1`、`status-server.ps1 -Json`
- **注册开机自启与 5 分钟健康自愈看门狗**：`.\deploy\prod-win10\install-autostart.ps1`（先用 `-DryRun` 预检；卸载用 `uninstall-autostart.ps1`）
- **后台看门狗日志与轮转**：自动写入 `<RuntimeRoot>\logs\`，单文件超过 10 MB 自动滚动保留 5 份历史归档。

## 4. 数据备份、校验与恢复演练
- **执行备份**：`.\deploy\prod-win10\backup-jarvis.ps1 -RetentionDays 14`
  - 使用进程级环境变量 `$env:MYSQL_PWD` 调用 `mysqldump`（命令行与日志均无明文密码），同步打包 KB 文件（排除 `.env*`/`*.key`/`*.pem`）与脱敏配置键清单，并生成全量 `SHA256SUMS.txt`。
- **校验并恢复**：`.\deploy\prod-win10\restore-jarvis.ps1 -BackupDir <备份目录> -TargetDatabase <目标库名>`
  - 恢复前逐文件强制校验 `SHA256SUMS.txt`，任何篡改或缺失立即中止。

## 5. 版本升级、回滚与未来 Mini PC / Docker 迁移
- 升级前务必通过 `GET /api/system/version` 与 `/api/system/update-manifest` 核对版本号和迁移脚本号，先执行 `backup-jarvis.ps1`，再按序应用 `docs/db/V*.sql`；异常时执行对应 `docs/db/R*_rollback.sql` 或 `restore-jarvis.ps1` 回滚。
- 迁移至 Mini PC 时使用 `deploy/docker/docker-compose.yml` 与 `deploy/docker/MIGRATION-GUIDE.md`（当前本地无 Docker Engine，标为 `CODE_COMPLETE`）。

## 6. 局域网与远程访问红线
- 局域网客户端（Web / Windows / Android / iOS / 玄关屏）统一连接家庭服务器 `8080` API（或前端反代 `80`/`5173`）。
- 跨外网远程访问须通过 WireGuard / Tailscale 等加密 VPN 接入，**严禁直接将 MySQL `3306`、AI Service `8001`、Qdrant `6333` 或 Home Assistant 凭证暴露至公网**。
