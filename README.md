# Project JARVIS

个人与家庭 AI 智能平台（多端客户端 + 家庭 AI 中枢）。

## 阶段一 MVP 目录结构

- `server/`：Java 21 + Spring Boot 3.4 主后端（JWT 认证、MySQL 持久化、待办/记忆管理、敏感操作审批与审计日志）
- `ai-service/`：Python FastAPI AI 能力层（统一 `ModelProvider` 模型路由：DeepSeek / OpenAI / Ollama / Mock、工具调用、SSE 流式输出）
- `web/`：React + TypeScript + Vite Web 控制台
- `deploy/`：本地开发一键启停脚本（`start-dev.ps1` / `stop-dev.ps1`）
- `docs/`：需求基线文档（[requirements.md](docs/requirements.md)）

## 前置环境要求

- **JDK 21** + **Maven 3.9+**（已配置 `JAVA_HOME`、`MAVEN_HOME` 或加入 `PATH`）
- **Python 3.11+**
- **Node.js 20+**（含 `npm`）
- **MySQL 8.4**（Windows 默认服务名 `MySQL84`）

## 首次初始化步骤

1. **配置环境变量**：在项目根目录复制模板并按需修改 `.env`（切勿提交 `.env` 到 Git）：
   ```powershell
   Copy-Item .env.example .env
   ```
   - 必填或按需修改：`MYSQL_PASSWORD`、`JWT_SECRET`、`AI_INTERNAL_TOKEN`
   - `DEEPSEEK_API_KEY` 留空时，AI 服务自动回退内置 `mock` 演示路由，可先验证全链路。
2. **创建 MySQL 空数据库**：确保 `MySQL84` 已启动，并创建空库 `jarvis`（表结构由 Spring Data JPA 自动建表）：
   ```sql
   CREATE DATABASE IF NOT EXISTS jarvis CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
   ```
3. **初始化 Python AI 服务虚拟环境**：
   ```powershell
   python -m venv ai-service\.venv
   .\ai-service\.venv\Scripts\python.exe -m pip install -r ai-service\requirements.txt
   ```
4. **安装前端依赖**：
   ```powershell
   cd web
   npm install
   cd ..
   ```
5. **（可选）运行后端自动化测试**：
   ```powershell
   cd server
   mvn test
   cd ..
   ```

## 快速启动与验证

1. 在项目根目录执行一键启动脚本：
   ```powershell
   .\deploy\start-dev.ps1
   ```
2. 验证三端服务就绪：
   - AI 服务：`http://127.0.0.1:8001/health`
   - 主后端健康检查：`http://127.0.0.1:8080/api/health`
   - Web 控制台：`http://127.0.0.1:5173`
3. 浏览器打开 `http://127.0.0.1:5173`，注册首个账号（自动设为 `ADMIN`）即可开始体验。
4. 停止三端开发进程：
   ```powershell
   .\deploy\stop-dev.ps1
   ```
