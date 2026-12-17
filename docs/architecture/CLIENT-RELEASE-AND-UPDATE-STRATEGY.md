# Project JARVIS｜客户端版本发布与自动更新方案（CLIENT-RELEASE-AND-UPDATE-STRATEGY）

> **文档基线**：2026-12-17（面向架构设计定型；遵循先验收后立项原则，本阶段暂不擅自开发整套发布中心代码）  
> **覆盖范围**：Windows EXE、Android APK、iOS App、Web 前端、JARVIS 核心服务端（Java + Python + MySQL）。

---

## 1. 总体版本治理与兼容性原则

### 1.1 独立版本号体系

各交付端采用独立语义化版本号（SemVer `MAJOR.MINOR.PATCH`，可选预发布标签如 `-rc.1`），由统一**版本发布清单（Release Manifest）**维护依赖与兼容约束：

| 组件 | 版本线标识 | 说明 |
|---|---|---|
| **服务端（Server + AI）** | `server-vX.Y.Z` | 主导 API 契约版本（当前基准 `apiVersion = 1`）与数据库迁移基线 |
| **Web 控制台** | `web-vX.Y.Z` | 与服务端同步或独立静态发布，支持版本兼容探测与刷新提示 |
| **Windows 桌面端** | `win-vX.Y.Z` | Tauri 2 安装包（NSIS `.exe` / `.msi`），含桌面壳与悬浮小狗状态机 |
| **Android 客户端** | `android-vX.Y.Z` | 带 `versionCode`（单调递增整数）与 `versionName` 的签名 APK |
| **iOS 客户端** | `ios-vX.Y.Z` | 带 `CFBundleVersion`（Build 号）与 `CFBundleShortVersionString` 的 IPA |

### 1.2 服务端版本发布清单与兼容检查契约（未来 M6 落地）

服务端暴露版本元数据与客户端检查接口（无需登录即可读取公开版本清单，下载私有内测包时受 JWT 或签名 URL 保护）：

- `GET /api/system/version`：返回当前服务端 `serverVersion`、`apiVersion`、`minSupportedClients`（各端最低强制兼容版本）。
- `GET /api/releases/latest?platform={windows|android|ios|web}&channel={stable|beta}`：返回目标平台最新版本信息：
  - `version`、`buildCode`、`publishedAt`、`releaseNotes`
  - `minServerVersion` / `minRequiredClientVersion`（是否强制升级：`forceUpdate: boolean`）
  - `downloadUrl`、`sha256`、`signature`（Ed25519 / 平台签名校验值）、`fileSizeBytes`
- **兼容性策略**：
  - 若当前客户端版本 `< minSupportedClients[platform]`：弹出“必须更新以兼容新版服务端协议”拦截提示，引导升级。
  - 若存在可选新版本且用户选择稍后：允许继续使用，记录忽略版本号直至下一版本发布。

---

## 2. 各端发布与更新详细机制

### 2.1 Windows 桌面客户端（EXE）

- **安装包形态**：基于 Tauri 2 构建离线安装包（`JARVIS-Setup-x.y.z.exe` / `.msi`），内嵌 WebView2 引导检查；默认安装至用户目录或 `Program Files`，**用户本地配置、服务器地址、缓存与桌面宠物位置状态存放于 `%APPDATA%\com.jarvis.desktop\`，与程序安装目录严格分离**。
- **自动更新闭环**：
  1. **检查更新**：应用启动后（延迟 10 秒，避免抢占启动资源）及托盘菜单手动触发时请求服务端 `GET /api/releases/latest?platform=windows`（对接 Tauri Updater JSON 清单格式）。
  2. **用户确认更新**：弹出更新说明弹窗（版本号、更新摘要、包体大小、是否强制），**禁止在用户游戏/办公中途静默强行重启程序**，必须由用户点击“立即下载更新”或“稍后提醒”。
  3. **下载进度与校验**：分块下载并实时展示百分比进度条；下载完成后先核验 **SHA-256 完整性哈希**，再校验发布私钥的 **Ed25519 数字签名**，任一校验失败立即中止并清理临时包，绝不执行损坏或被篡改的安装包。
  4. **安全替换与失败恢复**：安装前备份当前可执行文件及配置快照指针；若安装器退出码非 0 或新版本首次启动健康检查超时，支持回退保留的上一版本可执行文件并提示用户原因。
  5. **用户数据保留**：卸载或覆盖安装均保留 `%APPDATA%\com.jarvis.desktop\` 下配置与本地偏好；服务端会话、记忆、设备数据全量保存在家庭服务器 MySQL 中不受客户端重装影响。

### 2.2 Android 客户端（APK）

- **构建与签名**：使用专用 Release Keystore 签名构建，严禁将 Keystore 文件或密码提交到 Git 仓库。
- **版本检查与更新闭环**：
  1. App 启动或设置页检查 `GET /api/releases/latest?platform=android`，比对 `versionCode`。
  2. 提示更新内容与包大小，经用户确认后通过 HTTPS 下载 APK 至应用私有下载目录，实时显示下载进度。
  3. 下载完成后强制校验 **SHA-256 摘要** 与 APK 签名指纹一致性，防止中间人篡改或签名不一致导致覆盖安装失败。
  4. 校验通过后调用 Android `FileProvider` + `ACTION_VIEW`（需用户系统级确认“允许安装未知应用”权限）引导用户完成系统安装。
  5. **后续商店分发**：未来 B 架构对外发布时，可复用同一套 `applicationId` 与签名体系上架 Google Play 或国内应用商店，并按商店渠道开关关闭自更新下载入口以避免违规。

### 2.3 iOS 客户端（App）

- **严格遵循 Apple 平台规则**：iOS 端**严禁**实现绕过 App Store 的 IPA 热下载安装或自更新机制。
- **发布与更新流程**：
  1. **家庭自用 / A 方式内测期**：通过 Xcode Archive + Apple Developer 账号上传 **TestFlight**（支持内测/家庭成员安装，自动由 TestFlight App 推送更新提醒与安装）。
  2. **未来对外发布 / B 架构期**：提交 **App Store** 审核发布，依托 Apple 官方增量更新与自动更新机制分发。
  3. **App 内引导**：仅允许调用 `GET /api/releases/latest?platform=ios` 检查当前版本号与服务端最低兼容版本；若需升级，展示更新日志并提供“前往 TestFlight / App Store 更新”按钮（通过官方 URL Scheme / Universal Link 跳转）。

### 2.4 Web 控制台

- **部署与静态资源策略**：
  - `vite build` 产物采用内容哈希命名（`assets/index-<hash>.js`、`assets/*.css`），配置长期强缓存；`index.html` 与 `/version.json` 必须配置 `Cache-Control: no-cache, must-revalidate`。
- **客户端版本兼容检查与刷新加载**：
  1. Web 打包时注入构建版本与构建时间戳；轮询或响应头（如自定义 `X-Jarvis-Web-Version` / `/api/system/version`）对比当前运行中前端版本与服务端最新版本。
  2. 当检测到服务端已发布新版 Web 产物时，在顶部显示非侵入式横幅“发现新版本，点击刷新以加载最新界面”（避免打断正在输入的长对话或 3D 操作），用户点击后执行 `window.location.reload()` 加载最新 `index.html` 与资源。
  3. 若服务端发生不兼容的 API 升级（`apiVersion` 变更），强制提示立即刷新。

### 2.5 核心服务端（Server + AI Service + DB）

- **版本化部署**：
  - 第一阶段（Win10 物理隔离运行）：每个发布版本存放在带版本号的原子目录（如 `D:\jarvis-server-runtime\releases\server-vX.Y.Z\`），通过切换 `current` 软链接/配置指向启动。
  - 未来阶段（Mini PC Docker）：使用带版本 Tag 的镜像（禁止生产环境使用 `:latest` 盲目覆盖）。
- **数据库迁移纪律**：
  - 生产环境关闭 Hibernate 自动改表（将 `spring.jpa.hibernate.ddl-auto` 由开发态 `update` 改为生产态 `validate`），全面启用 **Flyway**（或受控增量 SQL 迁移脚本 + 回滚脚本对）。
  - 任何数据库升级前**必须先执行 `mysqldump` 自动备份并校验备份文件非空**，方可应用新版本迁移脚本。
- **升级、健康检查与回滚流程**：
  1. 预检（磁盘空间、备份成功、新包 SHA-256 校验）。
  2. 执行升级前数据库备份 -> 停止旧服务 -> 执行增量 SQL 迁移 -> 启动新版本 `ai-service` 与 `server` -> 等待 `/health` 与 `/api/health` 返回 `200 OK`（超时 60s 判定失败）。
  3. 若健康检查失败：自动停止失败新版本 -> 将 `current` 指向旧版本 -> 如已执行不兼容 DB 变更则依据配套回滚脚本/升级前备份恢复 -> 重启旧版本并验证健康检查恢复。
