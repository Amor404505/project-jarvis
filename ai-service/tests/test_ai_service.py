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
