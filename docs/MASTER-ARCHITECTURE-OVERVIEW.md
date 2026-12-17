# Project JARVIS｜系统总体架构总览（MASTER-ARCHITECTURE-OVERVIEW）

## 1. 分层与多端统一架构
Project JARVIS 坚持 **“单一家庭中枢后端 + 多端薄客户端 + 可替换模型/语音/设备适配器”** 架构。Web、Windows Electron 桌面端、Android/iOS 移动端与玄关墙面中控屏均不复制 AI 核心，全部通过 REST / SSE / WebSocket 访问家庭服务器。

```mermaid
flowchart LR
    subgraph Clients["多端统一客户端（零重复 AI 核心）"]
        Web["Web 控制台 & #/control-panel"]
        Win["Windows Electron + 小狗框架"]
        Mob["Mobile (Android/iOS/Tablet)"]
    end

    subgraph Core["Spring Boot 主后端 (8080)"]
        Auth["Auth / Refresh / Multi-Family Isolation"]
        Plug["PluginRegistry & Audit & PendingAction"]
        SH["SmartHome Hub (Virtual / HA / IR)"]
        Fam["Family Schedule / Children Edu / Vision Gate"]
        Model["ModelRouter / Budget Guard / KB"]
    end

    subgraph AI["FastAPI AI Service (8001)"]
        Orch["Orchestrator + DAG Multi-Agent"]
        Prov["ModelProvider (DeepSeek/OpenAI/Claude/Gemini/Grok/Ollama)"]
        RAG["Parser (PDF/DOCX/XLSX/PPTX) + Qdrant+BM25 + Rerank"]
        Voice["Voice WS (ASR / TTS 可替换引擎)"]
    end

    subgraph Data["本地持久化与外部硬件"]
        DB[("MySQL 8.4")]
        Vec[("Qdrant Storage")]
        HA["Home Assistant / 真实 IoT (待接入)"]
    end

    Clients --> Core
    Core --> AI
    Core --> DB
    AI --> Vec
    SH -.-> HA
```

## 2. 核心目录与模块边界
| 目录 | 技术栈 | 核心职责 |
|---|---|---|
| `server/` | Java 21 + Spring Boot 3.4 + JPA + MySQL 8.4 | 认证与多端 Refresh 会话、多家庭 `family_id` 隔离、插件注册中心、敏感动作审批状态机（`REQUIRES_NEW` 防并发重入）、模型预算熔断、智能家居中枢、日程/教育/隐私视觉控制、版本清单接口 |
| `ai-service/` | Python 3.12 + FastAPI + Uvicorn | 统一 `ModelProvider` 抽象、DAG 多角色调度（含 `SMART_HOME`/`EDUCATION`/`FAMILY` 与 `CHILD` 工具隔离）、文档解析与混合检索+Rerank、全双工语音 WS 网关、宠物视觉隐私门 |
| `web/` | React 18 + TypeScript + Vite | 全功能 Web 控制台、Web 可替换语音交互、`#/family` 家庭与教育面板、`#/control-panel` 玄关中控屏、冻结态 `home3d/` |
| `desktop/` | Electron + TypeScript | Windows 独立安装包客户端、托盘/快捷键/通知/自启/重连/更新检查、右下角自然轮廓小狗 8 态悬浮框架 |
| `mobile/` | React + TypeScript + Capacitor | 手机/平板自适应统一客户端、iOS 后台约束适配、Android Gradle 与 iOS Info.plist 工程骨架 |
| `deploy/` | PowerShell + Docker | 开发一键启停、`prod-win10/` 生产运维/自启/看门狗/真恢复备份恢复、`docker/` Mini PC 迁移编排 |
| `docs/db/` | MySQL 8.4 DDL | 增量迁移脚本 `V20261217_02` ～ `V20261217_05` 及配套无损回滚脚本 `R*` |
| `research/3d-visual-evaluation/` | 独立沙盒 | 3D 开源项目独立调研与评测（与 `web/src/home3d/` 物理隔离） |
