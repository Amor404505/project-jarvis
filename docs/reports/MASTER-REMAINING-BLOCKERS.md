# Project JARVIS｜待补充外部条件与遗留阻塞清单（MASTER-REMAINING-BLOCKERS）

> 本表严格按照“没有真实硬件、照片、SDK 或第三方凭证就绝不标记最终完成”的原则编制，供 Human Supervisor 后续按需补充并开启联调验证。

| 编号 | 阻塞 / 待补充事项 | 关联任务 | 当前完成等级与兜底能力 | 所需 Human Supervisor 提供或后续动作 |
|---|---|---|---|---|
| `BLK-01` | **用户真实宠物狗照片** | `T-016`（依托 `T-051`） | `BASE_FRAMEWORK_DONE`（已完成透明置顶右下角窗体、8 态动作与皮肤替换接口） | 提供自然站/坐/趴正面及侧面照片后替换 `desktop/assets/pet-skins/` |
| `BLK-02` | **3D 视觉升级拍板与真实户型图** | `T-050`, `T-042` | `DEFERRED`（已完成 9+4 仓库评估报告 `3D-ENGINE-VISUAL-UPGRADE-EVALUATION.md`，现有 `home3d/` 零改动） | 审阅报告、确认写实 PBR/PathTracer 方向、提供目标参考视频与新房户型图；另因 `browser` 子 Agent 遭遇 `429` 配额，待配额恢复后按需补跑 `5191`/`5192` 实时截屏 |
| `BLK-03` | **真实 Home Assistant 实例与物理 IoT 设备** | `T-053` | `MOCK_VERIFIED`（已完成 26 虚拟设备、REST/WS 适配器、加密 Token 存储与 Mock 测试） | 提供内网 HA 地址、Long-Lived Access Token 并接入物理设备后做 `HARDWARE_VERIFIED` 联调 |
| `BLK-04` | **真实安防摄像头 RTSP / Frigate 视频流** | `T-043` | `RESERVED` / `MOCK_VERIFIED`（已完成默认关闭隐私门、遮蔽开关与 AI 视觉接口骨架） | 接入真实 RTSP/Frigate 地址并在 `#/family` 显式授权后测试实流 |
| `BLK-05` | **Android SDK/Gradle 与 macOS Xcode + Apple 开发者账号** | `T-037`, `T-054` | `CODE_COMPLETE`（移动端 Vite 构建、单测、Android Manifest/Gradle 与 iOS Info.plist/Swift 骨架已通过） | 在具备 Android Studio / Xcode 环境编译签名 APK / IPA 并完成真机推送验证 |
| `BLK-06` | **Docker Desktop / Mini PC Linux 环境** | `T-048` | `CODE_COMPLETE`（Win 服务器脚本与真实 `MySQL84` 恢复已实测；`deploy/docker/` 编排已完成） | 未来采购 Mini PC 或安装 Docker 后实跑 `docker compose up -d --build` 与容器内恢复演练 |
| `BLK-07` | **第三方多模型 API Key 与离线 Faster-Whisper 模型缓存** | `T-034`, `T-013-P3` | 代码适配器与下载脚本 `download-voice-models.ps1` 已就绪 | 按需在 `.env` 或 `#/models` 填入 Claude/Gemini/Grok/OpenAI Key；按需运行模型缓存脚本下载 `model.bin` |
| `BLK-08` | **主分支远端推送与正式发布决定** | Git 发布门禁 | 本地 `master` 分阶段 Commit 全部完成且工作区无密钥 | Human Supervisor 审阅最终提交记录后自行决定何时执行 `git push` |
