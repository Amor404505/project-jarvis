# Project JARVIS Mini PC / Docker 迁移方案（`CODE_COMPLETE`）

> 诚实口径说明：当前 Windows 宿主机未安装 Docker Engine，因此 `deploy/docker/` 容器编排文件按 **`CODE_COMPLETE`** 交付，待迁移至安装有 Docker 的 Mini PC 或 Linux 主机时执行实跑验证。

## 迁移步骤
1. 在原 Windows 服务器执行 `backup-jarvis.ps1` 生成经过 `SHA256SUMS.txt` 校验的数据库与 KB 文件备份包。
2. 将仓库目录与 `.env`（手工安全传输，不经过 Git）复制至目标 Mini PC。
3. 执行 `docker compose -f deploy/docker/docker-compose.yml up -d --build` 启动内网隔离栈。
4. 通过 `restore-jarvis.ps1` 或标准 `mysql` 客户端将 `db-dump.sql` 导入容器 `mysql` 服务，并拷贝 `files/kb` 至 `jarvis_kb` 卷。
5. 远程访问采用 Tailscale / WireGuard 等加密 VPN 接入，严禁对公网开放 3306 / 8001 / 6333。
