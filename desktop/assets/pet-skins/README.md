# Project JARVIS｜桌面小狗真实形象替换规范（`T-051` / `T-016`）

- **当前阶段状态**：`BASE_FRAMEWORK_DONE`（已完成透明置顶右下角悬浮窗、拖拽记忆、姿态切换与 8 态 JARVIS 联动）。
- **设计红线**：
  1. 必须保留真实宠物狗毛色、脸型、耳朵与体型，支持自然狗狗动作（趴、坐、站、待机、轻摇尾巴）。
  2. **严禁拟人化、严禁穿衣服、严禁管家装扮**（`realisticNonAnthropomorphic: true`、`clothesAllowed: false`）。
- **后续照片接入方式（等待 Human Supervisor 提供照片后执行 `T-016`）**：
  1. 将透明背景 PNG 或序列帧放入 `desktop/assets/pet-skins/real-dog/`（如 `lying.png`、`sitting.png`、`standing.png`）。
  2. 更新 `default-skin.json` 中的 `assets` 路径并将 `frameworkStatus` 改为 `REAL_PET_VERIFIED` 即可热替换。
