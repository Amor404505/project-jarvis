from fastapi.testclient import TestClient

from app.config import settings
from app.main import app


def _headers() -> dict[str, str]:
    if settings.ai_internal_token:
        return {"X-Internal-Token": settings.ai_internal_token}
    return {}


def test_health() -> None:
    client = TestClient(app)
    resp = client.get("/health")
    assert resp.status_code == 200
    data = resp.json()
    assert data["status"] == "ok"
    assert data["active_provider"] in {"mock", "deepseek", "openai", "ollama"}


def test_mock_chat_and_tools() -> None:
    client = TestClient(app)
    resp = client.post(
        "/v1/chat",
        headers=_headers(),
        json={
            "user_id": 1,
            "username": "admin",
            "user_role": "ADMIN",
            "provider": "mock",
            "messages": [{"role": "user", "content": "帮我记一个待办：测试阶段一"}],
        },
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["provider"] == "mock"
    assert len(data["tool_calls"]) == 1
    assert data["tool_calls"][0]["tool_name"] == "create_todo"
    assert len(data["side_effects"]) == 1
    assert data["side_effects"][0]["action_type"] == "CREATE_TODO"


def test_sensitive_action_requires_confirmation() -> None:
    client = TestClient(app)
    resp = client.post(
        "/v1/chat",
        headers=_headers(),
        json={
            "user_id": 1,
            "username": "admin",
            "user_role": "ADMIN",
            "provider": "mock",
            "messages": [{"role": "user", "content": "帮我开门"}],
        },
    )
    assert resp.status_code == 200
    data = resp.json()
    assert len(data["pending_confirmations"]) == 1
    assert data["tool_calls"][0]["risk_level"] == "SENSITIVE"
    assert data["tool_calls"][0]["status"] == "REQUIRES_CONFIRMATION"


def test_calculate_and_list_todos_and_ssrf_guard() -> None:
    import asyncio
    from app.models.schemas import ChatMessage, ChatRequest
    from app.tools.registry import execute_tool

    async def _run() -> None:
        out, rec, _, _ = await execute_tool("calculate", {"expression": "(12.5 * 4) + sqrt(16)"})
        assert rec.status == "EXECUTED"
        assert "54" in out

        req = ChatRequest(
            user_id=1,
            username="admin",
            messages=[ChatMessage(role="user", content="check todos")],
            todos=[{"title": "买滤芯", "priority": "HIGH", "completed": False}],
        )
        out_todo, rec_todo, _, _ = await execute_tool("list_todos", {}, req=req)
        assert rec_todo.status == "EXECUTED"
        assert "买滤芯" in out_todo

        _, rec_ssrf, _, _ = await execute_tool("fetch_webpage", {"url": "http://127.0.0.1:8080/api/health"})
        assert rec_ssrf.status == "REJECTED"

    asyncio.run(_run())


def _parse_sse_events(body_text: str) -> list[tuple[str, dict]]:
    events: list[tuple[str, dict]] = []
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
            import json

            events.append((event_name, json.loads(data_raw) if data_raw else {}))
    return events


def test_chat_stream_sse_event_order_regular_and_tool() -> None:
    client = TestClient(app)

    # 1) Plain conversation: meta -> token+ -> done
    resp_plain = client.post(
        "/v1/chat/stream",
        headers=_headers(),
        json={
            "user_id": 1,
            "username": "admin",
            "user_role": "ADMIN",
            "provider": "mock",
            "messages": [{"role": "user", "content": "你好"}],
        },
    )
    assert resp_plain.status_code == 200
    plain_events = _parse_sse_events(resp_plain.text)
    plain_names = [name for name, _ in plain_events]
    assert plain_names[0] == "meta"
    assert plain_names[-1] == "done"
    assert "token" in plain_names[1:-1]
    assert all(name == "token" for name in plain_names[1:-1])

    # 2) Tool call conversation: meta -> tool -> token+ -> done
    resp_tool = client.post(
        "/v1/chat/stream",
        headers=_headers(),
        json={
            "user_id": 1,
            "username": "admin",
            "user_role": "ADMIN",
            "provider": "mock",
            "messages": [{"role": "user", "content": "现在几点了？"}],
        },
    )
    assert resp_tool.status_code == 200
    tool_events = _parse_sse_events(resp_tool.text)
    tool_names = [name for name, _ in tool_events]
    assert tool_names[0] == "meta"
    assert tool_names[1] == "tool"
    assert tool_names[-1] == "done"
    assert all(name == "token" for name in tool_names[2:-1])


def test_chat_stream_sse_event_order_sensitive_confirmation() -> None:
    client = TestClient(app)
    resp = client.post(
        "/v1/chat/stream",
        headers=_headers(),
        json={
            "user_id": 1,
            "username": "admin",
            "user_role": "ADMIN",
            "provider": "mock",
            "messages": [{"role": "user", "content": "帮我开门"}],
        },
    )
    assert resp.status_code == 200
    events = _parse_sse_events(resp.text)
    names = [name for name, _ in events]
    assert names[0] == "meta"
    assert names[1] == "tool"
    assert names[2] == "confirmation"
    assert names[-1] == "done"
    assert len(names) >= 5
    assert all(name == "token" for name in names[3:-1])
    done_payload = events[-1][1]
    assert len(done_payload["pending_confirmations"]) == 1
    assert done_payload["tool_calls"][0]["status"] == "REQUIRES_CONFIRMATION"
