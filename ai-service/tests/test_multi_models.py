import asyncio
import json
from typing import Any

import httpx
from fastapi.testclient import TestClient

from app.config import settings
from app.main import app
from app.models.schemas import ChatMessage, ChatRequest, ModelCapabilities, RuntimeProviderConfig
from app.providers import openai_compat as openai_compat_mod
from app.providers.openai_compat import OpenAICompatProvider
from app.providers.router import model_router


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


def test_provider_info_capabilities_and_defaults() -> None:
    client = TestClient(app)
    resp = client.get("/v1/providers", headers=_headers())
    assert resp.status_code == 200
    items = resp.json()
    assert len(items) >= 4
    by_name = {item["name"]: item for item in items}
    assert "mock" in by_name
    assert "deepseek" in by_name
    assert by_name["mock"]["enabled"] is True
    assert isinstance(by_name["mock"]["priority"], int)
    caps = by_name["mock"]["capabilities"]
    assert caps["streaming"] is True
    assert caps["tools"] is True
    assert caps["max_context_tokens"] == 64000


def test_openai_compat_usage_temperature_max_tokens_and_tools_isolation(
    monkeypatch: Any,
) -> None:
    captured_payloads: list[dict[str, Any]] = []

    def handler(request: httpx.Request) -> httpx.Response:
        body = json.loads(request.content.decode("utf-8"))
        captured_payloads.append(body)
        return httpx.Response(
            200,
            json={
                "id": "chatcmpl-1",
                "choices": [
                    {
                        "index": 0,
                        "message": {"role": "assistant", "content": "测试回复成功"},
                        "finish_reason": "stop",
                    }
                ],
                "usage": {
                    "prompt_tokens": 21,
                    "completion_tokens": 9,
                    "total_tokens": 30,
                },
            },
        )

    _patch_httpx_transport(monkeypatch, httpx.MockTransport(handler))

    async def _run() -> None:
        provider_with_tools = OpenAICompatProvider(
            name="openai_compat",
            api_key="sk-test-key-123",
            base_url="https://mock.llm.local/v1",
            default_model="gpt-test",
            temperature=0.35,
            max_tokens=512,
            capabilities=ModelCapabilities(tools=True),
        )
        res = await provider_with_tools.complete(
            messages=[{"role": "user", "content": "hello"}],
            tools=[{"type": "function", "function": {"name": "ping", "parameters": {}}}],
        )
        assert res.content == "测试回复成功"
        assert res.prompt_tokens == 21
        assert res.completion_tokens == 9
        assert res.total_tokens == 30
        assert captured_payloads[0]["temperature"] == 0.35
        assert captured_payloads[0]["max_tokens"] == 512
        assert "tools" in captured_payloads[0]
        assert captured_payloads[0]["tool_choice"] == "auto"

        provider_no_tools = OpenAICompatProvider(
            name="openai_compat",
            api_key="sk-test-key-123",
            base_url="https://mock.llm.local/v1",
            default_model="no-tools-model",
            capabilities=ModelCapabilities(tools=False),
        )
        await provider_no_tools.complete(
            messages=[{"role": "user", "content": "hello"}],
            tools=[{"type": "function", "function": {"name": "ping", "parameters": {}}}],
            temperature=0.9,
            max_tokens=256,
        )
        assert "tools" not in captured_payloads[1]
        assert "tool_choice" not in captured_payloads[1]
        assert captured_payloads[1]["temperature"] == 0.9
        assert captured_payloads[1]["max_tokens"] == 256

    asyncio.run(_run())


def test_openai_compat_401_chinese_error_and_secret_redaction(
    monkeypatch: Any,
) -> None:
    secret_key = "sk-super-secret-token-do-not-leak-987654"
    call_count = 0

    def handler(request: httpx.Request) -> httpx.Response:
        nonlocal call_count
        call_count += 1
        if request.headers.get("authorization") == f"Bearer {secret_key}" and call_count == 1:
            return httpx.Response(
                401,
                json={"error": {"message": f"Invalid API key: {secret_key}"}},
            )
        return httpx.Response(
            400,
            json={"error": {"message": f"Bad request for key {secret_key}"}},
        )

    _patch_httpx_transport(monkeypatch, httpx.MockTransport(handler))

    async def _run() -> None:
        provider = OpenAICompatProvider(
            name="openai_compat",
            api_key=secret_key,
            base_url="https://mock.llm.local/v1",
            default_model="gpt-test",
            max_retries=2,
        )
        try:
            await provider.complete(messages=[{"role": "user", "content": "hi"}])
            raise AssertionError("Expected RuntimeError on 401")
        except RuntimeError as exc:
            msg = str(exc)
            assert msg == "模型 API 鉴权失败，请检查 API Key"
            assert secret_key not in msg
            assert call_count == 1  # 401 must not retry

        try:
            await provider.complete(messages=[{"role": "user", "content": "hi"}])
            raise AssertionError("Expected RuntimeError on 400")
        except RuntimeError as exc:
            msg = str(exc)
            assert "400" in msg
            assert secret_key not in msg
            assert "***" in msg

    asyncio.run(_run())


def test_openai_compat_5xx_retry_success_and_exhaustion(monkeypatch: Any) -> None:
    attempts_a = 0

    def handler_recover(request: httpx.Request) -> httpx.Response:
        nonlocal attempts_a
        attempts_a += 1
        if attempts_a == 1:
            return httpx.Response(502, json={"error": "bad gateway"})
        return httpx.Response(
            200,
            json={
                "choices": [{"message": {"role": "assistant", "content": "重试后成功"}}],
                "usage": {"prompt_tokens": 5, "completion_tokens": 4, "total_tokens": 9},
            },
        )

    _patch_httpx_transport(monkeypatch, httpx.MockTransport(handler_recover))

    async def _run_recover() -> None:
        provider = OpenAICompatProvider(
            name="openai_compat",
            api_key="sk-retry-ok",
            base_url="https://mock.llm.local/v1",
            default_model="gpt-test",
            max_retries=1,
        )
        res = await provider.complete(messages=[{"role": "user", "content": "hi"}])
        assert res.content == "重试后成功"
        assert attempts_a == 2

    asyncio.run(_run_recover())

    attempts_b = 0

    def handler_always_503(request: httpx.Request) -> httpx.Response:
        nonlocal attempts_b
        attempts_b += 1
        return httpx.Response(503, json={"error": "service unavailable"})

    _patch_httpx_transport(monkeypatch, httpx.MockTransport(handler_always_503))

    async def _run_exhaust() -> None:
        provider = OpenAICompatProvider(
            name="openai_compat",
            api_key="sk-retry-fail",
            base_url="https://mock.llm.local/v1",
            default_model="gpt-test",
            max_retries=1,
        )
        try:
            await provider.complete(messages=[{"role": "user", "content": "hi"}])
            raise AssertionError("Expected RuntimeError after exhausting retries")
        except RuntimeError as exc:
            assert "503" in str(exc)
            assert attempts_b == 2  # 1 initial + 1 retry, never infinite

    asyncio.run(_run_exhaust())

    attempts_c = 0

    def handler_timeout(request: httpx.Request) -> httpx.Response:
        nonlocal attempts_c
        attempts_c += 1
        raise httpx.ReadTimeout("timed out", request=request)

    _patch_httpx_transport(monkeypatch, httpx.MockTransport(handler_timeout))

    async def _run_timeout() -> None:
        provider = OpenAICompatProvider(
            name="openai_compat",
            api_key="sk-timeout",
            base_url="https://mock.llm.local/v1",
            default_model="gpt-test",
            max_retries=1,
        )
        try:
            await provider.complete(messages=[{"role": "user", "content": "hi"}])
            raise AssertionError("Expected RuntimeError on timeout")
        except RuntimeError as exc:
            assert "超时" in str(exc)
            assert attempts_c == 2

    asyncio.run(_run_timeout())


def test_models_test_endpoint_auth_and_probes(monkeypatch: Any) -> None:
    client = TestClient(app)

    # 1) Internal token enforcement
    monkeypatch.setattr(settings, "ai_internal_token", "secret-internal-token")
    unauth = client.post(
        "/v1/models/test",
        json={
            "provider_code": "mock",
            "base_url": "",
            "model_name": "jarvis-mock-v1",
        },
    )
    assert unauth.status_code == 401

    auth_headers = {"X-Internal-Token": "secret-internal-token"}

    # 2) Mock probe
    mock_resp = client.post(
        "/v1/models/test",
        headers=auth_headers,
        json={
            "provider_code": "mock",
            "base_url": "",
            "model_name": "jarvis-mock-v1",
        },
    )
    assert mock_resp.status_code == 200
    mock_data = mock_resp.json()
    assert mock_data["ok"] is True
    assert mock_data["provider"] == "mock"
    assert mock_data["model"] == "jarvis-mock-v1"
    assert mock_data["capabilities"]["tools"] is True

    # 3) GET /models -> 200 success
    def handler_models_ok(request: httpx.Request) -> httpx.Response:
        assert request.method == "GET"
        assert str(request.url).endswith("/models")
        return httpx.Response(200, json={"data": [{"id": "deepseek-chat"}]})

    _patch_httpx_transport(monkeypatch, httpx.MockTransport(handler_models_ok))
    ok_resp = client.post(
        "/v1/models/test",
        headers=auth_headers,
        json={
            "provider_code": "deepseek",
            "base_url": "https://api.deepseek.com",
            "api_key": "sk-probe-ok",
            "model_name": "deepseek-chat",
        },
    )
    assert ok_resp.status_code == 200
    assert ok_resp.json()["ok"] is True
    assert "成功" in ok_resp.json()["message"]

    # 4) GET /models -> 404 fallback to minimal POST /chat/completions (max_tokens=4)
    seen_paths: list[str] = []
    probe_bodies: list[dict[str, Any]] = []

    def handler_fallback_probe(request: httpx.Request) -> httpx.Response:
        seen_paths.append(f"{request.method} {request.url.path}")
        if request.method == "GET" and request.url.path.endswith("/models"):
            return httpx.Response(404, json={"detail": "not found"})
        body = json.loads(request.content.decode("utf-8"))
        probe_bodies.append(body)
        return httpx.Response(
            200,
            json={"choices": [{"message": {"role": "assistant", "content": "ok"}}]},
        )

    _patch_httpx_transport(monkeypatch, httpx.MockTransport(handler_fallback_probe))
    fb_resp = client.post(
        "/v1/models/test",
        headers=auth_headers,
        json={
            "provider_code": "openai_compat",
            "base_url": "https://custom.llm.local/v1",
            "api_key": "sk-probe-fb",
            "model_name": "qwen2.5:7b",
        },
    )
    assert fb_resp.status_code == 200
    assert fb_resp.json()["ok"] is True
    assert seen_paths == ["GET /v1/models", "POST /v1/chat/completions"]
    assert probe_bodies[0]["max_tokens"] == 4
    assert probe_bodies[0]["model"] == "qwen2.5:7b"

    # 5) 401 failure returns Chinese message and redacts API key
    secret_key = "sk-do-not-expose-in-test-resp"

    def handler_401(request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            401,
            json={"error": {"message": f"Unauthorized key {secret_key}"}},
        )

    _patch_httpx_transport(monkeypatch, httpx.MockTransport(handler_401))
    fail_401 = client.post(
        "/v1/models/test",
        headers=auth_headers,
        json={
            "provider_code": "openai",
            "base_url": "https://api.openai.com/v1",
            "api_key": secret_key,
            "model_name": "gpt-4o-mini",
        },
    )
    assert fail_401.status_code == 200
    fail_data = fail_401.json()
    assert fail_data["ok"] is False
    assert "鉴权失败" in fail_data["message"]
    assert secret_key not in fail_data["message"]

    # 6) Timeout returns Chinese message cleanly
    def handler_timeout(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectTimeout("connect timeout", request=request)

    _patch_httpx_transport(monkeypatch, httpx.MockTransport(handler_timeout))
    fail_timeout = client.post(
        "/v1/models/test",
        headers=auth_headers,
        json={
            "provider_code": "ollama",
            "base_url": "http://127.0.0.1:11434",
            "api_key": "",
            "model_name": "qwen2.5:7b",
            "require_api_key": False,
        },
    )
    assert fail_timeout.status_code == 200
    assert fail_timeout.json()["ok"] is False
    assert "超时" in fail_timeout.json()["message"]


def test_chat_and_stream_with_runtime_provider_config_and_fallback(
    monkeypatch: Any,
) -> None:
    client = TestClient(app)

    # Verify router.resolve_for_request fallback when provider_config is None
    req_fallback = ChatRequest(
        user_id=1,
        username="admin",
        provider="mock",
        messages=[ChatMessage(role="user", content="你好")],
    )
    resolved_mock = model_router.resolve_for_request(req_fallback)
    assert resolved_mock.name == "mock"

    req_ollama = ChatRequest(
        user_id=1,
        username="admin",
        messages=[ChatMessage(role="user", content="你好")],
        provider_config=RuntimeProviderConfig(
            provider_code="ollama",
            base_url="http://127.0.0.1:11434",
            model_name="qwen2.5:7b",
            require_api_key=False,
        ),
    )
    resolved_ollama = model_router.resolve_for_request(req_ollama)
    assert isinstance(resolved_ollama, OpenAICompatProvider)
    assert resolved_ollama.base_url == "http://127.0.0.1:11434/v1"

    # Mock multi-round tool call + usage aggregation on /v1/chat
    round_idx = 0
    seen_chat_payloads: list[dict[str, Any]] = []

    def handler_tool_chat(request: httpx.Request) -> httpx.Response:
        nonlocal round_idx
        round_idx += 1
        body = json.loads(request.content.decode("utf-8"))
        seen_chat_payloads.append(body)

        if round_idx == 1:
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
                                        "id": "call_time_1",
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
                    "usage": {
                        "prompt_tokens": 100,
                        "completion_tokens": 20,
                        "total_tokens": 120,
                    },
                },
            )
        return httpx.Response(
            200,
            json={
                "choices": [
                    {
                        "message": {
                            "role": "assistant",
                            "content": "当前时间已查询完成。",
                        }
                    }
                ],
                "usage": {
                    "prompt_tokens": 150,
                    "completion_tokens": 30,
                    "total_tokens": 180,
                },
            },
        )

    _patch_httpx_transport(monkeypatch, httpx.MockTransport(handler_tool_chat))

    chat_resp = client.post(
        "/v1/chat",
        headers=_headers(),
        json={
            "user_id": 1,
            "username": "admin",
            "user_role": "ADMIN",
            "temperature": 0.25,
            "messages": [{"role": "user", "content": "现在几点了"}],
            "provider_config": {
                "provider_code": "deepseek",
                "base_url": "https://api.deepseek.com",
                "api_key": "sk-dynamic-chat",
                "model_name": "deepseek-chat",
                "temperature": 0.7,
                "max_tokens": 1024,
            },
        },
    )
    assert chat_resp.status_code == 200
    chat_data = chat_resp.json()
    assert chat_data["provider"] == "deepseek"
    assert chat_data["model"] == "deepseek-chat"
    assert chat_data["reply"] == "当前时间已查询完成。"
    assert len(chat_data["tool_calls"]) == 1
    assert chat_data["tool_calls"][0]["tool_name"] == "get_current_time"
    assert chat_data["usage"] == {
        "prompt_tokens": 250,
        "completion_tokens": 50,
        "total_tokens": 300,
    }
    assert seen_chat_payloads[0]["temperature"] == 0.25
    assert seen_chat_payloads[0]["max_tokens"] == 1024

    # /v1/chat/stream with dynamic provider_config (tool round + SSE stream)
    stream_round = 0

    def handler_stream(request: httpx.Request) -> httpx.Response:
        nonlocal stream_round
        stream_round += 1
        body = json.loads(request.content.decode("utf-8"))
        if not body.get("stream"):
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
                                        "id": "call_time_stream",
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
                    "usage": {
                        "prompt_tokens": 80,
                        "completion_tokens": 15,
                        "total_tokens": 95,
                    },
                },
            )
        sse_body = (
            'data: {"choices":[{"delta":{"content":"现在是"}}]}\n\n'
            'data: {"choices":[{"delta":{"content":"测试时间。"}}]}\n\n'
            "data: [DONE]\n\n"
        )
        return httpx.Response(
            200,
            content=sse_body.encode("utf-8"),
            headers={"content-type": "text/event-stream"},
        )

    _patch_httpx_transport(monkeypatch, httpx.MockTransport(handler_stream))

    stream_resp = client.post(
        "/v1/chat/stream",
        headers=_headers(),
        json={
            "user_id": 1,
            "username": "admin",
            "user_role": "ADMIN",
            "messages": [{"role": "user", "content": "几点了"}],
            "provider_config": {
                "provider_code": "openai",
                "base_url": "https://api.openai.com/v1",
                "api_key": "sk-dynamic-stream",
                "model_name": "gpt-4o-mini",
            },
        },
    )
    assert stream_resp.status_code == 200
    events = _parse_sse_events(stream_resp.text)
    names = [name for name, _ in events]
    assert events[0][1] == {"provider": "openai", "model": "gpt-4o-mini"}
    assert names == ["meta", "tool", "tool", "tool", "token", "token", "done"]
    done_payload = events[-1][1]
    assert done_payload["reply"] == "现在是测试时间。"
    assert done_payload["usage"] == {
        "prompt_tokens": 240,
        "completion_tokens": 45,
        "total_tokens": 285,
    }

    # Fallback without provider_config still works with mock provider & usage
    fallback_resp = client.post(
        "/v1/chat",
        headers=_headers(),
        json={
            "user_id": 1,
            "username": "admin",
            "provider": "mock",
            "messages": [{"role": "user", "content": "你好"}],
        },
    )
    assert fallback_resp.status_code == 200
    fb_json = fallback_resp.json()
    assert fb_json["provider"] == "mock"
    assert fb_json["usage"]["total_tokens"] > 0


def test_runtime_provider_capabilities_tools_false_streaming_false_and_no_key_compat(
    monkeypatch: Any,
) -> None:
    seen_bodies: list[dict[str, Any]] = []

    def handler_caps(request: httpx.Request) -> httpx.Response:
        body = json.loads(request.content.decode("utf-8"))
        seen_bodies.append(body)
        assert "tools" not in body
        assert body.get("stream") is False
        assert "Authorization" not in request.headers
        return httpx.Response(
            200,
            json={
                "choices": [{"message": {"role": "assistant", "content": "本地免流纯文本回答。"}}],
                "usage": {"prompt_tokens": 11, "completion_tokens": 9, "total_tokens": 20},
            },
        )

    _patch_httpx_transport(monkeypatch, httpx.MockTransport(handler_caps))
    client = TestClient(app)

    runtime_cfg = {
        "provider_code": "openai_compat",
        "base_url": "http://127.0.0.1:1234/v1",
        "api_key": "",
        "model_name": "local-qwen-no-tools",
        "require_api_key": False,
        "capabilities": {
            "streaming": False,
            "tools": False,
            "vision": False,
            "json_mode": False,
        },
    }

    # 1) /v1/chat must not pass tools when capabilities.tools=False
    r_chat = client.post(
        "/v1/chat",
        headers=_headers(),
        json={
            "user_id": 1,
            "username": "admin",
            "messages": [{"role": "user", "content": "现在几点了"}],
            "provider_config": runtime_cfg,
        },
    )
    assert r_chat.status_code == 200
    assert r_chat.json()["reply"] == "本地免流纯文本回答。"
    assert r_chat.json()["tool_calls"] == []

    # 2) /v1/chat/stream must fall back to complete() when capabilities.streaming=False
    r_stream = client.post(
        "/v1/chat/stream",
        headers=_headers(),
        json={
            "user_id": 1,
            "username": "admin",
            "messages": [{"role": "user", "content": "介绍你自己"}],
            "provider_config": runtime_cfg,
        },
    )
    assert r_stream.status_code == 200
    events = _parse_sse_events(r_stream.text)
    names = [name for name, _ in events]
    assert names[0] == "meta"
    assert names[-1] == "done"
    assert "token" in names[1:-1]
    assert events[-1][1]["reply"] == "本地免流纯文本回答。"
    assert len(seen_bodies) == 2
