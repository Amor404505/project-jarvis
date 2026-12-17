# Project JARVIS｜产品化架构与家庭服务器部署方案（PRODUCTIZATION-AND-DEPLOYMENT-STRATEGY）

> **文档基线**：2026-12-17（`master` 分支 `HEAD = 4469a16`）  
> **核心路线**：采用 **B 架构设计，A 方式先使用**；第一阶段以现有 Windows 10 主机作为 JARVIS 家庭服务器，并保持未来向 Mini PC / 容器化 / 多租户云端平滑迁移的能力。

---

## 1. 产品化方向：B 架构设计、A 方式先使用

### 1.1 定位与边界原则

- **B（架构前瞻性）**：底层数据模型、身份认证、权限模型、版本发布与客户端接入契约从架构层面预留多用户、多家庭、客户端独立发布与远程/私有化部署扩展能力。
- **A（当前使用方式）**：当前仅服务 Human Supervisor 本人及家庭成员，默认开启单家庭模式，**不开发**商业收费、公开自助注册、计费系统或运营后台。

### 1.2 面向未来多家庭与多用户的数据隔离演进路径

当前基线数据库（17 张核心表 + 6 张智能家居/3D 表）已具备 `user_id` 维度的会话、待办、记忆、知识库、模型配置与操作审计隔离，但在智能家居（`smart_home_rooms`、`smart_home_devices`、`smart_home_scenes`、`home_floor_plans`、`smart_home_ha_configs`）尚未引入租户/家庭主键。后续演进原则如下：

| 演进维度 | 当前 A 方式（单家庭） | 未来 B 架构（多家庭/多用户/私有化） | 迁移兼容性设计 |
|---|---|---|---|
| **租户边界** | 默认单家庭上下文（隐式 `family_id = 1`） | 新增 `families`、`family_members` 表；所有家居设备、房间、场景、户型、日程及共享知识库绑定 `family_id` | 增量 SQL 脚本为存量表补充 `family_id BIGINT NOT NULL DEFAULT 1` 与联合索引，存量数据零重写 |
| **用户注册与准入** | 首个注册用户为 `ADMIN`，后续为 `MEMBER`；家庭内人工管理 | 支持 `REGISTRATION_MODE=INVITE_ONLY`（A 模式默认）/ `OPEN`（B 模式开关），以及家庭邀请码加入 | 保留 `AuthController` JWT 契约，扩展 `CHILD` 角色与 `family_id` 声明 |
| **设备与数据隔离** | 用户级（会话/待办/记忆/KB）+ 全局单家庭家居 | 严格按 `family_id` 隔离设备控制、HA 配置、SSE 广播通道（`/api/smart-home/events` 按家庭分区推送）与 Qdrant Payload 过滤 | `SmartHomeService`、`KnowledgeService` 统一通过 `TenantContext` 获取 `familyId` |
| **统一身份与多端会话** | 无状态 JWT（7 天过期，无 Refresh Token 与设备管理） | 扩展 `user_sessions` / `refresh_tokens` 表，支持多端设备登记、单端吊销与短期 Access Token + Refresh Token 轮换 | 保留 `/api/auth/login` 与 `/api/auth/me` 向后兼容，新增 `/api/auth/refresh` 与 `/api/auth/sessions` |
| **AI 能力与模型路由** | 通过 `ModelProvider` 统一抽象与场景路由托管 Key | B 架构下可按家庭或系统级分配路由策略与配额熔断（继承 `model_usage_logs` + `T-027`） | 不绑定单一云厂商，支持 DeepSeek / OpenAI / Ollama / 私有网关 |

---

## 2. 第一阶段家庭服务器方案：现有 Windows 10 主机部署

### 2.1 硬件与环境基线

- **主机配置**：Windows 10、Intel i7-9700（8 核）、32GB RAM、充足 SSD 空间。
- **阶段策略**：暂不购买 Mini PC，利用现有 i7-9700 + 32GB 内存主机作为 JARVIS 第一阶段家庭服务器。
- **硬性约束**：**绝不为了部署而破坏当前 `d:\project-jarvis` 开发环境与开发数据库。**

### 2.2 开发环境与运行态服务隔离方案

| 隔离项 | 开发环境（当前 `d:\project-jarvis`） | 第一阶段家庭运行态（建议隔离目录） |
|---|---|---|
| **代码与运行目录** | `d:\project-jarvis\`（Git 工作区，Maven/Vite 热重载） | `D:\jarvis-server-runtime\`（仅放打包后的 `jarvis-server.jar`、`ai-service` 发布副本、`web/dist` 静态产物与 `Caddyfile`） |
| **数据库 Schema** | `MYSQL_DB=jarvis`（开发联调库） | `MYSQL_DB=jarvis_prod`（独立 MySQL 8.4 库与独立运行态账号，绝不共用测试数据） |
| **数据与日志目录** | `d:\project-jarvis\data\`、`logs\` | `D:\jarvis-server-runtime\data\`（知识库、户型图、Qdrant）、`D:\jarvis-server-runtime\logs\` |
| **监听端口** | 开发 `5173` / `8080` / `8001` | 运行态建议通过反向代理统一暴露 `443`/`8443`（HTTPS），后端运行在独立端口（如 `18080` / `18001`，避免与日常调试冲突） |
| **配置文件** | `d:\project-jarvis\.env`（受 `.gitignore` 保护） | `D:\jarvis-server-runtime\config\.env.prod`（独立生成强 `JWT_SECRET`、`SECRET_ENCRYPTION_KEY` 与 `AI_INTERNAL_TOKEN`，仅管理员可读） |

### 2.3 服务托管、开机自启与休眠管理

1. **日常使用与服务隔离**：
   - 将 JARVIS 运行态作为 Windows 后台服务运行（推荐使用 **NSSM** 或 Windows 任务计划程序 `ONSTART` + 独立低权限运行账号），不占用用户交互式桌面窗口。
   - 预留资源上限：JVM 参数限制 `-Xms512m -Xmx2g`，Python AI 服务与 Qdrant 占用约 0.5–1.5GB，未来可选 Ollama / Home Assistant / Frigate 时，32GB 内存可安全保留 16GB+ 给日常桌面办公与游戏使用。
2. **服务开机自启**：
   - 依赖顺序：`MySQL84`（Windows 服务自动启动） -> `jarvis-ai-service`（Uvicorn） -> `jarvis-server`（`java -jar`） -> `caddy`（静态前端托管 + 反向代理）。
   - 后续接入 Home Assistant / 摄像头 NVR（如 `go2rtc` / `Frigate`）时，在 Windows 10 上以 Docker Desktop（WSL2 后端）或独立受控服务运行，并设置 `restart: unless-stopped`。
3. **电脑休眠与电源管理**：
   - 作为家庭服务器运行期间，插电模式下必须关闭系统自动休眠与硬盘休眠（`powercfg /change standby-timeout-ac 0`、`powercfg /change hibernate-timeout-ac 0`），允许仅关闭显示器（`monitor-timeout-ac 10`）以兼顾节能与服务在线。
   - 如日常电脑需要临时关机或重启，所有服务须支持优雅停机（`SIGTERM`）与开机自恢复。

### 2.4 数据库备份、健康检查与异常恢复

1. **定期自动备份**：
   - 通过 Windows 任务计划程序每日凌晨定时执行备份脚本：
     - `mysqldump --single-transaction --routines --triggers jarvis_prod > D:\jarvis-backups\db\jarvis_prod_YYYYMMDD_HHMM.sql.gz`
     - 同步快照 `D:\jarvis-server-runtime\data\`（含 `kb` 上传文档、`floorplans` 户型底图与 `qdrant` 索引目录；备份 Qdrant 本地目录前需短暂协调写入静默或切换为独立 Qdrant 服务模式）。
   - **保留策略**：本地保留最近 7 天每日备份 + 最近 4 周每周归档，并预留异地/NAS 同步钩子。
   - **恢复演练**：定期在独立测试库 `jarvis_restore_verify` 执行恢复校验，确保备份文件可用。
2. **服务健康检查与异常恢复**：
   - 健康检查端点：Java 后端 `/api/health`、AI 服务 `/health`、MySQL 连通性探测、反向代理存活检查。
   - 守护策略：NSSM / 看门狗脚本每 30 秒巡检一次，连续失败 3 次执行受控重启（带指数退避与每日最大重启次数熔断，防止死循环），失败告警写入审计日志并预留通知推送入口。
3. **日志管理**：
   - `jarvis-server` 与 `ai-service` 配置按天/大小滚动切分日志（单文件上限 50MB，保留 14–30 天），严禁将 Token、API Key、用户密码或原始密钥写入日志。

### 2.5 局域网访问、安全远程访问与 Mini PC 平滑迁移

1. **局域网访问**：
   - Windows 防火墙仅放行 Caddy 反向代理入口端口（如局域网 HTTPS `8443` 或 `443`），**禁止**将 MySQL（`3306`）、AI Service（`8001`）直接暴露到局域网或公网。
   - `CORS_ALLOWED_ORIGINS` 明确配置局域网主机 IP / 内网域名与客户端协议来源（禁止生产态使用 `*`）。
2. **未来安全远程访问**：
   - 优先采用 **WireGuard / Tailscale 私有组网** 或 **Cloudflare Tunnel + 双向认证/TLS**，不直接在家庭宽带路由器开放裸 HTTP 管理端口。
   - 外网访问路径必须全链路 HTTPS/WSS，高危智能家居控制（门锁、电箱总闸）强制保留 `PendingAction` 审批 + 过期保护 + 管理员复核。
3. **未来迁移至 Mini PC 的零业务代码改动原则**：
   - 所有服务端配置全部通过环境变量（`.env` / Compose env）注入，不硬编码 `D:\` 路径、Windows 注册表或特定主机 IP。
   - 数据存储严格收敛在 `MySQL` 数据库与统一 `JARVIS_DATA_DIR`（含 `kb`、`floorplans`、`qdrant`）。
   - 迁移至独立 Mini PC 时，只需部署同版本 `docker-compose.yml`（`mysql` + `qdrant` + `ai-service` + `server` + `web/caddy` + `homeassistant`），导入 `mysqldump` 备份与 `data/` 目录，客户端仅更新服务器地址即可无缝切换，业务代码零修改。

---

## 3. 统一多端架构原则

```mermaid
flowchart TB
    subgraph Clients["多端客户端层（仅负责交互、呈现与端侧能力采集）"]
        Web["Web 控制台 & 3D 数字孪生<br/>React 19 + TS + Three.js"]
        Win["Windows 桌面端 & 悬浮小狗<br/>Tauri 2 (EXE) + 系统托盘"]
        Android["Android App (APK)"]
        iOS["iOS App (TestFlight / App Store)"]
        Panel["玄关智能家居中控屏 (自适应/PWA/平板端)"]
    end

    subgraph Gateway["统一接入与反向代理层"]
        Proxy["Caddy HTTPS / WSS 反向代理"]
    end

    subgraph Backend["统一 JARVIS 核心服务端（第一阶段运行于 Win10 家用主机）"]
        Server["Java Spring Boot 主后端<br/>统一 Auth/JWT/RBAC/PendingAction/Audit/SSE/WS"]
        AI["Python FastAPI AI 核心<br/>ModelRouter / DAG Agent / RAG / Voice ASR+TTS"]
        DB["MySQL 8.4 + Qdrant"]
        HA["Home Assistant / 虚拟 IoT / NVR (go2rtc/Frigate)"]
    end

    Web & Win & Android & iOS & Panel -->|HTTPS REST / SSE / WSS| Proxy
    Proxy --> Server
    Server -->|X-Internal-Token 内网调用| AI
    Server --> DB
    Server --> HA
```

### 多端架构硬性约束

1. **禁止客户端自建业务大脑**：Windows、Android、iOS、玄关中控屏均不得各自实现模型直连、Prompt 编排、Agent 调度、RAG 检索或直接对接 Home Assistant。
2. **统一 API 与权限网关**：全部客户端共用 Spring Boot `/api/**`（REST）、`/api/smart-home/events`（SSE）、`/api/chat/stream`（SSE）与 `/api/voice/ws`（WebSocket + 一次性 `ws-ticket`）。
3. **统一安全与审批语义**：无论请求来自 Web、桌面小狗弹窗、手机 App 还是语音指令，门锁/总闸等敏感控制均由后端 `SmartHomeService` + `WorkspaceService` 统一生成与裁决 `PendingAction`，并在各端同步待审批状态。
4. **多端配置隔离**：客户端各自持久化服务端基地址（支持局域网地址与远程安全隧道地址切换）、本地设备 Token、外观偏好，卸载重装或升级不得丢失服务端主数据。
