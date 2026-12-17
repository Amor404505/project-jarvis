# Project JARVIS Mobile Client (`T-037` Android / `T-054` iOS / Tablet)

- 架构原则：与 Web / Windows 桌面端共享同一套后端 REST/SSE/WS 接口（不复制本地 AI 核心），通过家庭局域网或安全 VPN 连接家庭服务器。
- iOS 后台与权限约束：切入后台自动暂停连续语音拾音（符合 iOS 系统生命周期限制），麦克风/本地网络/通知均在 `Info.plist` 显式声明。
- 当前验证状态（诚实口径）：
  - TypeScript 构建、手机/平板自适应逻辑、Refresh Token 自动续签与 iOS 生命周期策略单测：**本地已实测通过**。
  - 原生 Android APK 编译与 iOS IPA 签名真机运行：因当前宿主机未安装 Android SDK/Gradle 与 macOS Xcode，工程骨架按 **`CODE_COMPLETE`** 交付。
