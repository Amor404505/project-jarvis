# Project JARVIS｜3D 视觉升级独立调研目录

> **边界声明**：本目录为完全独立的只读调研与 Demo 评估沙盒，**绝不合并至主项目 `web/src/home3d/` 或 `web/src/pages/Home3DPage.tsx`**。`T-050` 保持 `DEFERRED`，等待 Human Supervisor 确认最终视觉方向与真实户型图后再排期实施。

## 目录结构
- `repos/`（已写入 `.gitignore`，不入 JARVIS 主仓库）：本地浅克隆的 `laanlabs/openPlan3D` 与 `yuyou-dev/OpenHome3D` 评估工程。
- `screenshots/`：预留本地视觉对比截图输出目录。
- 完整评估报告见 [docs/reports/3D-ENGINE-VISUAL-UPGRADE-EVALUATION.md](../../docs/reports/3D-ENGINE-VISUAL-UPGRADE-EVALUATION.md)。

## 本地复现启动（不触碰主项目端口 `5173`）
- `OpenHome3D`：`cd repos/OpenHome3D && npm run dev -- --host 127.0.0.1 --port 5191`（已验证本地 HTTP 200 就绪）
- `openPlan3D`：`cd repos/openPlan3D && npx svelte-kit sync && npm run dev -- --host 127.0.0.1 --port 5192`（已验证本地 HTTP 200 就绪）
