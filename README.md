# Project JARVIS

个人与家庭 AI 智能平台（多端客户端 + 家庭 AI 中枢）。

## 阶段与当前能力总览

- `server/`：Java 21 + Spring Boot 3.4 主后端（JWT 认证、MySQL 持久化、多模型管理/路由、知识库、Agent DAG、待办/记忆、敏感操作审批、审计日志、M07 智能家居统一控制与虚拟 IoT / Home Assistant 适配器）
- `ai-service/`：Python FastAPI AI 能力层（统一 `ModelProvider` 模型路由、DAG 多 Agent 调度、Qdrant+BM25 混合 RAG、15 个受治理工具含智能家居控制、语音 WS 引擎）
- `web/`：React 19 + TypeScript + Vite + Three.js Web 控制台（对话与工作流、智能家居控制中枢、JARVIS Home 3D 家庭数字孪生、多模型管理、知识库）
- `deploy/`：本地开发一键启停脚本（`start-dev.ps1` / `stop-dev.ps1` / `jarvis-console.ps1`）
- `docs/`：需求基线（[requirements.md](docs/requirements.md)）、历史需求继承矩阵（[historical-requirements-inheritance.md](docs/historical-requirements-inheritance.md)）、系统架构（[SYSTEM_ARCHITECTURE.md](docs/architecture/SYSTEM_ARCHITECTURE.md)）、3D 架构规范（[3D_HOME_ARCHITECTURE.md](docs/3d-home/3D_HOME_ARCHITECTURE.md)）、总任务台账（[P-ALL-MASTER-PLAN.md](docs/task-management/P-ALL-MASTER-PLAN.md)）与验收报告（[P0-P3-VERIFICATION-REPORT.md](docs/testing/P0-P3-VERIFICATION-REPORT.md)）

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
