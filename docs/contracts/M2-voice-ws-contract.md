# Project JARVIS｜M2 语音交互公共契约与隔离规范（T-010 冻结版）

> 本文档为 M2（`v0.2-voice`）的跨模块公共契约，供 `T-011`（`ai-service`）、`T-012`（`server`）、`T-013`（真实语音引擎接入）与 `T-014`（`web` 前端语音交互）并行或接力实施时共同遵守。

---

## 1. 阶段决策与架构约束（路线 B）

1. **语音技术选型边界**：
   - **VAD**：`Silero VAD`（前端 `@ricky0123/vad-web` + 服务端 `silero-vad` 二级防误触校验，不采用传统 `WebRTC VAD`）。
   - **ASR 起步候选**：`faster-whisper`（CPU `int8` 小模型 `small`/`base` 起步）。
   - **TTS 可选插件**：`edge-tts` 作为独立隔离的可选插件（**严禁作为唯一 TTS 强依赖**），抽象层必须同时支持无缝切换至 `Kokoro-82M-v1.1-zh`、`sherpa-onnx` 或云端 TTS。
   - **测试兜底**：必须提供 `MockAsrProvider` / `MockTtsProvider`，保证在无麦克风、无外网及未安装重依赖环境下可运行自动化闭环测试。
2. **严格隔离原则**：
   - 重型语音依赖统一收口至 [requirements-voice.txt](../../ai-service/requirements-voice.txt)，严禁写入 [requirements.txt](../../ai-service/requirements.txt)；代码层必须采用可选懒加载（Try-Import），确保未安装语音包时文本对话 100% 正常启动。
   - 保持现有 JDK 环境不变（实查 `pom.xml` 为 `21`），严禁修改 M1 已验收的 `/api/chat`、`/api/chat/stream`（SSE）、`PendingAction` 审批及数据库表结构。
   - 真实引擎集成（`T-013`）安装依赖或下载模型前，必须再次核验代码与模型权重 License 并获 Human Supervisor 明确批准。

---

## 2. 鉴权与网关链路（`Client ↔ server:8080 ↔ ai-service:8001`）

客户端严禁直连 `ai-service:8001`，也严禁暴露 `AI_INTERNAL_TOKEN`。

1. **短效一次性 Ticket 接口**：
   - `POST /api/auth/ws-ticket`（受 `JwtAuthFilter` 保护，Header 携带 `Authorization: Bearer <jwt>`）。
   - 响应 JSON：`{"ticket": "<random-token>", "expiresInSeconds": 30}`。
   - 安全约束：服务端内存存储必须具备**容量上限与过期清理**；握手校验通过后**立即原子失效（单次消费）**；禁止在 WS URL 中拼接长效 JWT。
2. **客户端 WebSocket 端点**：
   - `ws(s)://<host>/api/voice/ws?ticket=<ticket>`
   - 开发期由 [vite.config.ts](../../web/vite.config.ts) `/api`（已开启 `ws: true`）代理到 `127.0.0.1:8080`。
   - `SecurityConfig` 仅精准放行 `/api/voice/ws` 的握手入口，由 `VoiceHandshakeInterceptor` 强制校验 `ticket`（或桌面原生 `Authorization: Bearer`），无效一律返回 HTTP `401` 阻断升级。
3. **Spring → FastAPI 内部代理**：
   - `server/` 使用 JDK `java.net.http.HttpClient.newWebSocketBuilder()` 携带 `X-Internal-Token` 连接 `ws://127.0.0.1:8001/v1/voice/ws`。
   - 识别完成后复用 `ChatService.prepareChatTurn` / `finalizeChatTurn` 落库会话、注入 15 条记忆与 20 条待办、执行副作用与敏感操作审批建单；若需做 `turnId` 断连重试去重，优先在网关内存态实现而不改数据库表结构。

---

## 3. 全双工 WebSocket 消息契约与 Barge-in 打断状态机

```text
[IDLE] ──(PTT按下 / VAD检出人声)──> [LISTENING] ──(end_utterance)──> [THINKING] ──> [SPEAKING]
  ▲                                                                        │             │
  └──────────────────────(播报完成 / 错误恢复 / barge_in 或 cancel)────────┴─────────────┘
```

### 3.1 客户端 → 服务端
- **二进制帧**：`16kHz`、`16-bit signed LE`、单声道 PCM 音频分片（推荐每帧 20ms–40ms）。
- **JSON 文本帧**：
  - `{"type": "start_turn", "turnId": "<uuid>", "conversationId": 12, "mode": "vad|ptt", "provider": "auto", "model": ""}`
  - `{"type": "end_utterance", "turnId": "<uuid>"}`
  - `{"type": "barge_in", "turnId": "<uuid>", "reason": "user_speech"}`
  - `{"type": "cancel", "turnId": "<uuid>"}` / `{"type": "ping"}`

### 3.2 服务端 → 客户端
- **二进制帧**：TTS 流式音频分片（若发生 `barge_in` / `turnId` 切换，客户端须立即清空播放队列并丢弃旧帧）。
- **JSON 文本帧**：
  - `{"type": "conversation", "conversationId": 12, "title": "..."}`
  - `{"type": "asr_partial", "turnId": "<uuid>", "text": "..."}`
  - `{"type": "asr_final", "turnId": "<uuid>", "text": "..."}`
  - `{"type": "llm_token", "turnId": "<uuid>", "text": "..."}`
  - `{"type": "tool", "turnId": "<uuid>", "data": {...}}`
  - `{"type": "confirmation", "turnId": "<uuid>", "data": {...}}`（敏感操作拦截卡片，仍须用户在屏幕点击批准）
  - `{"type": "tts_start", "turnId": "<uuid>", "codec": "audio/mpeg|audio/pcm", "sampleRate": 24000}`
  - `{"type": "tts_segment", "turnId": "<uuid>", "segmentIndex": 0, "codec": "audio/mpeg|audio/pcm", "sampleRate": 24000, "text": "..."}`（每句合成音频帧发送前发出一次句级边界事件，解决多句 `Edge TTS` 独立 MP3 流拼接解码问题）
  - `{"type": "tts_end", "turnId": "<uuid>"}`
  - `{"type": "interrupted", "turnId": "<uuid>"}`
  - `{"type": "done", "turnId": "<uuid>", "data": {...}}`
  - `{"type": "error", "turnId": "<uuid>", "message": "清晰中文错误提示"}`
- **SSE 隔离要求**：`ai-service` 改造 `orchestrator.py` 支持 `cancel_event` 与句级切分时，不得影响既有 `/v1/chat/stream` 文本 SSE 链路。

---

## 4. `ai-service` 语音插件接口契约（`T-011` 遵循）

```python
class AsrProvider(ABC):
    name: str
    @abstractmethod
    def is_configured(self) -> bool: ...
    @abstractmethod
    async def transcribe(self, pcm_bytes: bytes, sample_rate: int = 16000, language: str = "zh") -> str: ...

class TtsProvider(ABC):
    name: str
    @abstractmethod
    def is_configured(self) -> bool: ...
    @abstractmethod
    async def synthesize_stream(
        self,
        text: str,
        voice: str | None = None,
        cancel_event: asyncio.Event | None = None,
    ) -> AsyncIterator[bytes]: ...
```
