# JARVIS 阶段一技术解析｜认证、权限拦截与安全基线（A1–A3, A11）

> 本文档对应 Project JARVIS 阶段一验收项 **A1（注册）、A2（登录）、A3（退出与拦截）、A11（安全检查）**，结合真实源码与 `T-006` 实测结果编写，面向具备约 5 年 Java 业务开发经验的学习者。

---

## 模块总览

| 编号 | 对应功能 | 关键技术 | 独立 Verifier 结论与发现 |
| --- | --- | --- | --- |
| **A1** | 用户注册与重名校验 | Spring MVC + JPA + BCrypt + JWT | **FAIL**：新号可注册，但 Spring Boot 默认隐藏 `message`，409 时前端只显示 `请求失败 (409)` |
| **A2** | 用户登录与刷新保活 | JWT HMAC-SHA + `localStorage` + `/api/auth/me` | **FAIL**：错密 401 只显示 `请求失败 (401)`；缺“刷新后登录态保持”独立截图证据 |
| **A3** | 退出登录与未授权拦截 | Spring Security 6 Lambda DSL + `OncePerRequestFilter` | **待确认**：后端 403 拦截已实证通过；前端退出回登录页缺少独立截图证据 |
| **A11** | 数据与凭据安全 | BCrypt 60 位加盐哈希 + `.gitignore` + 日志脱敏 | **PASS**：MySQL `users` 表全部 `$2a$10$`；`.env` 未进 Git；日志 0 密钥泄露 |

---

## A1：注册（新账号注册与重复用户名拒绝）

1. **功能说明**：为家庭成员提供账号创建入口。系统规定**首个注册的账号自动成为家庭管理员（`ADMIN`）**，后续注册账号默认为普通成员（`MEMBER`）。
2. **业务流程**：用户在 Web 登录卡片切换至“注册账号”，输入用户名、昵称、密码（至少 6 位）点击提交；若用户名不存在则入库并直接签发 JWT 登录进主界面；若已存在则返回 `409 Conflict`。
3. **技术架构**：`web/`（React 注册表单）→ Vite 代理 `/api` → `server/`（`AuthController` → `AuthService` → `AppUserRepository`）→ `MySQL`（`users` 表）+ `audit_logs` 审计表。
4. **关键技术**：
   - **DTO Record + Bean Validation**：`RegisterRequest` 使用 Java 21 `record` 与 `@NotBlank`/`@Size`（[ApiDtos.java](file:///D:/project-jarvis/server/src/main/java/com/jarvis/core/dto/ApiDtos.java#L13-L17)）。
   - **Spring Security `BCryptPasswordEncoder`**：不可逆单向加盐哈希，相比 MD5/SHA256 能抵抗彩虹表与暴力破解。
   - **为什么这样设计**：注册后直接签发 JWT（`AuthResponse(token, user)`），减少一次“注册后再点登录”的交互步骤。可选方案是邮箱/手机验证码激活，但家庭内网首期用本地账号更轻量。
5. **代码定位**：
   - 前端表单与提交流程：[App.tsx](file:///D:/project-jarvis/web/src/App.tsx#L100-L117)
   - 接口封装与错误解析：[api.ts](file:///D:/project-jarvis/web/src/api.ts#L28-L59)
   - 控制器：[AuthController.java](file:///D:/project-jarvis/server/src/main/java/com/jarvis/core/controller/AuthController.java#L23-L26)
   - 注册业务逻辑与首用户赋权：[AuthService.java](file:///D:/project-jarvis/server/src/main/java/com/jarvis/core/service/AuthService.java#L37-L58)
   - 用户实体：[AppUser.java](file:///D:/project-jarvis/server/src/main/java/com/jarvis/core/entity/AppUser.java#L6-L39)
6. **执行链路**：`App.tsx handleAuth()` → `POST /api/auth/register` → `JwtAuthFilter`（放行）→ `AuthController.register()` → `AuthService.register()`（`existsByUsername` 检查 → `passwordEncoder.encode` → `userRepository.count() == 0 ? "ADMIN" : "MEMBER"` → `save` → `auditService.record` → `jwtService.generateToken`）→ 返回 JWT 与 `UserInfo`。
7. **测试原理**：
   - 正常分支验证了数据库唯一约束（`unique = true`）、BCrypt 加密与角色分配；
   - 重复注册分支验证了 `existsByUsername` 返回 `409`。**重要发现**：虽然 `AuthService` 第 41 行抛出了 `"用户名已存在"`，但 Spring Boot 3.4 默认 `server.error.include-message=never`，实际 HTTP 409 JSON 只有 `{"status":409,"error":"Conflict","path":"/api/auth/register"}`，因此前端 [api.ts](file:///D:/project-jarvis/web/src/api.ts#L42-L48) 读不到 `data.message`，只能显示 `请求失败 (409)`。
8. **我的学习重点**：
   - 理解 Spring Boot 3.x 默认错误信息脱敏策略（`server.error.include-message`）与全局 `@RestControllerAdvice` 的作用；
   - 思考并发问题：如果两人同时抢注“第 1 个账号”，`userRepository.count() == 0` 存在竞态条件，生产级通常需要数据库锁或初始化引导接口。
9. **独立实践任务（推荐练手）**：
   - **任务**：在 `server/` 新增一个 `@RestControllerAdvice` 全局异常处理器（如 `GlobalExceptionHandler`），捕获 `ResponseStatusException` 和 `MethodArgumentNotValidException`，统一返回 `{"code": status, "message": "中文原因"}`。
   - **验收标准**：重复注册时前端页面显示“用户名已存在”而不是“请求失败 (409)”；空参数返回 400 中文校验提示；`mvn test` 全部通过。
10. **常见问题**：前端报 `请求失败 (409)` 但后端没改错？先用 `curl` 或浏览器 DevTools 看原始响应体是否有 `message` 字段；若表结构变化，检查 `application.yml` 中 `ddl-auto: update` 与 MySQL 表定义。

---

## A2：登录（正确/错误密码校验与刷新保持登录态）

1. **功能说明**：校验用户名密码，签发无状态 JWT 令牌，并在浏览器刷新后自动恢复登录状态。
2. **业务流程**：输入用户名和密码点击“进入 JARVIS”；错密返回 `401` 拒绝；正确登录后令牌存入浏览器 `localStorage`，页面刷新时自动调用 `/api/auth/me` 拉取当前用户信息并刷新工作区。
3. **技术架构**：React `useEffect` 启动自检 + `localStorage` ↔ Spring Security `JwtAuthFilter` + `JwtService` (`jjwt 0.12.6`) ↔ `AuthService.login()`。
4. **关键技术**：
   - **无状态 JWT（Stateless）**：后端不存 Session（`SessionCreationPolicy.STATELESS`），每次请求靠 HTTP Header `Authorization: Bearer <token>` 携带签名凭证。
   - **为什么这样设计**：JARVIS 未来要同时接入 Web、Windows 桌面小狗、Android/iOS 客户端（见需求文档第 2 节），JWT 比传统 Cookie+Session 更易于多端共享鉴权体系。缺点是令牌签发后在到期前（默认 7 天）服务端无法主动单点吊销，后续需要高安全退出时可引入 Redis 黑名单。
5. **代码定位**：
   - 刷新恢复逻辑：[App.tsx](file:///D:/project-jarvis/web/src/App.tsx#L60-L71)
   - Token 存储：[api.ts](file:///D:/project-jarvis/web/src/api.ts#L14-L26)
   - JWT 签发与验签：[JwtService.java](file:///D:/project-jarvis/server/src/main/java/com/jarvis/core/security/JwtService.java#L19-L51)
   - 登录校验与审计：[AuthService.java](file:///D:/project-jarvis/server/src/main/java/com/jarvis/core/service/AuthService.java#L60-L75)
6. **执行链路**：
   - **登录**：`POST /api/auth/login` → `AuthService.login()`（`findByUsername` → `passwordEncoder.matches` → 记录 `USER_LOGIN` 审计 → 签发 JWT）。
   - **刷新保持**：浏览器重新加载 → `App.tsx` 读取 `localStorage['jarvis_jwt_token']` → 带 Bearer Header 请求 `GET /api/auth/me` → `JwtAuthFilter` 验签并将 `UserPrincipal` 注入 `@AuthenticationPrincipal` → `AuthController.me()` 返回用户信息 → 并行加载会话/待办/记忆/审计。
7. **测试原理**：
   - 浏览器刷新测试直接验证了：`localStorage` 持久化 + `JwtService` 跨请求验签 + `/api/auth/me` 数据重建三条链路全部打通；
   - 错密测试同样暴露了 Spring Boot 默认 401 响应体未带 `"用户名或密码错误"` 的问题（前端显示 `请求失败 (401)`）。
8. **我的学习重点**：
   - 熟悉 `jjwt 0.12.6` API（`Keys.hmacShaKeyFor`、`Jwts.builder().signWith(key)`、`Jwts.parser().verifyWith(key)`）；
   - 注意 [application.yml](file:///D:/project-jarvis/server/src/main/resources/application.yml#L25) 第 25 行与 [JwtService.java](file:///D:/project-jarvis/server/src/main/java/com/jarvis/core/security/JwtService.java#L21-L23) 存在默认开发兜底密钥——**上线生产前必须强制要求环境变量提供强随机 `JWT_SECRET`**。
9. **独立实践任务**：
   - **任务**：配合 A1 的全局异常处理器，把错误密码返回体补全中文 `message`，并尝试在 [JwtService.java](file:///D:/project-jarvis/server/src/main/java/com/jarvis/core/security/JwtService.java) 添加一个单元测试，验证过期 Token 会被 `parseToken` 拒绝。
   - **验收标准**：错密提示准确显示“用户名或密码错误”；过期 Token 单测抛出 `ExpiredJwtException`。
10. **常见问题**：重启后端后所有用户突然掉线？检查 `.env` 是否配置了固定 `JWT_SECRET`；若未配置且用了随机生成密钥就会全员失效。

---

## A3：退出登录与未登录访问拦截

1. **功能说明**：用户点击退出后立即销毁客户端凭证并返回登录页；任何未携带合法 Token 的请求访问受保护业务接口时必须被拦截。
2. **业务流程**：点击左下角退出按钮，前端清空状态并移除 `localStorage` 中的 JWT，退回登录页；直接调用后端业务 API（无 Token 或伪造 Token）均收到 `403 Forbidden`。
3. **技术架构**：React 状态清理（`handleLogout`）+ Spring Security 6 `SecurityFilterChain` + `AuthorizationFilter`。
4. **关键技术**：
   - **Spring Security 6 FilterChain**：默认 `FilterChainProxy` 中使用 `AuthorizationFilter` 替代了老版本的 `FilterSecurityInterceptor`。
   - **白名单之外默认拒绝**：[SecurityConfig.java](file:///D:/project-jarvis/server/src/main/java/com/jarvis/core/config/SecurityConfig.java#L39-L46) 仅放行 `/api/health`、`/api/auth/login`、`/api/auth/register` 以及容器内部 `DispatcherType.ERROR`，其余 `.anyRequest().authenticated()`。
   - **为什么未登录返回 `403` 而不是 `401`？**：当前配置没有显式注册 `.exceptionHandling().authenticationEntryPoint(...)`，Spring Security 6 默认对匿名请求在进入 `AuthorizationFilter` 后按 `AccessDenied` 处理或经 `Http403ForbiddenEntryPoint` 返回 `403`。这是符合协议“被拦截”的，若想严格区分“未登录 401 vs 无权限 403”可后续自定义 `AuthenticationEntryPoint`。
5. **代码定位**：
   - 前端退出：[App.tsx](file:///D:/project-jarvis/web/src/App.tsx#L119-L125)
   - 安全过滤链：[SecurityConfig.java](file:///D:/project-jarvis/server/src/main/java/com/jarvis/core/config/SecurityConfig.java#L32-L49)
   - JWT 过滤与异常清除：[JwtAuthFilter.java](file:///D:/project-jarvis/server/src/main/java/com/jarvis/core/security/JwtAuthFilter.java#L31-L58)
6. **执行链路**：未登录请求 `GET /api/conversations` → `JwtAuthFilter` 未见 `Bearer ` 头（或验签失败执行 `clearContext()`）→ `AnonymousAuthenticationFilter` 设为匿名 → `AuthorizationFilter` 检查 `.authenticated()` 不通过 → 拒绝访问并返回 `403`。
7. **测试原理**：`T-006` 同时通过浏览器（退出+刷新停留在登录页）与脚本直连（无 Token 请求 `/api/conversations`、`/api/chat`、`/api/chat/stream`、`/api/todos` 全部 `403`）双重验证，证明拦截不仅在前端 UI 生效，在后端接口层也是硬隔离。
8. **我的学习重点**：区分前端“路由/视图隐藏”与后端“过滤器硬鉴权”；理解 `JwtAuthFilter` 必须放在 `UsernamePasswordAuthenticationFilter.class` 之前。
9. **独立实践任务**：
   - **任务**：查看 [WorkspaceController.java](file:///D:/project-jarvis/server/src/main/java/com/jarvis/core/controller/WorkspaceController.java) 与 [ChatController.java](file:///D:/project-jarvis/server/src/main/java/com/jarvis/core/controller/ChatController.java)，检查“普通用户 `MEMBER` 是否能读取管理员 `ADMIN` 的会话或审计日志”——确认当前数据隔离是通过 `user.userId()` 查询条件实现的（IDOR 防护）。
10. **常见问题**：新增公开接口老是 403？检查是否漏加到 `SecurityConfig` 的 `requestMatchers(...).permitAll()` 中。

---

## A11：安全基线检查（`.env`、密码存储、日志脱敏）

1. **功能说明**：确保敏感凭据不泄露到 Git 仓库、数据库不存明文密码、服务端日志不打印密钥与用户密码。
2. **关键技术与代码定位**：
   - `.gitignore`（第 2 行忽略 `.env`，第 24 行忽略 `logs/`）
   - `server` 密码加密：[SecurityConfig.java](file:///D:/project-jarvis/server/src/main/java/com/jarvis/core/config/SecurityConfig.java#L52-L55) 注册 `BCryptPasswordEncoder`
   - `ai-service` 内网鉴权：[main.py](file:///D:/project-jarvis/ai-service/app/main.py#L16-L20) 校验 `X-Internal-Token`
   - `ai-service` SSRF 防护：[registry.py](file:///D:/project-jarvis/ai-service/app/tools/registry.py#L247-L263) 禁止 `fetch_webpage` 访问 `127.0.0.1`/私有网段
3. **测试原理**：`T-006` 实测查验了三层：Git 索引无 `.env`；MySQL `users` 表 4 条记录全部为 60 位 `$2a$10$` 哈希；`logs/*.log` 扫描 API Key 与测试密码均为 0 命中。
4. **我的学习重点**：理解内网微服务间 `X-Internal-Token` 鉴权和 SSRF（服务端请求伪造）防御的必要性——当 AI 可以调用“读网页工具”时，如果不拦内网 IP，攻击者就能诱骗 AI 去读内网管理接口！
5. **独立实践任务**：阅读 [registry.py](file:///D:/project-jarvis/ai-service/app/tools/registry.py#L247-L263) 的 `_is_public_http_url`，思考如果目标域名先返回 302 重定向到 `http://127.0.0.1`，当前 `httpx` 的 `follow_redirects=True` 能否防住？（提示：高阶 SSRF 防护需在每次重定向时再校 IP！）
