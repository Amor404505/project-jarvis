# Project JARVIS

个人与家庭 AI 智能平台（多端客户端 + 家庭 AI 中枢）。

## 阶段一 MVP 目录结构

- `server/`：Java 21 + Spring Boot 3.4 主后端（JWT 认证、MySQL 持久化、待办/记忆管理、敏感操作审批与审计日志）
- `ai-service/`：Python FastAPI AI 能力层（统一 `ModelProvider` 模型路由：DeepSeek / OpenAI / Ollama / Mock、工具调用、SSE 流式输出）
- `web/`：React + TypeScript + Vite Web 控制台
- `deploy/`：本地开发一键启停脚本（`start-dev.ps1` / `stop-dev.ps1`）
- `docs/`：需求基线文档（[requirements.md](docs/requirements.md)）

## 快速启动

1. 按需在根目录 `.env` 中填入 `DEEPSEEK_API_KEY`（留空时自动启用内置 `mock` 演示路由，可先验证全链路）。
2. 确保本地 MySQL 服务 `MySQL84` 已运行（包含 `jarvis` 数据库）。
3. 在项目根目录执行：
   ```powershell
   .\deploy\start-dev.ps1
   ```
4. 浏览器打开 `http://127.0.0.1:5173`，注册首个账号（自动设为 `ADMIN`）即可开始体验。
5. 停止服务：
   ```powershell
   .\deploy\stop-dev.ps1
   ```
