import asyncio
import json
from typing import Any, AsyncIterator

import httpx
import pytest
from fastapi.testclient import TestClient

from app.config import settings
from app.main import app
from app.models.schemas import (
    ChatMessage,
    ChatRequest,
    ModelCapabilities,
    RuntimeProviderConfig,
)
from app.orchestrator import run_chat, stream_chat, stream_chat_voice
from app.providers import openai_compat as openai_compat_mod
from app.providers.base import ModelProvider, ProviderResult
from app.providers.openai_compat import OpenAICompatProvider
from app.providers.router import ModelRouter, model_router


def _headers() -> dict[str, str]:
    if settings.ai_internal_token:
        return {"X-Internal-Token": settings.ai_internal_token}
    return {}


_REAL_ASYNC_CLIENT = httpx.AsyncClient


def _patch_httpx_transport(monkeypatch: Any, transport: httpx.AsyncBaseTransport) -> None:
    def _client_factory(*args: Any, **kwargs: Any) -> httpx.AsyncClient:
        kwargs["transport"] = transport
        return _REAL_ASYNC_CLIENT(*args, **kwargs)

    monkeypatch.setattr(openai_compat_mod.httpx, "AsyncClient", _client_factory)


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


def test_scene_key_routing_and_explainable_route_reason(monkeypatch: Any) -> None:
    router = ModelRouter()
    # Configure both deepseek and openai on this local router instance
    monkeypatch.setattr(router._providers["deepseek"], "api_key", "sk-ds-test")
    monkeypatch.setattr(router._providers["openai"], "api_key", "sk-oa-test")

    for scene_key, expected_primary, expected_fallback in [
        ("complex_reasoning", "deepseek", "openai"),
        ("coding", "deepseek", "openai"),
        ("planning", "deepseek", "openai"),
        ("voice", "openai", "deepseek"),
        ("chat_default", "deepseek", "openai"),
    ]:
        req = ChatRequest(
            user_id=1,
            username="admin",
            scene_key=scene_key,
            messages=[ChatMessage(role="user", content="测试路由")],
        )
        primary, fallback, reason = router.resolve_plan(req)
        assert primary.name == expected_primary
        assert fallback is not None and fallback.name == expected_fallback
        assert scene_key in reason
        assert primary.default_model in reason

    # Explicit runtime provider_config + fallback_provider_config preserves scene_key & models in route_reason
    explicit_req = ChatRequest(
        user_id=1,
        username="admin",
        scene_key="coding",
        messages=[ChatMessage(role="user", content="写个排序")],
        provider_config=RuntimeProviderConfig(
            provider_code="deepseek",
            base_url="https://api.deepseek.com",
            api_key="sk-primary",
            model_name="deepseek-reasoner",
        ),
        fallback_provider_config=RuntimeProviderConfig(
            provider_code="openai",
            base_url="https://api.openai.com/v1",
            api_key="sk-backup",
            model_name="gpt-4o-mini",
        ),
    )
    primary, fallback, reason = router.resolve_plan(explicit_req)
    assert primary.name == "deepseek"
    assert fallback is not None and fallback.name == "openai"
    assert "coding" in reason
    assert "deepseek-reasoner" in reason
    assert "gpt-4o-mini" in reason


def test_require_tools_capability_enforcement_and_fallback_filtering(
    monkeypatch: Any,
) -> None:
    router = ModelRouter()

    # 1) Explicit provider_config without tools is rejected when require_tools=True
    bad_req = ChatRequest(
        user_id=1,
        username="admin",
        require_tools=True,
        messages=[ChatMessage(role="user", content="查天气")],
        provider_config=RuntimeProviderConfig(
            provider_code="openai_compat",
            base_url="http://127.0.0.1:1234/v1",
            api_key="",
            model_name="no-tools-model",
            require_api_key=False,
            capabilities=ModelCapabilities(tools=False),
        ),
    )
    with pytest.raises(ValueError, match="工具调用"):
        router.resolve_plan(bad_req)

    # HTTP /v1/chat also rejects it cleanly (502 wrapper)
    client = TestClient(app)
    resp = client.post(
        "/v1/chat",
        headers=_headers(),
        json=bad_req.model_dump(),
    )
    assert resp.status_code == 502
    assert "工具调用" in resp.json()["detail"]

    # 2) Auto routing skips primary without tools and selects capable candidate
    monkeypatch.setattr(router._providers["deepseek"], "api_key", "sk-ds")
    monkeypatch.setattr(
        router._providers["deepseek"],
        "capabilities",
        ModelCapabilities(tools=False),
    )
    monkeypatch.setattr(router._providers["openai"], "api_key", "sk-oa")
    monkeypatch.setattr(
        router._providers["openai"],
        "capabilities",
        ModelCapabilities(tools=True),
    )
    auto_req = ChatRequest(
        user_id=1,
        username="admin",
        scene_key="coding",
        require_tools=True,
        messages=[ChatMessage(role="user", content="现在几点")],
    )
    primary, _, _ = router.resolve_plan(auto_req)
    assert primary.name == "openai"

    # 3) Fallback without tools is filtered out when require_tools=True, so primary failure raises immediately
    monkeypatch.setattr(
        model_router,
        "resolve_plan",
        ModelRouter().resolve_plan,
    )

    def handler_503(request: httpx.Request) -> httpx.Response:
        return httpx.Response(503, json={"error": "primary unavailable"})

    _patch_httpx_transport(monkeypatch, httpx.MockTransport(handler_503))
    req_with_no_tools_fb = ChatRequest(
        user_id=1,
        username="admin",
        require_tools=True,
        messages=[ChatMessage(role="user", content="现在几点")],
        provider_config=RuntimeProviderConfig(
            provider_code="deepseek",
            base_url="https://primary.local/v1",
            api_key="sk-p",
            model_name="primary-model",
            capabilities=ModelCapabilities(tools=True),
        ),
        fallback_provider_config=RuntimeProviderConfig(
            provider_code="openai",
            base_url="https://fallback.local/v1",
            api_key="sk-f",
            model_name="fallback-no-tools",
            capabilities=ModelCapabilities(tools=False),
        ),
    )
    _, fb, reason = model_router.resolve_plan(req_with_no_tools_fb)
    assert fb is None
    assert "跳过" in reason

    with pytest.raises(RuntimeError, match="503"):
        asyncio.run(run_chat(req_with_no_tools_fb))


def test_bounded_single_fallback_on_503_and_timeout_for_chat_and_sse(
    monkeypatch: Any,
) -> None:
    calls: list[tuple[str, str]] = []

    def handler(request: httpx.Request) -> httpx.Response:
        body = json.loads(request.content.decode("utf-8"))
        host = request.url.host
        calls.append((host, body["model"]))
        if host == "primary.local":
            return httpx.Response(503, json={"error": "service unavailable"})
        return httpx.Response(
            200,
            json={
                "choices": [
                    {"message": {"role": "assistant", "content": "备用模型成功接管回答。"}}
                ],
                "usage": {"prompt_tokens": 12, "completion_tokens": 11, "total_tokens": 23},
            },
        )

    _patch_httpx_transport(monkeypatch, httpx.MockTransport(handler))
    client = TestClient(app)

    payload = {
        "user_id": 1,
        "username": "admin",
        "scene_key": "complex_reasoning",
        "messages": [{"role": "user", "content": "解释量子纠缠"}],
        "provider_config": {
            "provider_code": "deepseek",
            "base_url": "https://primary.local/v1",
            "api_key": "sk-p",
            "model_name": "deepseek-reasoner",
        },
        "fallback_provider_config": {
            "provider_code": "openai",
            "base_url": "https://backup.local/v1",
            "api_key": "sk-b",
            "model_name": "gpt-4o-mini",
        },
    }

    # 1) /v1/chat bounded fallback
    resp = client.post("/v1/chat", headers=_headers(), json=payload)
    assert resp.status_code == 200
    data = resp.json()
    assert data["provider"] == "openai"
    assert data["model"] == "gpt-4o-mini"
    assert data["fallback_used"] is True
    assert "complex_reasoning" in data["route_reason"]
    assert "受限降级" in data["route_reason"]
    assert data["latency_ms"] >= 0
    assert data["reply"] == "备用模型成功接管回答。"
    # OpenAICompatProvider(max_retries=1) performs 1 logic cycle (2 HTTP attempts) on primary, then 1 on backup
    primary_calls = [c for c in calls if c[0] == "primary.local"]
    backup_calls = [c for c in calls if c[0] == "backup.local"]
    assert len(primary_calls) == 2
    assert len(backup_calls) == 1
    assert backup_calls[0][1] == "gpt-4o-mini"

    # 2) /v1/chat/stream SSE bounded fallback on primary timeout
    calls.clear()

    def handler_timeout(request: httpx.Request) -> httpx.Response:
        body = json.loads(request.content.decode("utf-8"))
        host = request.url.host
        calls.append((host, body["model"]))
        if host == "primary.local":
            raise httpx.ReadTimeout("read timeout", request=request)
        return httpx.Response(
            200,
            json={
                "choices": [
                    {"message": {"role": "assistant", "content": "流式降级响应完成。"}}
                ],
                "usage": {"prompt_tokens": 10, "completion_tokens": 9, "total_tokens": 19},
            },
        )

    _patch_httpx_transport(monkeypatch, httpx.MockTransport(handler_timeout))
    stream_resp = client.post("/v1/chat/stream", headers=_headers(), json=payload)
    assert stream_resp.status_code == 200
    events = _parse_sse_events(stream_resp.text)
    names = [name for name, _ in events]
    assert names[0] == "meta"
    assert names[-1] == "done"
    assert all(name == "token" for name in names[1:-1])
    assert events[0][1] == {"provider": "openai", "model": "gpt-4o-mini"}
    done_payload = events[-1][1]
    assert done_payload["provider"] == "openai"
    assert done_payload["model"] == "gpt-4o-mini"
    assert done_payload["fallback_used"] is True
    assert "受限降级" in done_payload["route_reason"]
    assert done_payload["reply"] == "流式降级响应完成。"
    assert len([c for c in calls if c[0] == "primary.local"]) == 2
    assert len([c for c in calls if c[0] == "backup.local"]) == 1


def test_both_primary_and_fallback_fail_raises_immediately_without_loop(
    monkeypatch: Any,
) -> None:
    attempts: dict[str, int] = {"primary": 0, "backup": 0}

    class FailingProvider(ModelProvider):
        def __init__(self, label: str, model: str) -> None:
            self.name = label
            self.default_model = model
            self.capabilities = ModelCapabilities(tools=True, streaming=True)

        def is_configured(self) -> bool:
            return True

        async def complete(
            self,
            messages: list[dict[str, Any]],
            tools: list[dict[str, Any]] | None = None,
            model: str | None = None,
        ) -> ProviderResult:
            attempts[self.name] += 1
            raise RuntimeError(f"{self.name} 503")

        async def stream_text(
            self,
            messages: list[dict[str, Any]],
            model: str | None = None,
        ) -> AsyncIterator[str]:
            if False:
                yield ""

    primary = FailingProvider("primary", "m1")
    backup = FailingProvider("backup", "m2")
    monkeypatch.setattr(
        model_router,
        "resolve_plan",
        lambda req: (primary, backup, "测试双失败路由"),
    )

    req = ChatRequest(
        user_id=1,
        username="admin",
        messages=[ChatMessage(role="user", content="hello")],
    )

    with pytest.raises(RuntimeError, match="backup 503"):
        asyncio.run(run_chat(req))
    assert attempts == {"primary": 1, "backup": 1}

    attempts["primary"] = 0
    attempts["backup"] = 0

    async def _drain_stream() -> None:
        async for _ in stream_chat(req):
            pass

    with pytest.raises(RuntimeError, match="backup 503"):
        asyncio.run(_drain_stream())
    assert attempts == {"primary": 1, "backup": 1}


def test_no_fallback_after_token_emitted_or_user_cancelled(monkeypatch: Any) -> None:
    calls: dict[str, int] = {"primary_stream": 0, "backup": 0}

    class PartialStreamPrimary(ModelProvider):
        name = "primary"
        default_model = "p1"
        capabilities = ModelCapabilities(tools=True, streaming=True)

        def is_configured(self) -> bool:
            return True

        async def complete(
            self,
            messages: list[dict[str, Any]],
            tools: list[dict[str, Any]] | None = None,
            model: str | None = None,
        ) -> ProviderResult:
            return ProviderResult(
                content="",
                tool_calls=[
                    {
                        "id": "c1",
                        "type": "function",
                        "function": {"name": "get_current_time", "arguments": "{}"},
                    }
                ],
                prompt_tokens=10,
                completion_tokens=5,
                total_tokens=15,
            )

        async def stream_text(
            self,
            messages: list[dict[str, Any]],
            model: str | None = None,
        ) -> AsyncIterator[str]:
            calls["primary_stream"] += 1
            yield "已经输出首段文本"
            raise RuntimeError("mid-stream disconnect")

    class BackupProvider(ModelProvider):
        name = "backup"
        default_model = "b1"
        capabilities = ModelCapabilities(tools=True, streaming=True)

        def is_configured(self) -> bool:
            return True

        async def complete(
            self,
            messages: list[dict[str, Any]],
            tools: list[dict[str, Any]] | None = None,
            model: str | None = None,
        ) -> ProviderResult:
            calls["backup"] += 1
            return ProviderResult(content="不应触发", prompt_tokens=1, completion_tokens=1, total_tokens=2)

        async def stream_text(
            self,
            messages: list[dict[str, Any]],
            model: str | None = None,
        ) -> AsyncIterator[str]:
            calls["backup"] += 1
            yield "不应触发"

    monkeypatch.setattr(
        model_router,
        "resolve_plan",
        lambda req: (PartialStreamPrimary(), BackupProvider(), "测试已吐字不降级"),
    )
    req = ChatRequest(
        user_id=1,
        username="admin",
        messages=[ChatMessage(role="user", content="现在几点")],
    )

    async def _run_partial() -> list[tuple[str, Any]]:
        collected: list[tuple[str, Any]] = []
        async for ev in stream_chat_voice(req):
            collected.append(ev)
        return collected

    with pytest.raises(RuntimeError, match="mid-stream disconnect"):
        asyncio.run(_run_partial())
    assert calls["primary_stream"] == 1
    assert calls["backup"] == 0

    # Cancelled voice turn must yield interrupted without invoking backup
    class CancelTriggerPrimary(ModelProvider):
        name = "primary"
        default_model = "p1"
        capabilities = ModelCapabilities(tools=True, streaming=True)

        def __init__(self, ev: asyncio.Event) -> None:
            self.ev = ev

        def is_configured(self) -> bool:
            return True

        async def complete(
            self,
            messages: list[dict[str, Any]],
            tools: list[dict[str, Any]] | None = None,
            model: str | None = None,
        ) -> ProviderResult:
            self.ev.set()
            raise RuntimeError("cancelled during call")

        async def stream_text(
            self,
            messages: list[dict[str, Any]],
            model: str | None = None,
        ) -> AsyncIterator[str]:
            if False:
                yield ""

    cancel_ev = asyncio.Event()
    monkeypatch.setattr(
        model_router,
        "resolve_plan",
        lambda req: (CancelTriggerPrimary(cancel_ev), BackupProvider(), "测试取消不降级"),
    )

    async def _run_cancel() -> list[tuple[str, Any]]:
        out: list[tuple[str, Any]] = []
        async for ev in stream_chat_voice(req, cancel_event=cancel_ev):
            out.append(ev)
        return out

    events = asyncio.run(_run_cancel())
    assert events == [("interrupted", {"cancelled": True})]
    assert calls["backup"] == 0


def test_stream_final_usage_extraction_and_deterministic_fallback(
    monkeypatch: Any,
) -> None:
    captured_stream_payloads: list[dict[str, Any]] = []

    # 1) Direct OpenAICompatProvider.stream_text parses final usage chunk & omits stream_options
    def handler_stream_with_usage(request: httpx.Request) -> httpx.Response:
        body = json.loads(request.content.decode("utf-8"))
        if body.get("stream"):
            captured_stream_payloads.append(body)
            sse_body = (
                'data: {"choices":[{"delta":{"content":"第一段"}}]}\n\n'
                'data: {"choices":[{"delta":{"content":"第二段"}}]}\n\n'
                'data: {"choices":[],"usage":{"prompt_tokens":33,"completion_tokens":18,"total_tokens":51}}\n\n'
                "data: [DONE]\n\n"
            )
            return httpx.Response(
                200,
                content=sse_body.encode("utf-8"),
                headers={"content-type": "text/event-stream"},
            )
        return httpx.Response(
            200,
            json={
                "choices": [
                    {
                        "message": {
                            "role": "assistant",
                            "content": "",
                            "tool_calls": [
                                {
                                    "id": "call_time",
                                    "type": "function",
                                    "function": {
                                        "name": "get_current_time",
                                        "arguments": "{}",
                                    },
                                }
                            ],
                        }
                    }
                ],
                "usage": {"prompt_tokens": 20, "completion_tokens": 10, "total_tokens": 30},
            },
        )

    _patch_httpx_transport(monkeypatch, httpx.MockTransport(handler_stream_with_usage))

    async def _check_direct_stream() -> None:
        provider = OpenAICompatProvider(
            name="custom_compat",
            api_key="sk-test",
            base_url="https://compat.local/v1",
            default_model="custom-model",
        )
        usage_out: dict[str, int] = {}
        chunks = [
            c
            async for c in provider.stream_text(
                messages=[{"role": "user", "content": "hi"}],
                usage_out=usage_out,
            )
        ]
        assert "".join(chunks) == "第一段第二段"
        assert usage_out == {
            "prompt_tokens": 33,
            "completion_tokens": 18,
            "total_tokens": 51,
        }
        assert "stream_options" not in captured_stream_payloads[0]

    asyncio.run(_check_direct_stream())

    # 2) End-to-end /v1/chat/stream accumulates final SSE chunk usage
    client = TestClient(app)
    resp_with_usage = client.post(
        "/v1/chat/stream",
        headers=_headers(),
        json={
            "user_id": 1,
            "username": "admin",
            "messages": [{"role": "user", "content": "几点了"}],
            "provider_config": {
                "provider_code": "openai_compat",
                "base_url": "https://compat.local/v1",
                "api_key": "sk-test",
                "model_name": "custom-model",
            },
        },
    )
    assert resp_with_usage.status_code == 200
    events_u = _parse_sse_events(resp_with_usage.text)
    done_u = events_u[-1][1]
    assert done_u["reply"] == "第一段第二段"
    # 3 tool rounds * (20, 10, 30) + final stream (33, 18, 51) = (93, 48, 141)
    assert done_u["usage"] == {
        "prompt_tokens": 93,
        "completion_tokens": 48,
        "total_tokens": 141,
    }

    # 3) Stream without any usage returned falls back deterministically so completion_tokens > 0
    def handler_stream_no_usage(request: httpx.Request) -> httpx.Response:
        body = json.loads(request.content.decode("utf-8"))
        if body.get("stream"):
            sse_body = (
                'data: {"choices":[{"delta":{"content":"兜底统计"}}]}\n\n'
                'data: {"choices":[{"delta":{"content":"文本长度"}}]}\n\n'
                "data: [DONE]\n\n"
            )
            return httpx.Response(
                200,
                content=sse_body.encode("utf-8"),
                headers={"content-type": "text/event-stream"},
            )
        return httpx.Response(
            200,
            json={
                "choices": [
                    {
                        "message": {
                            "role": "assistant",
                            "content": "",
                            "tool_calls": [
                                {
                                    "id": "call_time",
                                    "type": "function",
                                    "function": {
                                        "name": "get_current_time",
                                        "arguments": "{}",
                                    },
                                }
                            ],
                        }
                    }
                ]
            },
        )

    _patch_httpx_transport(monkeypatch, httpx.MockTransport(handler_stream_no_usage))
    resp_no_usage = client.post(
        "/v1/chat/stream",
        headers=_headers(),
        json={
            "user_id": 1,
            "username": "admin",
            "messages": [{"role": "user", "content": "几点了"}],
            "provider_config": {
                "provider_code": "openai_compat",
                "base_url": "https://compat.local/v1",
                "api_key": "sk-test",
                "model_name": "custom-model",
            },
        },
    )
    assert resp_no_usage.status_code == 200
    events_nu = _parse_sse_events(resp_no_usage.text)
    done_nu = events_nu[-1][1]
    assert done_nu["reply"] == "兜底统计文本长度"
    assert done_nu["usage"]["completion_tokens"] == max(1, len("兜底统计文本长度") // 2)
    assert done_nu["usage"]["completion_tokens"] > 0
    assert done_nu["usage"]["total_tokens"] >= done_nu["usage"]["completion_tokens"]


def test_voice_ws_respects_scene_route_max_retries_and_require_tools(
    monkeypatch: Any,
) -> None:
    from app.main import _build_voice_chat_request

    built_req = _build_voice_chat_request(
        {
            "user_id": 7,
            "username": "alice",
            "user_role": "MEMBER",
            "conversationId": 12,
            "scene_key": "voice",
            "max_retries": 2,
            "require_tools": True,
            "route_reason": "命中场景路由[voice] 主模型=openai/gpt-4o-mini",
            "provider_config": {
                "provider_code": "openai_compat",
                "base_url": "https://compat.local/v1",
                "api_key": "sk-voice-1",
                "model_name": "gpt-4o-mini",
                "capabilities": {"streaming": True, "tools": True},
            },
            "fallback_provider_config": {
                "provider_code": "deepseek",
                "base_url": "https://api.deepseek.com",
                "api_key": "sk-voice-2",
                "model_name": "deepseek-chat",
                "capabilities": {"streaming": True, "tools": False},
            },
        },
        "明天天气如何",
    )
    assert built_req.scene_key == "voice"
    assert built_req.max_retries == 2
    assert built_req.require_tools is True

    primary, fallback, reason = ModelRouter().resolve_plan(built_req)
    assert isinstance(primary, OpenAICompatProvider)
    assert primary.max_retries == 2
    assert fallback is None
    assert "不支持工具调用" in reason

    # End-to-end WebSocket turn propagates runtime voice route metadata into done payload
    monkeypatch.setenv("AI_INTERNAL_TOKEN", settings.ai_internal_token)
    client = TestClient(app)
    with client.websocket_connect("/v1/voice/ws", headers=_headers()) as ws:
        ws.send_json(
            {
                "type": "start_turn",
                "turnId": "t-route-1",
                "user_id": 7,
                "username": "alice",
                "scene_key": "voice",
                "max_retries": 2,
                "require_tools": True,
                "asr_provider": "mock",
                "tts_provider": "mock",
                "provider_config": {
                    "provider_code": "mock",
                    "base_url": "",
                    "api_key": "",
                    "model_name": "jarvis-mock",
                    "require_api_key": False,
                    "capabilities": {"streaming": True, "tools": True},
                },
            }
        )
        ws.send_bytes(b"\x00\x01" * 1600)
        ws.send_json({"type": "end_utterance", "turnId": "t-route-1"})

        done_data = None
        while True:
            msg = ws.receive()
            if "text" in msg and msg["text"]:
                payload = json.loads(msg["text"])
                if payload.get("type") == "done":
                    done_data = payload["data"]
                    break
                if payload.get("type") == "error":
                    raise AssertionError(f"Unexpected WS error: {payload}")
        assert done_data is not None
        assert "voice" in done_data["route_reason"]
        assert done_data["fallback_used"] is False
        assert done_data["usage"]["total_tokens"] > 0
