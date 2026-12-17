# Project JARVIS Windows 家庭服务器部署与运维指南

## 1. 运行时架构（默认目录 `D:\jarvis-server-runtime\`，参数化可迁移）
- 所有脚本支持 `-RuntimeRoot` 与 `-RepoRoot` 参数及环境变量 `JARVIS_RUNTIME_ROOT`、`JARVIS_REPO_ROOT`，业务代码不绑定当前宿主机路径，未来迁移至 Mini PC 仅需复制运行时目录与 `.env` 并恢复数据库即可。
- 端口分工：
  - `8080`：Spring Boot 主后端（面向家庭局域网客户端或反向代理/VPN，承载全部业务鉴权与更新清单）。
  - `8001`：Python FastAPI AI 服务（仅绑定 `127.0.0.1`，不直接对外暴露）。
  - `3306`：Windows `MySQL84`（仅允许本机连接，严禁开放至公网）。
  - `6333`：Qdrant 向量库（可选/本地嵌入存储，仅绑定本机）。

## 2. 常用运维命令
- 一键启动：`powershell -ExecutionPolicy Bypass -File .\deploy\prod-win10\start-server.ps1`
- 一键停止：`powershell -ExecutionPolicy Bypass -File .\deploy\prod-win10\stop-server.ps1`
- 一键重启：`powershell -ExecutionPolicy Bypass -File .\deploy\prod-win10\restart-server.ps1`
- 状态巡检：`powershell -ExecutionPolicy Bypass -File .\deploy\prod-win10\status-server.ps1`
- 注册开机自启与看门狗：`powershell -ExecutionPolicy Bypass -File .\deploy\prod-win10\install-autostart.ps1`

## 3. 数据备份与恢复（严禁明文命令行密码与密钥泄露）
- 全量备份（MySQL + KB 文件 + 脱敏配置清单 + `SHA256SUMS.txt`）：
  `powershell -ExecutionPolicy Bypass -File .\deploy\prod-win10\backup-jarvis.ps1 -RetentionDays 14`
- 校验并恢复至指定数据库（先校验 `SHA256SUMS.txt`，不一致即中止）：
  `powershell -ExecutionPolicy Bypass -File .\deploy\prod-win10\restore-jarvis.ps1 -BackupDir <备份目录> -TargetDatabase jarvis`

## 4. 升级与回滚流程
1. 调用 `/api/system/version` 与 `/api/system/update-manifest` 确认版本与数据库迁移号。
2. 升级前强制执行 `backup-jarvis.ps1` 完成冷备份。
3. 执行增量 SQL 迁移（`docs/db/V*.sql`）并重启服务。
4. 若新版本异常，停止服务 -> 执行对应 `R*_rollback.sql` 或 `restore-jarvis.ps1` -> 切回上一版本 JAR/源码重启。

## 5. 远程访问安全红线
- 家庭局域网直连优先；跨外网访问必须通过 WireGuard / Tailscale 等加密 VPN 接入家庭路由器，严禁将 MySQL `3306`、AI Service `8001`、Qdrant `6333` 或 Home Assistant 管理界面直接映射至公网。
