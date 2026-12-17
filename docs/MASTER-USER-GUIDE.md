# Project JARVIS｜全终端用户使用指南（MASTER-USER-GUIDE）

## 1. Web 控制台（`http://127.0.0.1:5173`）
- **注册与角色**：首个注册账号自动成为家庭管理员（`ADMIN`），后续成员默认为 `MEMBER`；管理员可在多家庭接口中生成 `MEMBER`/`CHILD` 邀请码邀请家人加入。
- **对话与工作流（`#/chat`）**：支持流式对话、联网搜索、数学/待办/记忆/家居工具调用、复杂任务多 Agent DAG 调度与高危动作人工审批单。
- **Web 语音交互（`#/chat` 语音控制栏）**：
  - 支持在 **JARVIS 服务端全双工 WS 引擎** 与 **浏览器原生 Web Speech 引擎** 间一键切换。
  - 支持麦克风开始/停止录音、实时识别展示、AI 语音播报、暂停/继续/停止、连续对话与随时插话打断、输入/输出设备选择及本地隐私策略提示。
  - 若需启用本地离线 Faster-Whisper 模型，运行 `.\deploy\download-voice-models.ps1` 按需下载缓存（不进入 Git 仓库）。
- **智能家居（`#/smart-home`）**：覆盖 11 房间、26 虚拟 IoT 设备、8 预设场景（含电竞房模式）、Home Assistant REST/WS 接入配置（含 `verifySsl`）、能耗分析及摄像头预留面板；门锁（`front_door_lock`）与主电箱总闸（`main_breaker`）强制进入 `ADMIN` 审批流，离线设备拒绝误控。
- **玄关家庭中控屏（`#/control-panel`）**：专为墙面横屏平板打造的大触控高对比度界面，提供全屋状态栏、房间导航、一键场景、大卡片设备开关、模拟能源看板、摄像头预留、AI 语音快捷入口、家庭通知与“触控保护”防误触锁。
- **家庭与教育（`#/family`）**：包含家庭日程与自动提醒、儿童教育学习档案/分级出题/启发式批改/错题本（`CHILD` 角色自动屏蔽家居控电、模型改配与不受限联网），以及独立摄像头宠物视觉模块（默认关闭，需管理员显式授权）。
- **模型管理（`#/models`）与知识库（`#/knowledge`）**：支持 DeepSeek/OpenAI/Claude/Gemini/Grok/Ollama 统一路由与日/月 Token 预算熔断；支持 TXT/MD/PDF/DOCX/XLSX/PPTX 上传、分类标签、在线预览与混合检索+Rerank。
- **3D 数字孪生（`#/home-3d`）**：保留既有可用 3D 预览，视觉升级专项（`T-050`）已暂缓，待 Human Supervisor 审阅 3D 调研报告并拍板后推进。

## 2. Windows 桌面客户端与小狗桌面宠物（`desktop/`）
- **安装包路径**：`desktop/release/Project JARVIS-0.3.0-win-x64.exe`（本地已构建验证，81.4 MB）。
- **桌面特性**：独立窗口无缝承载 Web 控制台、系统托盘最小化、全局呼出快捷键、开机自启配置、桌面通知、迷你悬浮窗、服务端断线检测与自动重连、版本更新检查（对接 `/api/system/update-manifest`）。
- **小狗桌面宠物（`BASE_FRAMEWORK_DONE`）**：透明置顶右下角悬浮窗，支持拖拽记位、显隐开关、趴/坐/站自然动作与 8 态 JARVIS 状态联动；严格保持真实自然轮廓（非拟人、无衣物/管家装扮）。待提供真实小狗照片后，直接替换 `desktop/assets/pet-skins/` 皮肤包即可完成 `T-016`。

## 3. 移动端客户端（`mobile/` — Android / iOS / 平板）
- 共享统一家庭服务器 REST API，登录页配置家庭服务器局域网地址即可接入，支持自动 Refresh Token 续签与手机（`<768px`）/平板（`≥768px`）自适应布局。
- iOS 切入后台时自动暂停持续语音拾音，回到前台一键恢复。原生 APK/IPA 编译待在配备 Android SDK / macOS Xcode 的环境打包签名。
