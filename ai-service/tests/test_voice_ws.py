import asyncio
import json
from typing import Any

import pytest
from fastapi.testclient import TestClient
from starlette.websockets import WebSocketDisconnect

from app.config import settings
from app.main import app
from app.orchestrator import split_complete_sentences, stream_chat_voice
from app.models.schemas import ChatMessage, ChatRequest
from app.voice import (
    AsrProvider,
    MockAsrProvider,
    MockTtsProvider,
    TtsProvider,
    VoiceRouter,
    voice_router,
)
from app.voice.mock_voice import DEFAULT_MOCK_TRANSCRIPT


def _ws_headers() -> dict[str, str]:
    if settings.ai_internal_token.strip():
        return {"X-Internal-Token": settings.ai_internal_token.strip()}
    return {}


def _receive_event(ws: Any) -> tuple[str, Any]:
    """Receive either a JSON text event or binary audio frame from TestClient WS."""
    msg = ws.receive()
    if msg.get("text") is not None:
        return "json", json.loads(msg["text"])
    if msg.get("bytes") is not None:
        return "bytes", msg["bytes"]
    return msg.get("type", "unknown"), msg


def test_voice_providers_abstraction_mock_and_router(monkeypatch: pytest.MonkeyPatch) -> None:
    asr = MockAsrProvider()
    tts = MockTtsProvider()
    assert isinstance(asr, AsrProvider)
    assert isinstance(tts, TtsProvider)
    assert asr.is_configured() is True
    assert tts.is_configured() is True

    async def _run() -> None:
        # MockAsrProvider behaviors
        assert await asr.transcribe(b"") == ""
        assert (
            await asr.transcribe(b"JARVIS_MOCK_TEXT:\xe5\xb8\xae\xe6\x88\x91\xe5\xbc\x80\xe9\x97\xa8")
            == "帮我开门"
        )
        assert await asr.transcribe(b"\x00\x01" * 160) == DEFAULT_MOCK_TRANSCRIPT

        # MockTtsProvider streaming chunks
        chunks = [chunk async for chunk in tts.synthesize_stream("你好世界。")]
        assert 6 <= len(chunks) <= 10
        assert all(isinstance(c, bytes) and len(c) > 0 for c in chunks)

        # MockTtsProvider cancel_event aborts before yielding all chunks
        cancel_event = asyncio.Event()
        cancelled_chunks: list[bytes] = []
        async for chunk in tts.synthesize_stream("打断测试。", cancel_event=cancel_event):
            cancelled_chunks.append(chunk)
            cancel_event.set()
        assert len(cancelled_chunks) == 1

    asyncio.run(_run())

    # VoiceRouter safe fallback for auto/mock/uninstalled engines
    router = VoiceRouter()
    assert router.resolve_asr("auto").name == "mock"
    assert router.resolve_asr("mock").name == "mock"
    assert router.resolve_asr("faster-whisper").name == "mock"
    assert router.resolve_tts("auto").name == "mock"
    assert router.resolve_tts("mock").name == "mock"
    assert router.resolve_tts("edge-tts").name == "mock"

    monkeypatch.setattr(settings, "voice_asr_provider", "faster-whisper")
    monkeypatch.setattr(settings, "voice_tts_provider", "kokoro")
    assert voice_router.resolve_asr().name == "mock"
    assert voice_router.resolve_tts().name == "mock"

    asr_list = router.list_asr_providers()
    tts_list = router.list_tts_providers()
    assert any(item["name"] == "mock" and item["configured"] for item in asr_list)
    assert any(
        item["name"] == "mock"
        and item["configured"]
        and item["codec"] == "audio/pcm"
        and item["sample_rate"] == 24000
        for item in tts_list
    )


def test_sentence_splitter_and_orchestrator_cancel() -> None:
    sentences, rem = split_complete_sentences("第一句。第二句！还有半句")
    assert sentences == ["第一句。", "第二句！"]
    assert rem == "还有半句"

    async def _run() -> None:
        req = ChatRequest(
            user_id=1,
            username="admin",
            provider="mock",
            messages=[ChatMessage(role="user", content="你好")],
        )
        cancel_event = asyncio.Event()
        events: list[str] = []
        async for ev_name, _ in stream_chat_voice(req, cancel_event=cancel_event):
            events.append(ev_name)
            if ev_name == "token":
                cancel_event.set()
        assert "interrupted" in events
        assert "done" not in events

    asyncio.run(_run())


def test_voice_ws_auth_and_ping_pong(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(settings, "ai_internal_token", "secret-internal-token")
    client = TestClient(app)

    # Missing token should reject connection
    with pytest.raises(WebSocketDisconnect):
        with client.websocket_connect("/v1/voice/ws"):
            pass

    # Wrong token should reject connection
    with pytest.raises(WebSocketDisconnect):
        with client.websocket_connect(
            "/v1/voice/ws", headers={"X-Internal-Token": "wrong-token"}
        ):
            pass

    # Correct token should connect and respond to ping
    with client.websocket_connect(
        "/v1/voice/ws", headers={"X-Internal-Token": "secret-internal-token"}
    ) as ws:
        ws.send_json({"type": "ping"})
        kind, payload = _receive_event(ws)
        assert kind == "json"
        assert payload == {"type": "pong"}


def test_voice_ws_full_turn_and_sensitive_confirmation() -> None:
    client = TestClient(app)
    with client.websocket_connect("/v1/voice/ws", headers=_ws_headers()) as ws:
        # 1) Normal voice turn with regular PCM
        turn_1 = "turn-normal-001"
        ws.send_json(
            {
                "type": "start_turn",
                "turnId": turn_1,
                "conversationId": 12,
                "mode": "ptt",
                "provider": "mock",
                "user_id": 1,
                "username": "admin",
                "user_role": "ADMIN",
                "memories": ["喜欢简洁回答"],
                "todos": [{"title": "买滤芯", "priority": "HIGH"}],
            }
        )
        ws.send_bytes(b"\x02\x00" * 320)
        ws.send_json({"type": "end_utterance", "turnId": turn_1})

        seen_types: list[str] = []
        audio_bytes_total = 0
        audio_chunk_count = 0
        done_event: dict[str, Any] | None = None

        while True:
            kind, payload = _receive_event(ws)
            if kind == "bytes":
                seen_types.append("binary_audio")
                audio_bytes_total += len(payload)
                audio_chunk_count += 1
                continue
            assert kind == "json"
            msg_type = payload["type"]
            seen_types.append(msg_type)
            if msg_type == "asr_final":
                assert payload["turnId"] == turn_1
                assert payload["text"] == DEFAULT_MOCK_TRANSCRIPT
            elif msg_type == "tts_start":
                assert payload["codec"] == "audio/pcm"
                assert payload["sampleRate"] == 24000
            elif msg_type == "done":
                done_event = payload
                break
            elif msg_type == "error":
                pytest.fail(f"Unexpected error event: {payload}")

        assert seen_types[0] == "asr_final"
        assert "llm_token" in seen_types
        assert "tts_start" in seen_types
        assert "binary_audio" in seen_types
        assert "tts_end" in seen_types
        assert seen_types[-1] == "done"
        assert seen_types.index("tts_start") < seen_types.index("binary_audio")
        assert seen_types.index("binary_audio") < seen_types.index("tts_end")
        assert seen_types.index("tts_end") < seen_types.index("done")
        assert audio_bytes_total > 0
        assert audio_chunk_count >= MockTtsProvider.chunk_count
        assert done_event is not None
        assert done_event["data"]["provider"] == "mock"

        # 2) Voice turn triggering sensitive action confirmation
        turn_2 = "turn-sensitive-002"
        ws.send_json(
            {
                "type": "start_turn",
                "turnId": turn_2,
                "provider": "mock",
                "user_id": 1,
                "username": "admin",
                "user_role": "ADMIN",
            }
        )
        ws.send_bytes("JARVIS_MOCK_TEXT:帮我开门".encode("utf-8"))
        ws.send_json({"type": "end_utterance", "turnId": turn_2})

        sensitive_types: list[str] = []
        confirmation_payload: dict[str, Any] | None = None
        done_sensitive: dict[str, Any] | None = None

        while True:
            kind, payload = _receive_event(ws)
            if kind == "bytes":
                sensitive_types.append("binary_audio")
                continue
            msg_type = payload["type"]
            sensitive_types.append(msg_type)
            if msg_type == "asr_final":
                assert payload["text"] == "帮我开门"
            elif msg_type == "confirmation":
                confirmation_payload = payload["data"]
            elif msg_type == "done":
                done_sensitive = payload
                break
            elif msg_type == "error":
                pytest.fail(f"Unexpected error in sensitive turn: {payload}")

        assert "tool" in sensitive_types
        assert "confirmation" in sensitive_types
        assert confirmation_payload is not None
        assert confirmation_payload["action_type"] == "SENSITIVE_COMMAND"
        assert done_sensitive is not None
        assert len(done_sensitive["data"]["pending_confirmations"]) == 1
        assert done_sensitive["data"]["tool_calls"][0]["status"] == "REQUIRES_CONFIRMATION"


def test_voice_ws_barge_in_interrupts_and_recovers() -> None:
    client = TestClient(app)
    with client.websocket_connect("/v1/voice/ws", headers=_ws_headers()) as ws:
        # First measure full uninterrupted chunk count for the default mock reply
        turn_baseline = "turn-barge-baseline-000"
        ws.send_json({"type": "start_turn", "turnId": turn_baseline, "provider": "mock"})
        ws.send_bytes(b"\x03\x00" * 320)
        ws.send_json({"type": "end_utterance", "turnId": turn_baseline})

        full_audio_chunks = 0
        while True:
            kind, payload = _receive_event(ws)
            if kind == "bytes":
                full_audio_chunks += 1
            elif payload["type"] == "done":
                break
        assert full_audio_chunks >= MockTtsProvider.chunk_count

        # Now send the same utterance and issue barge_in immediately on the 1st TTS audio frame
        turn_1 = "turn-barge-001"
        ws.send_json({"type": "start_turn", "turnId": turn_1, "provider": "mock"})
        ws.send_bytes(b"\x03\x00" * 320)
        ws.send_json({"type": "end_utterance", "turnId": turn_1})

        audio_chunks_before_interrupt = 0
        received_events: list[str] = []
        barge_in_sent = False

        while True:
            kind, payload = _receive_event(ws)
            if kind == "bytes":
                audio_chunks_before_interrupt += 1
                received_events.append("binary_audio")
                if not barge_in_sent:
                    ws.send_json(
                        {
                            "type": "barge_in",
                            "turnId": turn_1,
                            "reason": "user_speech",
                        }
                    )
                    barge_in_sent = True
                continue

            msg_type = payload["type"]
            received_events.append(msg_type)
            if msg_type == "interrupted":
                assert payload["turnId"] == turn_1
                break
            if msg_type == "done":
                pytest.fail("done must NOT be emitted after barge_in")

        assert barge_in_sent is True
        assert "interrupted" in received_events
        assert "done" not in received_events
        assert "tts_end" not in received_events
        # Interrupted promptly before emitting full TTS audio stream
        assert 1 <= audio_chunks_before_interrupt < full_audio_chunks

        # Connection must still work cleanly for a subsequent turn
        turn_2 = "turn-after-barge-002"
        ws.send_json({"type": "start_turn", "turnId": turn_2, "provider": "mock"})
        ws.send_bytes("JARVIS_MOCK_TEXT:现在几点了？".encode("utf-8"))
        ws.send_json({"type": "end_utterance", "turnId": turn_2})

        next_types: list[str] = []
        while True:
            kind, payload = _receive_event(ws)
            if kind == "bytes":
                next_types.append("binary_audio")
                continue
            next_types.append(payload["type"])
            if payload["type"] == "done":
                assert payload["turnId"] == turn_2
                break

        assert "asr_final" in next_types
        assert "tool" in next_types
        assert "tts_start" in next_types
        assert "tts_end" in next_types
        assert next_types[-1] == "done"


def test_voice_ws_abnormal_disconnect_cleans_up() -> None:
    client = TestClient(app)
    with client.websocket_connect("/v1/voice/ws", headers=_ws_headers()) as ws:
        ws.send_json({"type": "start_turn", "turnId": "turn-drop-001", "provider": "mock"})
        ws.send_bytes(b"\x01\x00" * 320)
        ws.send_json({"type": "end_utterance", "turnId": "turn-drop-001"})

        # Wait until TTS begins streaming, then abruptly exit context manager (close WS).
        while True:
            kind, payload = _receive_event(ws)
            if kind == "json" and payload["type"] == "tts_start":
                break
            if kind == "bytes":
                break

    # Server stays healthy after abrupt mid-stream disconnect
    health = client.get("/health")
    assert health.status_code == 200
    assert health.json()["status"] == "ok"


def test_voice_ws_duplicate_invalid_and_limit_errors(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(settings, "voice_max_turn_seconds", 1)
    client = TestClient(app)

    with client.websocket_connect("/v1/voice/ws", headers=_ws_headers()) as ws:
        # 1) Binary audio before start_turn
        ws.send_bytes(b"\x01\x00" * 100)
        kind, err = _receive_event(ws)
        assert kind == "json"
        assert err["type"] == "error"
        assert "start_turn" in err["message"]

        # 2) end_utterance before start_turn
        ws.send_json({"type": "end_utterance", "turnId": "missing-turn"})
        kind, err = _receive_event(ws)
        assert kind == "json"
        assert err["type"] == "error"
        assert err["turnId"] == "missing-turn"

        # 3) Corrupted JSON & unknown message type
        ws.send_text("{bad-json")
        kind, err = _receive_event(ws)
        assert kind == "json"
        assert err["type"] == "error"
        assert "JSON" in err["message"]

        ws.send_json({"type": "unknown_cmd", "turnId": "x1"})
        kind, err = _receive_event(ws)
        assert kind == "json"
        assert err["type"] == "error"
        assert "未知" in err["message"]

        # 4) Duplicate turnId in start_turn
        ws.send_json({"type": "start_turn", "turnId": "dup-turn-1", "provider": "mock"})
        ws.send_json({"type": "start_turn", "turnId": "dup-turn-1", "provider": "mock"})
        kind, err = _receive_event(ws)
        assert kind == "json"
        assert err["type"] == "error"
        assert err["turnId"] == "dup-turn-1"
        assert "重复" in err["message"]

        # Cancel active listening dup-turn-1
        ws.send_json({"type": "cancel", "turnId": "dup-turn-1"})
        kind, interrupted = _receive_event(ws)
        assert kind == "json"
        assert interrupted == {"type": "interrupted", "turnId": "dup-turn-1"}

        # 5) Exceeding max turn audio bytes (1s * 16000 * 2 = 32000 bytes)
        ws.send_json({"type": "start_turn", "turnId": "too-long-1", "provider": "mock"})
        ws.send_bytes(b"\x01\x00" * 16001)  # 32002 bytes > 32000
        kind, err = _receive_event(ws)
        assert kind == "json"
        assert err["type"] == "error"
        assert err["turnId"] == "too-long-1"
        assert "超过限制" in err["message"]

        # Connection must still be healthy after all errors
        ws.send_json({"type": "ping"})
        kind, pong = _receive_event(ws)
        assert kind == "json"
        assert pong == {"type": "pong"}


def test_voice_ws_forwards_smart_home_summary_to_tools(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from app.providers.mock_provider import MockProvider

    original_complete = MockProvider.complete

    async def fake_complete(
        self: MockProvider,
        messages: list[dict[str, Any]],
        tools: list[dict[str, Any]] | None = None,
        model: str | None = None,
        temperature: float | None = None,
        max_tokens: int | None = None,
    ) -> Any:
        if messages and messages[-1].get("role") == "user":
            return self._result_with_usage(
                messages,
                content="",
                tool_calls=[
                    {
                        "id": "mock_call_sh",
                        "type": "function",
                        "function": {
                            "name": "control_smart_home_device",
                            "arguments": json.dumps(
                                {
                                    "device_key": "living_main_light",
                                    "command": {"power": True, "brightness": 75},
                                },
                                ensure_ascii=False,
                            ),
                        },
                    }
                ],
            )
        return await original_complete(self, messages, tools, model, temperature, max_tokens)

    monkeypatch.setattr(MockProvider, "complete", fake_complete)

    client = TestClient(app)
    with client.websocket_connect("/v1/voice/ws", headers=_ws_headers()) as ws:
        turn_id = "turn-smarthome-001"
        ws.send_json(
            {
                "type": "start_turn",
                "turnId": turn_id,
                "mode": "ptt",
                "provider": "mock",
                "user_id": 1,
                "username": "admin",
                "user_role": "ADMIN",
                "smart_home_summary": {
                    "rooms": [{"code": "living_room", "name": "客厅"}],
                    "devices": [
                        {
                            "device_key": "living_main_light",
                            "name": "客厅主灯",
                            "device_type": "LIGHT",
                            "room_code": "living_room",
                            "online": True,
                            "power_watts": 0.4,
                            "sensitive_control": False,
                            "state": {"power": False},
                        }
                    ],
                    "scenes": [
                        {"scene_key": "esports_mode", "name": "电竞房模式", "enabled": True}
                    ],
                    "total_power_watts": 120.5,
                },
            }
        )
        ws.send_bytes("JARVIS_MOCK_TEXT:开启客厅主灯".encode("utf-8"))
        ws.send_json({"type": "end_utterance", "turnId": turn_id})

        events: list[str] = []
        done_payload: dict[str, Any] | None = None
        tool_events: list[dict[str, Any]] = []
        while True:
            kind, payload = _receive_event(ws)
            if kind == "bytes":
                continue
            msg_type = payload["type"]
            events.append(msg_type)
            if msg_type == "tool":
                tool_events.append(payload)
            if msg_type == "done":
                done_payload = payload
                break
            if msg_type == "error":
                pytest.fail(f"Unexpected error in smart_home voice turn: {payload}")

        assert "tool" in events
        assert any(
            (te.get("data") or {}).get("tool_name") == "control_smart_home_device"
            for te in tool_events
        )
        assert done_payload is not None
        side_effects = done_payload["data"].get("side_effects") or []
        assert any(se.get("action_type") == "CONTROL_SMART_HOME" for se in side_effects)
