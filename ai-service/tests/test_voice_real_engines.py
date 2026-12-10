import asyncio
import importlib
import json
import struct
import sys
import threading
import time
from types import SimpleNamespace
from typing import Any, AsyncIterator

import pytest
from fastapi.testclient import TestClient

import app.main as app_main
from app.config import settings
from app.voice import (
    EdgeTtsProvider,
    FasterWhisperAsrProvider,
    VoiceRouter,
    voice_router,
)


def _ws_headers() -> dict[str, str]:
    if settings.ai_internal_token.strip():
        return {"X-Internal-Token": settings.ai_internal_token.strip()}
    return {}


def _receive_event(ws: Any) -> tuple[str, Any]:
    msg = ws.receive()
    if msg.get("text") is not None:
        return "json", json.loads(msg["text"])
    if msg.get("bytes") is not None:
        return "bytes", msg["bytes"]
    return msg.get("type", "unknown"), msg


def _parse_sse_events(body_text: str) -> list[tuple[str, dict[str, Any]]]:
    events: list[tuple[str, dict[str, Any]]] = []
    for block in body_text.strip().split("\n\n"):
        if not block.strip():
            continue
        event_name = ""
        data_raw = ""
        for line in block.splitlines():
            if line.startswith("event:"):
                event_name = line[len("event:") :].strip()
            elif line.startswith("data:"):
                data_raw = line[len("data:") :].strip()
        if event_name:
            events.append((event_name, json.loads(data_raw) if data_raw else {}))
    return events


def _pcm_samples(samples: list[int]) -> bytes:
    return struct.pack(f"<{len(samples)}h", *samples)


def test_voice_enabled_false_gating_and_router_fallback(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(settings, "voice_enabled", False)
    monkeypatch.setattr(settings, "voice_asr_provider", "auto")
    monkeypatch.setattr(settings, "voice_tts_provider", "auto")

    def _forbid_import(name: str, *args: Any, **kwargs: Any) -> Any:
        if name in {"faster_whisper", "numpy", "edge_tts"}:
            raise AssertionError(f"voice_enabled=False 时严禁导入 {name}")
        return real_import(name, *args, **kwargs)

    real_import = importlib.import_module
    monkeypatch.setattr(importlib, "import_module", _forbid_import)

    asr = FasterWhisperAsrProvider()
    tts = EdgeTtsProvider()
    assert asr.is_configured() is False
    assert tts.is_configured() is False

    router = VoiceRouter()
    assert router.default_asr_provider_name() == "mock"
    assert router.default_tts_provider_name() == "mock"
    assert router.resolve_asr("auto").name == "mock"
    assert router.resolve_asr("faster-whisper").name == "mock"
    assert router.resolve_tts("auto").name == "mock"
    assert router.resolve_tts("edge-tts").name == "mock"

    asr_list = router.list_asr_providers()
    tts_list = router.list_tts_providers()
    assert any(
        item["name"] == "faster-whisper"
        and item["configured"] is False
        and item["active_by_default"] is False
        and item["voice_enabled"] is False
        for item in asr_list
    )
    assert any(
        item["name"] == "edge-tts"
        and item["configured"] is False
        and item["active_by_default"] is False
        and item["voice_enabled"] is False
        for item in tts_list
    )


def test_voice_router_resolves_real_engines_when_enabled(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    fake_numpy = importlib.import_module("numpy")
    fake_whisper = SimpleNamespace(WhisperModel=object)
    fake_edge_tts = SimpleNamespace(Communicate=object, exceptions=SimpleNamespace())

    monkeypatch.setitem(sys.modules, "numpy", fake_numpy)
    monkeypatch.setitem(sys.modules, "faster_whisper", fake_whisper)
    monkeypatch.setitem(sys.modules, "edge_tts", fake_edge_tts)
    monkeypatch.setattr(settings, "voice_enabled", True)
    monkeypatch.setattr(settings, "voice_asr_provider", "auto")
    monkeypatch.setattr(settings, "voice_tts_provider", "auto")

    router = VoiceRouter()
    assert router.default_asr_provider_name() == "faster-whisper"
    assert router.default_tts_provider_name() == "edge-tts"
    assert router.resolve_asr("auto").name == "faster-whisper"
    assert router.resolve_asr("mock").name == "mock"
    assert router.resolve_tts("auto").name == "edge-tts"
    assert router.resolve_tts("mock").name == "mock"


def test_missing_local_dir_model_bin_and_missing_deps_raise_chinese_errors(
    monkeypatch: pytest.MonkeyPatch,
    tmp_path: Any,
) -> None:
    fake_numpy = importlib.import_module("numpy")

    class _NeverCallWhisper:
        def __init__(self, *args: Any, **kwargs: Any) -> None:
            raise AssertionError("缺失本地目录或 model.bin 时绝不能尝试初始化/联网下载")

    monkeypatch.setitem(sys.modules, "numpy", fake_numpy)
    monkeypatch.setitem(
        sys.modules,
        "faster_whisper",
        SimpleNamespace(WhisperModel=_NeverCallWhisper),
    )

    # 1) Non-existent directory
    missing_dir = tmp_path / "no-such-whisper-dir"
    provider_missing = FasterWhisperAsrProvider(local_dir=str(missing_dir))
    with pytest.raises(RuntimeError, match="本地 ASR 模型目录不存在或缺少 model.bin"):
        asyncio.run(provider_missing.transcribe(_pcm_samples([100, -100])))

    # 2) Existing directory without model.bin
    incomplete_dir = tmp_path / "incomplete-whisper-dir"
    incomplete_dir.mkdir()
    (incomplete_dir / "config.json").write_text("{}", encoding="utf-8")
    provider_incomplete = FasterWhisperAsrProvider(local_dir=str(incomplete_dir))
    with pytest.raises(RuntimeError, match="本地 ASR 模型目录不存在或缺少 model.bin"):
        asyncio.run(provider_incomplete.transcribe(_pcm_samples([100, -100])))

    # 2b) local_files_only=True cache missing / HF error wraps cleanly in Chinese
    class _MissingCacheWhisper:
        def __init__(self, *args: Any, **kwargs: Any) -> None:
            raise FileNotFoundError("An error happened while trying to locate the files on the Hub")

    monkeypatch.setitem(
        sys.modules,
        "faster_whisper",
        SimpleNamespace(WhisperModel=_MissingCacheWhisper),
    )
    provider_cache_miss = FasterWhisperAsrProvider(
        model_size="small", local_dir="", local_files_only=True
    )
    with pytest.raises(RuntimeError, match="本地 ASR 模型加载失败"):
        asyncio.run(provider_cache_miss.transcribe(_pcm_samples([100, -100])))

    # 3) Missing dependencies when voice_enabled=True
    monkeypatch.setattr(settings, "voice_enabled", True)
    monkeypatch.setitem(sys.modules, "faster_whisper", None)
    monkeypatch.setitem(sys.modules, "edge_tts", None)

    asr = FasterWhisperAsrProvider()
    tts = EdgeTtsProvider()
    assert asr.is_configured() is False
    assert tts.is_configured() is False
    assert voice_router.resolve_asr("auto").name == "mock"
    assert voice_router.resolve_tts("auto").name == "mock"

    with pytest.raises(RuntimeError, match="未安装或不可用"):
        asyncio.run(asr.transcribe(_pcm_samples([100, -100])))

    async def _collect_tts() -> list[bytes]:
        return [chunk async for chunk in tts.synthesize_stream("你好")]

    with pytest.raises(RuntimeError, match="未安装或不可用"):
        asyncio.run(_collect_tts())

    # 4) M1 text SSE endpoint remains healthy despite missing voice deps
    client = TestClient(app_main.app)
    resp = client.post(
        "/v1/chat/stream",
        headers=_ws_headers(),
        json={
            "user_id": 1,
            "username": "admin",
            "user_role": "ADMIN",
            "provider": "mock",
            "messages": [{"role": "user", "content": "你好"}],
        },
    )
    assert resp.status_code == 200
    events = _parse_sse_events(resp.text)
    names = [name for name, _ in events]
    assert names[0] == "meta"
    assert names[-1] == "done"
    assert "token" in names


def test_faster_whisper_lazy_singleton_concurrency_lock_and_pcm_validation(
    monkeypatch: pytest.MonkeyPatch,
    tmp_path: Any,
) -> None:
    model_dir = tmp_path / "whisper-small"
    model_dir.mkdir()
    (model_dir / "model.bin").write_bytes(b"fake-model-weights")

    init_calls: list[dict[str, Any]] = []
    transcribe_calls: list[dict[str, Any]] = []
    state_lock = threading.Lock()
    active_infer = 0
    max_concurrent_infer = 0

    class FakeWhisperModel:
        def __init__(
            self,
            model_size_or_path: str,
            *,
            device: str = "cpu",
            compute_type: str = "int8",
            local_files_only: bool = False,
            **kwargs: Any,
        ) -> None:
            init_calls.append(
                {
                    "target": model_size_or_path,
                    "device": device,
                    "compute_type": compute_type,
                    "local_files_only": local_files_only,
                }
            )

        def transcribe(
            self,
            audio: Any,
            *,
            language: str | None = None,
            beam_size: int = 1,
            vad_filter: bool = True,
            **kwargs: Any,
        ) -> tuple[Any, dict[str, Any]]:
            nonlocal active_infer, max_concurrent_infer
            with state_lock:
                active_infer += 1
                max_concurrent_infer = max(max_concurrent_infer, active_infer)
            try:
                time.sleep(0.03)
                transcribe_calls.append(
                    {
                        "dtype": str(audio.dtype),
                        "samples": [round(float(x), 4) for x in audio],
                        "language": language,
                        "beam_size": beam_size,
                        "vad_filter": vad_filter,
                    }
                )

                def _gen() -> Any:
                    yield SimpleNamespace(text="打开")
                    yield SimpleNamespace(text="客厅灯 ")

                return _gen(), {"language": language}
            finally:
                with state_lock:
                    active_infer -= 1

    fake_numpy = importlib.import_module("numpy")
    monkeypatch.setitem(sys.modules, "numpy", fake_numpy)
    monkeypatch.setitem(
        sys.modules,
        "faster_whisper",
        SimpleNamespace(WhisperModel=FakeWhisperModel),
    )
    monkeypatch.setattr(settings, "voice_enabled", True)
    monkeypatch.setattr(settings, "voice_asr_local_dir", str(model_dir))
    monkeypatch.setattr(settings, "voice_asr_device", "cpu")
    monkeypatch.setattr(settings, "voice_asr_compute_type", "int8")
    monkeypatch.setattr(settings, "voice_asr_beam_size", 2)
    monkeypatch.setattr(settings, "voice_asr_vad_filter", True)

    provider = FasterWhisperAsrProvider()
    assert init_calls == []  # Lazy load: __init__ must not load weights

    # PCM validation & empty PCM
    assert asyncio.run(provider.transcribe(b"")) == ""
    assert init_calls == []

    with pytest.raises(ValueError, match="2 字节"):
        asyncio.run(provider.transcribe(b"\x01\x00\x02"))
    with pytest.raises(ValueError, match="采样率"):
        asyncio.run(provider.transcribe(b"\x01\x00", sample_rate=0))
    with pytest.raises(ValueError, match="16000Hz"):
        asyncio.run(provider.transcribe(b"\x01\x00", sample_rate=8000))
    assert init_calls == []

    pcm = _pcm_samples([16384, -16384, 0])

    async def _concurrent_run() -> list[str]:
        return await asyncio.gather(
            provider.transcribe(pcm),
            provider.transcribe(pcm),
            provider.transcribe(pcm),
            provider.transcribe(pcm),
        )

    results = asyncio.run(_concurrent_run())
    assert results == ["打开客厅灯", "打开客厅灯", "打开客厅灯", "打开客厅灯"]
    assert len(init_calls) == 1
    assert init_calls[0] == {
        "target": str(model_dir),
        "device": "cpu",
        "compute_type": "int8",
        "local_files_only": True,
    }
    assert max_concurrent_infer == 1
    assert len(transcribe_calls) == 4
    assert transcribe_calls[0]["dtype"] == "float32"
    assert transcribe_calls[0]["samples"] == [0.5, -0.5, 0.0]
    assert transcribe_calls[0]["beam_size"] == 2
    assert transcribe_calls[0]["vad_filter"] is True


def test_faster_whisper_to_thread_generator_consumption_and_cross_loop_safety(
    monkeypatch: pytest.MonkeyPatch,
    tmp_path: Any,
) -> None:
    model_dir = tmp_path / "whisper-base"
    model_dir.mkdir()
    (model_dir / "model.bin").write_bytes(b"weights")

    main_thread_id = threading.get_ident()
    observed_threads: list[int] = []

    class ThreadCheckingWhisper:
        def __init__(self, *args: Any, **kwargs: Any) -> None:
            pass

        def transcribe(self, audio: Any, **kwargs: Any) -> tuple[Any, dict[str, Any]]:
            observed_threads.append(threading.get_ident())
            time.sleep(0.06)

            def _lazy_segments() -> Any:
                observed_threads.append(threading.get_ident())
                yield SimpleNamespace(text="跨循环")
                observed_threads.append(threading.get_ident())
                yield SimpleNamespace(text="安全")

            return _lazy_segments(), {}

    fake_numpy = importlib.import_module("numpy")
    monkeypatch.setitem(sys.modules, "numpy", fake_numpy)
    monkeypatch.setitem(
        sys.modules,
        "faster_whisper",
        SimpleNamespace(WhisperModel=ThreadCheckingWhisper),
    )
    monkeypatch.setattr(settings, "voice_enabled", True)
    monkeypatch.setattr(settings, "voice_asr_local_dir", str(model_dir))

    provider = FasterWhisperAsrProvider()
    pcm = _pcm_samples([1024, -1024])

    # Run 1: verify event loop is NOT blocked while worker thread runs
    async def _run_non_blocking() -> tuple[str, int]:
        ticks = 0
        stop_ticker = False

        async def _ticker() -> None:
            nonlocal ticks
            while not stop_ticker:
                ticks += 1
                await asyncio.sleep(0.01)

        ticker_task = asyncio.create_task(_ticker())
        text = await provider.transcribe(pcm)
        stop_ticker = True
        await ticker_task
        return text, ticks

    text_1, ticks_1 = asyncio.run(_run_non_blocking())
    assert text_1 == "跨循环安全"
    assert ticks_1 >= 2

    # Run 2: completely separate event loop via second asyncio.run()
    text_2 = asyncio.run(provider.transcribe(pcm))
    assert text_2 == "跨循环安全"
    assert len(observed_threads) == 6
    assert all(tid != main_thread_id for tid in observed_threads)

    # Run 3: cancel_event aborts a queued call waiting on the concurrency lock
    async def _cancel_queued_call() -> tuple[str, str]:
        cancel_ev = asyncio.Event()
        t_first = asyncio.create_task(provider.transcribe(pcm))
        await asyncio.sleep(0.01)
        t_second = asyncio.create_task(provider.transcribe(pcm, cancel_event=cancel_ev))
        await asyncio.sleep(0.01)
        cancel_ev.set()
        res_second = await t_second
        res_first = await t_first
        return res_first, res_second

    r1, r2 = asyncio.run(_cancel_queued_call())
    assert r1 == "跨循环安全"
    assert r2 == ""


def test_edge_tts_streaming_voice_and_error_translation(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    recorded_calls: list[tuple[str, str]] = []
    closed_streams: list[bool] = []

    NoAudioReceived = type("NoAudioReceived", (Exception,), {})
    FakeClientError = type("ClientError", (Exception,), {})

    class FakeAiohttpMod:
        ClientError = FakeClientError

    mode = {"kind": "ok"}

    class FakeCommunicate:
        def __init__(self, text: str, voice: str = "", **kwargs: Any) -> None:
            recorded_calls.append((text, voice))

        async def stream(self) -> AsyncIterator[dict[str, Any]]:
            try:
                if mode["kind"] == "ok":
                    yield {"type": "WordBoundary", "offset": 0}
                    yield {"type": "audio", "data": b""}
                    yield {"type": "audio", "data": b"MP3-CHUNK-1"}
                    await asyncio.sleep(0.005)
                    yield {"type": "audio", "data": b"MP3-CHUNK-2"}
                elif mode["kind"] == "timeout":
                    await asyncio.sleep(0.3)
                    yield {"type": "audio", "data": b"LATE"}
                elif mode["kind"] == "client_error":
                    raise FakeClientError("connection reset by peer")
                elif mode["kind"] == "os_error":
                    raise OSError("network unreachable")
                elif mode["kind"] == "no_audio":
                    raise NoAudioReceived("no audio frames")
            finally:
                closed_streams.append(True)

    fake_edge_tts = SimpleNamespace(
        Communicate=FakeCommunicate,
        exceptions=SimpleNamespace(
            NoAudioReceived=NoAudioReceived,
            WebSocketError=type("WebSocketError", (Exception,), {}),
        ),
    )

    monkeypatch.setitem(sys.modules, "edge_tts", fake_edge_tts)
    monkeypatch.setitem(sys.modules, "aiohttp", FakeAiohttpMod)
    monkeypatch.setattr(settings, "voice_enabled", True)
    monkeypatch.setattr(settings, "voice_tts_voice", "zh-CN-XiaoxiaoNeural")
    monkeypatch.setattr(settings, "voice_tts_timeout_seconds", 0.05)

    tts = EdgeTtsProvider()
    assert tts.is_configured() is True
    assert tts.codec == "audio/mpeg"
    assert tts.sample_rate == 24000

    async def _collect(text: str, voice: str | None = None) -> list[bytes]:
        return [chunk async for chunk in tts.synthesize_stream(text, voice=voice)]

    # Empty text skips Communicate
    assert asyncio.run(_collect("   ")) == []
    assert recorded_calls == []

    # Default Chinese voice
    chunks = asyncio.run(_collect("你好，今天天气不错。"))
    assert chunks == [b"MP3-CHUNK-1", b"MP3-CHUNK-2"]
    assert recorded_calls[-1] == ("你好，今天天气不错。", "zh-CN-XiaoxiaoNeural")

    # Explicit voice override
    chunks_custom = asyncio.run(_collect("收到", voice="zh-CN-YunxiNeural"))
    assert chunks_custom == [b"MP3-CHUNK-1", b"MP3-CHUNK-2"]
    assert recorded_calls[-1] == ("收到", "zh-CN-YunxiNeural")

    # Timeout error
    mode["kind"] = "timeout"
    before_close = len(closed_streams)
    with pytest.raises(RuntimeError, match="Edge TTS 语音合成超时"):
        asyncio.run(_collect("超时测试"))
    assert len(closed_streams) > before_close

    # ClientError -> Chinese network error
    mode["kind"] = "client_error"
    with pytest.raises(RuntimeError, match="Edge TTS 网络连接异常"):
        asyncio.run(_collect("断网测试"))

    # OSError -> Chinese network error
    mode["kind"] = "os_error"
    with pytest.raises(RuntimeError, match="Edge TTS 网络连接异常"):
        asyncio.run(_collect("网络异常测试"))

    # NoAudioReceived -> Chinese empty audio error
    mode["kind"] = "no_audio"
    with pytest.raises(RuntimeError, match="Edge TTS 未生成有效音频"):
        asyncio.run(_collect("空音频测试"))


def test_voice_ws_real_engines_multi_sentence_tts_segment_and_empty_audio_guard(
    monkeypatch: pytest.MonkeyPatch,
    tmp_path: Any,
) -> None:
    model_dir = tmp_path / "whisper-ws"
    model_dir.mkdir()
    (model_dir / "model.bin").write_bytes(b"weights")

    class FakeWsWhisper:
        def __init__(self, *args: Any, **kwargs: Any) -> None:
            pass

        def transcribe(self, audio: Any, **kwargs: Any) -> tuple[Any, dict[str, Any]]:
            return iter([SimpleNamespace(text="播报多段语音")]), {}

    class FakeWsCommunicate:
        def __init__(self, text: str, voice: str = "", **kwargs: Any) -> None:
            self.text = text

        async def stream(self) -> AsyncIterator[dict[str, Any]]:
            if "静默" in self.text:
                return
            idx_tag = self.text.encode("utf-8")
            yield {"type": "audio", "data": b"ID3-" + idx_tag}
            yield {"type": "audio", "data": b"-END"}

    fake_numpy = importlib.import_module("numpy")
    monkeypatch.setitem(sys.modules, "numpy", fake_numpy)
    monkeypatch.setitem(
        sys.modules,
        "faster_whisper",
        SimpleNamespace(WhisperModel=FakeWsWhisper),
    )
    monkeypatch.setitem(
        sys.modules,
        "edge_tts",
        SimpleNamespace(
            Communicate=FakeWsCommunicate,
            exceptions=SimpleNamespace(),
        ),
    )
    monkeypatch.setattr(settings, "voice_enabled", True)
    monkeypatch.setattr(settings, "voice_asr_provider", "auto")
    monkeypatch.setattr(settings, "voice_tts_provider", "auto")
    monkeypatch.setattr(settings, "voice_asr_local_dir", str(model_dir))
    monkeypatch.setattr(settings, "voice_tts_voice", "zh-CN-XiaoxiaoNeural")

    async def _fake_stream_chat_voice(
        req: Any, cancel_event: asyncio.Event | None = None
    ) -> AsyncIterator[tuple[str, dict[str, Any]]]:
        for tok in ["第一句完成。", "第二句继续！", "最后尾句"]:
            yield "token", {"text": tok}
        yield "done", {
            "provider": "mock",
            "model": "mock-v1",
            "reply": "第一句完成。第二句继续！最后尾句",
            "tool_calls": [],
            "side_effects": [],
            "pending_confirmations": [],
        }

    monkeypatch.setattr(app_main, "stream_chat_voice", _fake_stream_chat_voice)

    client = TestClient(app_main.app)
    with client.websocket_connect("/v1/voice/ws", headers=_ws_headers()) as ws:
        turn_id = "real-multi-seg-001"
        ws.send_json({"type": "start_turn", "turnId": turn_id, "provider": "mock"})
        ws.send_bytes(_pcm_samples([500, -500] * 80))
        ws.send_json({"type": "end_utterance", "turnId": turn_id})

        timeline: list[tuple[str, Any]] = []
        while True:
            kind, payload = _receive_event(ws)
            timeline.append((kind, payload))
            if kind == "json" and payload["type"] == "done":
                break
            if kind == "json" and payload["type"] == "error":
                pytest.fail(f"Unexpected error: {payload}")

    segments = [
        payload
        for kind, payload in timeline
        if kind == "json" and payload["type"] == "tts_segment"
    ]
    assert [s["segmentIndex"] for s in segments] == [0, 1, 2]
    assert [s["text"] for s in segments] == [
        "第一句完成。",
        "第二句继续！",
        "最后尾句",
    ]
    assert all(
        s["codec"] == "audio/mpeg" and s["sampleRate"] == 24000 for s in segments
    )

    # Verify each tts_segment is immediately followed by its own binary audio frames
    seg_positions = [
        idx
        for idx, (kind, payload) in enumerate(timeline)
        if kind == "json" and payload["type"] == "tts_segment"
    ]
    tts_end_pos = next(
        idx
        for idx, (kind, payload) in enumerate(timeline)
        if kind == "json" and payload["type"] == "tts_end"
    )
    boundaries = seg_positions + [tts_end_pos]
    for i, seg_idx in enumerate(seg_positions):
        slice_items = timeline[seg_idx + 1 : boundaries[i + 1]]
        binary_frames = [p for k, p in slice_items if k == "bytes"]
        assert len(binary_frames) == 2
        assert b"".join(binary_frames).startswith(b"ID3-")

    # Also verify empty audio stream produces NO empty tts_segment and NO tts_end
    async def _silent_stream_chat_voice(
        req: Any, cancel_event: asyncio.Event | None = None
    ) -> AsyncIterator[tuple[str, dict[str, Any]]]:
        yield "token", {"text": "静默句子。"}
        yield "done", {
            "provider": "mock",
            "model": "mock-v1",
            "reply": "静默句子。",
            "tool_calls": [],
            "side_effects": [],
            "pending_confirmations": [],
        }

    monkeypatch.setattr(app_main, "stream_chat_voice", _silent_stream_chat_voice)
    with client.websocket_connect("/v1/voice/ws", headers=_ws_headers()) as ws:
        turn_silent = "real-silent-002"
        ws.send_json({"type": "start_turn", "turnId": turn_silent, "provider": "mock"})
        ws.send_bytes(_pcm_samples([500, -500] * 40))
        ws.send_json({"type": "end_utterance", "turnId": turn_silent})

        silent_events: list[str] = []
        while True:
            kind, payload = _receive_event(ws)
            if kind == "bytes":
                silent_events.append("bytes")
                continue
            silent_events.append(payload["type"])
            if payload["type"] == "done":
                break
        assert "tts_start" not in silent_events
        assert "tts_segment" not in silent_events
        assert "tts_end" not in silent_events
        assert "bytes" not in silent_events


def test_barge_in_interrupts_asr_stage_and_edge_tts_mid_multi_sentence(
    monkeypatch: pytest.MonkeyPatch,
    tmp_path: Any,
) -> None:
    model_dir = tmp_path / "whisper-barge"
    model_dir.mkdir()
    (model_dir / "model.bin").write_bytes(b"weights")

    asr_sleep = {"seconds": 0.35}

    class SlowAsrWhisper:
        def __init__(self, *args: Any, **kwargs: Any) -> None:
            pass

        def transcribe(self, audio: Any, **kwargs: Any) -> tuple[Any, dict[str, Any]]:
            time.sleep(asr_sleep["seconds"])
            return iter([SimpleNamespace(text="慢速识别完成")]), {}

    stream_closed_flags: list[bool] = []

    class SlowEdgeCommunicate:
        def __init__(self, text: str, voice: str = "", **kwargs: Any) -> None:
            self.text = text

        async def stream(self) -> AsyncIterator[dict[str, Any]]:
            try:
                yield {"type": "audio", "data": b"MP3-A-" + self.text.encode("utf-8")}
                await asyncio.sleep(0.05)
                yield {"type": "audio", "data": b"MP3-B"}
                await asyncio.sleep(0.05)
                yield {"type": "audio", "data": b"MP3-C"}
            finally:
                stream_closed_flags.append(True)

    fake_numpy = importlib.import_module("numpy")
    monkeypatch.setitem(sys.modules, "numpy", fake_numpy)
    monkeypatch.setitem(
        sys.modules,
        "faster_whisper",
        SimpleNamespace(WhisperModel=SlowAsrWhisper),
    )
    monkeypatch.setitem(
        sys.modules,
        "edge_tts",
        SimpleNamespace(
            Communicate=SlowEdgeCommunicate,
            exceptions=SimpleNamespace(),
        ),
    )
    monkeypatch.setattr(settings, "voice_enabled", True)
    monkeypatch.setattr(settings, "voice_asr_provider", "auto")
    monkeypatch.setattr(settings, "voice_tts_provider", "auto")
    monkeypatch.setattr(settings, "voice_asr_local_dir", str(model_dir))
    # Clear cached model on singleton router if needed
    asr_instance = voice_router.resolve_asr("faster-whisper")
    if isinstance(asr_instance, FasterWhisperAsrProvider):
        asr_instance.reset_model()

    client = TestClient(app_main.app)

    # 1) Barge-in during ASR stage
    with client.websocket_connect("/v1/voice/ws", headers=_ws_headers()) as ws:
        turn_asr_cancel = "barge-asr-001"
        ws.send_json(
            {"type": "start_turn", "turnId": turn_asr_cancel, "provider": "mock"}
        )
        ws.send_bytes(_pcm_samples([400, -400] * 80))
        t0 = time.perf_counter()
        ws.send_json({"type": "end_utterance", "turnId": turn_asr_cancel})
        time.sleep(0.03)
        ws.send_json(
            {"type": "barge_in", "turnId": turn_asr_cancel, "reason": "user_speech"}
        )

        asr_cancel_events: list[str] = []
        while True:
            kind, payload = _receive_event(ws)
            if kind == "bytes":
                asr_cancel_events.append("bytes")
                continue
            asr_cancel_events.append(payload["type"])
            if payload["type"] == "interrupted":
                assert payload["turnId"] == turn_asr_cancel
                break
            if payload["type"] in {"asr_final", "done", "tts_end"}:
                pytest.fail(f"ASR 阶段被打断后不应收到 {payload['type']}")

        elapsed = time.perf_counter() - t0
        assert elapsed < 0.25
        assert asr_cancel_events == ["interrupted"]

    # 2) Barge-in mid-Edge-TTS multi-sentence playback
    asr_sleep["seconds"] = 0.005

    async def _multi_sentence_stream(
        req: Any, cancel_event: asyncio.Event | None = None
    ) -> AsyncIterator[tuple[str, dict[str, Any]]]:
        for tok in ["第一句正在播放。", "第二句不应该开始。", "第三句也不应该。"]:
            if cancel_event is not None and cancel_event.is_set():
                yield "interrupted", {"reason": "barge_in"}
                return
            yield "token", {"text": tok}
        yield "done", {
            "provider": "mock",
            "model": "mock-v1",
            "reply": "第一句正在播放。第二句不应该开始。第三句也不应该。",
            "tool_calls": [],
            "side_effects": [],
            "pending_confirmations": [],
        }

    monkeypatch.setattr(app_main, "stream_chat_voice", _multi_sentence_stream)

    with client.websocket_connect("/v1/voice/ws", headers=_ws_headers()) as ws:
        turn_tts_cancel = "barge-tts-002"
        ws.send_json(
            {"type": "start_turn", "turnId": turn_tts_cancel, "provider": "mock"}
        )
        ws.send_bytes(_pcm_samples([400, -400] * 80))
        ws.send_json({"type": "end_utterance", "turnId": turn_tts_cancel})

        seen_segments: list[int] = []
        seen_types: list[str] = []
        barge_sent = False

        while True:
            kind, payload = _receive_event(ws)
            if kind == "bytes":
                seen_types.append("bytes")
                if not barge_sent:
                    ws.send_json(
                        {
                            "type": "barge_in",
                            "turnId": turn_tts_cancel,
                            "reason": "user_speech",
                        }
                    )
                    barge_sent = True
                continue

            msg_type = payload["type"]
            seen_types.append(msg_type)
            if msg_type == "tts_segment":
                seen_segments.append(payload["segmentIndex"])
            elif msg_type == "interrupted":
                assert payload["turnId"] == turn_tts_cancel
                break
            elif msg_type in {"tts_end", "done"}:
                pytest.fail(f"TTS 打断后不应发出 {msg_type}")

        assert barge_sent is True
        assert seen_segments == [0]
        assert "interrupted" in seen_types
        assert "tts_end" not in seen_types
        assert "done" not in seen_types
        assert len(stream_closed_flags) >= 1

        # Subsequent ping still succeeds cleanly
        ws.send_json({"type": "ping"})
        kind, pong = _receive_event(ws)
        assert kind == "json" and pong == {"type": "pong"}


def test_real_engine_failure_does_not_affect_m1_chat_stream(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(settings, "voice_enabled", True)
    monkeypatch.setattr(settings, "voice_asr_local_dir", "Z:/non-existent-dir")
    monkeypatch.setitem(sys.modules, "faster_whisper", None)
    monkeypatch.setitem(sys.modules, "edge_tts", None)

    client = TestClient(app_main.app)

    # Regular SSE
    resp_plain = client.post(
        "/v1/chat/stream",
        headers=_ws_headers(),
        json={
            "user_id": 1,
            "username": "admin",
            "user_role": "ADMIN",
            "provider": "mock",
            "messages": [{"role": "user", "content": "现在几点了？"}],
        },
    )
    assert resp_plain.status_code == 200
    names_plain = [name for name, _ in _parse_sse_events(resp_plain.text)]
    assert names_plain[0] == "meta"
    assert names_plain[1] == "tool"
    assert names_plain[-1] == "done"

    # Sensitive confirmation SSE
    resp_sensitive = client.post(
        "/v1/chat/stream",
        headers=_ws_headers(),
        json={
            "user_id": 1,
            "username": "admin",
            "user_role": "ADMIN",
            "provider": "mock",
            "messages": [{"role": "user", "content": "帮我开门"}],
        },
    )
    assert resp_sensitive.status_code == 200
    events_sensitive = _parse_sse_events(resp_sensitive.text)
    names_sensitive = [name for name, _ in events_sensitive]
    assert names_sensitive[:3] == ["meta", "tool", "confirmation"]
    assert names_sensitive[-1] == "done"


def test_faster_whisper_external_task_cancel_while_waiting_lock_no_deadlock(
    monkeypatch: pytest.MonkeyPatch,
    tmp_path: Any,
) -> None:
    model_dir = tmp_path / "whisper-lock-leak"
    model_dir.mkdir()
    (model_dir / "model.bin").write_bytes(b"weights")

    started_first = threading.Event()
    release_first = threading.Event()
    call_counter = {"count": 0}

    class BlockingOnceWhisper:
        def __init__(self, *args: Any, **kwargs: Any) -> None:
            pass

        def transcribe(self, audio: Any, **kwargs: Any) -> tuple[Any, dict[str, Any]]:
            call_counter["count"] += 1
            idx = call_counter["count"]
            if idx == 1:
                started_first.set()
                assert release_first.wait(timeout=2.0)
            return iter([SimpleNamespace(text=f"第{idx}次识别")]), {}

    fake_numpy = importlib.import_module("numpy")
    monkeypatch.setitem(sys.modules, "numpy", fake_numpy)
    monkeypatch.setitem(
        sys.modules,
        "faster_whisper",
        SimpleNamespace(WhisperModel=BlockingOnceWhisper),
    )
    monkeypatch.setattr(settings, "voice_enabled", True)
    monkeypatch.setattr(settings, "voice_asr_local_dir", str(model_dir))

    provider = FasterWhisperAsrProvider()
    pcm = _pcm_samples([300, -300])

    async def _run() -> tuple[str, str, bool]:
        # Task 1 acquires the loop lock and blocks inside worker thread
        task1 = asyncio.create_task(provider.transcribe(pcm))
        await asyncio.to_thread(started_first.wait, 2.0)

        # Task 2 waits on the exact same asyncio.Lock with a non-None cancel_event
        cancel_ev2 = asyncio.Event()
        task2 = asyncio.create_task(
            provider.transcribe(pcm, cancel_event=cancel_ev2)
        )
        await asyncio.sleep(0.02)

        # External hard cancel on task2 (simulating WebSocketDisconnect / active_task.cancel)
        task2.cancel()
        with pytest.raises(asyncio.CancelledError):
            await task2

        # Release task1 and verify task3 acquires the lock cleanly without deadlock
        release_first.set()
        res1 = await asyncio.wait_for(task1, timeout=1.0)
        res3 = await asyncio.wait_for(provider.transcribe(pcm), timeout=1.0)
        is_still_locked = provider._get_loop_lock().locked()
        return res1, res3, is_still_locked

    res1, res3, is_still_locked = asyncio.run(_run())
    assert res1 == "第1次识别"
    assert res3 == "第2次识别"
    assert is_still_locked is False
