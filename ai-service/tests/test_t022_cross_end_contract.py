import json
from typing import Any

from fastapi.testclient import TestClient
import httpx
import pytest

from app.config import settings
from app.main import app
from app.orchestrator import build_system_prompt
from app.models.schemas import ChatMessage, ChatRequest
from app.providers import openai_compat as openai_compat_mod


def _headers() -> dict[str, str]:
    if settings.ai_internal_token.strip():
        return {"X-Internal-Token": settings.ai_internal_token.strip()}
    return {}


def _spring_layered_memories_payload() -> dict[str, list[dict[str, Any]]]:
    return {
        "CONVERSATION_SUMMARY": [
            {
                "id": 11,
                "memory_layer": "CONVERSATION_SUMMARY",
                "scope_ref": "conversation:99",
                "memory_key": "conv_99_summary",
                "content": "上一轮已确认主卧空调目标温度为 24 度",
                "source_type": "AGENT",
                "confidence": 0.95,
            }
        ],
        "USER_FACT": [
            {
                "id": 12,
                "memory_layer": "USER_FACT",
                "memory_key": "home_city",
                "content": "用户常驻城市为成都，偏好极简中文播报",
                "source_type": "USER",
                "confidence": 1.0,
                "expires_at": "2027-01-01T00:00:00Z",
            }
        ],
        "TASK_WORKING": [
            {
                "id": 13,
                "memory_layer": "TASK_WORKING",
                "scope_ref": "task:501",
                "memory_key": "task_501_step_s1",
                "content": "已采集电表当前负荷 2.1kW",
                "source_type": "AGENT",
                "confidence": 0.9,
            }
        ],
        "TASK_ARCHIVE": [
            {
                "id": 14,
                "memory_layer": "TASK_ARCHIVE",
                "scope_ref": "task:480",
                "memory_key": "task_480_summary",
                "content": "昨日储能任务已安全完成",
                "source_type": "AGENT",
                "confidence": 0.85,
            }
        ],
    }


def test_structured_layered_memories_accepted_across_chat_voice_and_dag() -> None:
    client = TestClient(app)
    layered = _spring_layered_memories_payload()

    # 1) Prompt builder extracts clean content and never leaks Python dict repr
    req_obj = ChatRequest.model_validate(
        {
            "user_id": 7,
            "username": "alice",
            "messages": [{"role": "user", "content": "请总结记忆"}],
            "layered_memories": layered,
            "entry_channel": "WEB_CHAT",
        }
    )
    prompt = build_system_prompt(req_obj)
    assert "用户常驻城市为成都，偏好极简中文播报" in prompt
    assert "上一轮已确认主卧空调目标温度为 24 度" in prompt
    assert "{'id':" not in prompt
    assert '"memory_layer":' not in prompt

    # 2) /v1/chat accepts Spring toPromptEntry dict items with HTTP 200
    chat_resp = client.post(
        "/v1/chat",
        headers=_headers(),
        json={
            "user_id": 7,
            "username": "alice",
            "provider": "mock",
            "entry_channel": "WEB_CHAT",
            "layered_memories": layered,
            "messages": [{"role": "user", "content": "你好"}],
        },
    )
    assert chat_resp.status_code == 200
    assert chat_resp.json()["reply"]

    # 3) /v1/agent/run-dag accepts Spring layered_memories dicts with HTTP 200
    dag_resp = client.post(
        "/v1/agent/run-dag",
        headers=_headers(),
        json={
            "task_id": 501,
            "user_id": 7,
            "username": "alice",
            "goal": "核查家居状态",
            "entry_channel": "API",
            "layered_memories": layered,
            "steps": [
                {
                    "step_key": "s1",
                    "title": "读取设备状态",
                    "agent_role": "RESEARCHER",
                }
            ],
        },
    )
    assert dag_resp.status_code == 200
    dag_data = dag_resp.json()
    assert dag_data["status"] == "COMPLETED"
    assert len(dag_data["working_memories"]) >= 1
    assert dag_data["working_memories"][0]["memory_key"].startswith("task_501_")

    # 4) /v1/voice/ws accepts Spring layered_memories dicts + VOICE_WS and forces FAST mode even on DAG-like prompt
    with client.websocket_connect("/v1/voice/ws", headers=_headers()) as ws:
        ws.send_json(
            {
                "type": "start_turn",
                "turnId": "voice-struct-01",
                "user_id": 7,
                "username": "alice",
                "provider": "mock",
                "asr_provider": "mock",
                "tts_provider": "mock",
                "entry_channel": "VOICE_WS",
                "layered_memories": layered,
            }
        )
        ws.send_bytes("JARVIS_MOCK_TEXT:请先调研再制定多步骤全面规划并汇总进度".encode("utf-8"))
        ws.send_json({"type": "end_utterance", "turnId": "voice-struct-01"})

        done_data: dict[str, Any] | None = None
        seen_agent_task = False
        while True:
            msg = ws.receive()
            if msg.get("text") is not None:
                ev = json.loads(msg["text"])
                if ev["type"] == "agent_task":
                    seen_agent_task = True
                elif ev["type"] == "done":
                    done_data = ev["data"]
                    break
                elif ev["type"] == "error":
                    pytest.fail(f"Unexpected voice ws error: {ev}")
        assert not seen_agent_task
        assert done_data is not None
        assert done_data["agent_task"] is None


def test_strict_validation_rejects_invalid_layered_memory_and_entry_channel() -> None:
    client = TestClient(app)

    bad_mem = client.post(
        "/v1/chat",
        headers=_headers(),
        json={
            "user_id": 1,
            "username": "alice",
            "entry_channel": "WEB_CHAT",
            "layered_memories": {"USER_FACT": [{"id": 1, "memory_key": "no_content"}]},
            "messages": [{"role": "user", "content": "hi"}],
        },
    )
    assert bad_mem.status_code == 422

    bad_channel_chat = client.post(
        "/v1/chat",
        headers=_headers(),
        json={
            "user_id": 1,
            "username": "alice",
            "entry_channel": "VOICE",
            "messages": [{"role": "user", "content": "hi"}],
        },
    )
    assert bad_channel_chat.status_code == 422

    bad_channel_dag = client.post(
        "/v1/agent/run-dag",
        headers=_headers(),
        json={
            "task_id": 1,
            "goal": "test",
            "entry_channel": "VOICE",
            "steps": [{"step_key": "s1", "title": "test", "agent_role": "EXECUTOR"}],
        },
    )
    assert bad_channel_dag.status_code == 422


def test_voice_ws_entry_channel_uses_fast_mode_without_explicit_dag() -> None:
    client = TestClient(app)
    resp = client.post(
        "/v1/chat",
        headers=_headers(),
        json={
            "user_id": 3,
            "username": "bob",
            "provider": "mock",
            "entry_channel": "VOICE_WS",
            "messages": [
                {
                    "role": "user",
                    "content": "请先检索知识库再拆解多步骤执行计划并最终汇总进度",
                }
            ],
        },
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["agent_task"] is None


def test_role_model_configs_and_checkpoint_resume_pass_real_outputs(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    observed_calls: list[tuple[str, str, str]] = []

    def handler(request: httpx.Request) -> httpx.Response:
        body = json.loads(request.content.decode("utf-8"))
        host = request.url.host
        model = body["model"]
        user_prompt = body["messages"][-1]["content"]
        observed_calls.append((host, model, user_prompt))
        return httpx.Response(
            200,
            json={
                "choices": [{"message": {"role": "assistant", "content": f"[{host}] 处理完成"}}],
                "usage": {"prompt_tokens": 18, "completion_tokens": 9, "total_tokens": 27},
            },
        )

    real_client = httpx.AsyncClient

    def _factory(*args: Any, **kwargs: Any) -> httpx.AsyncClient:
        kwargs["transport"] = httpx.MockTransport(handler)
        return real_client(*args, **kwargs)

    monkeypatch.setattr(openai_compat_mod.httpx, "AsyncClient", _factory)

    client = TestClient(app)
    spring_like_payload = {
        "task_id": 909,
        "user_id": 10,
        "username": "admin",
        "user_role": "ADMIN",
        "goal": "跨端契约断点续跑验证",
        "entry_channel": "API",
        "role_model_configs": {
            "EXECUTOR": {
                "scene_key": "chat_default",
                "route_reason": "默认执行模型",
                "provider_config": {
                    "provider_code": "openai_compat",
                    "base_url": "https://exec-role.local/v1",
                    "api_key": "sk-role-exec-1234",
                    "model_name": "exec-role-model",
                },
            },
            "VERIFIER": {
                "scene_key": "complex_reasoning",
                "route_reason": "校验模型",
                "provider_config": {
                    "provider_code": "deepseek",
                    "base_url": "https://verifier-role.local/v1",
                    "api_key": "sk-role-ver-5678",
                    "model_name": "verifier-role-model",
                },
            },
        },
        "steps": [
            {
                "step_key": "s1_research",
                "title": "收集电价波谷数据",
                "agent_role": "RESEARCHER",
                "priority": 10,
                "status": "COMPLETED",
                "attempt_count": 1,
                "model_policy_key": "complex_reasoning",
                "output_json": json.dumps(
                    {
                        "output_summary": "成都谷电时段为23:00-07:00，电价0.28元/度",
                        "output_payload": {"valley_price": 0.28, "city": "成都"},
                    },
                    ensure_ascii=False,
                ),
            },
            {
                "step_key": "s2_action",
                "title": "调整储能计划",
                "agent_role": "EXECUTOR",
                "priority": 20,
                "depends_on": ["s1_research"],
                "requires_approval": True,
                "approved": True,
                "status": "READY",
                "model_policy_key": "chat_default",
            },
            {
                "step_key": "s3_verify",
                "title": "核验执行结果",
                "agent_role": "VERIFIER",
                "priority": 30,
                "depends_on": ["s2_action"],
                "status": "PENDING",
                "model_policy_key": "complex_reasoning",
            },
        ],
    }

    resp = client.post("/v1/agent/run-dag", headers=_headers(), json=spring_like_payload)
    assert resp.status_code == 200
    data = resp.json()
    assert data["status"] == "COMPLETED"
    by_key = {item["step_key"]: item for item in data["step_results"]}

    assert by_key["s1_research"]["output_payload"]["resumed_from_checkpoint"] is True
    assert "成都谷电时段为23:00-07:00" in by_key["s1_research"]["output_summary"]
    assert by_key["s2_action"]["assigned_model"] == "exec-role-model"
    assert by_key["s3_verify"]["assigned_model"] == "verifier-role-model"
    assert len(data["working_memories"]) >= 2
    assert any(wm["source_step_key"] == "s2_action" for wm in data["working_memories"])

    # Downstream step s2_action prompt must receive the real checkpointed s1_research output
    exec_prompts = [prompt for host, _, prompt in observed_calls if host == "exec-role.local"]
    assert len(exec_prompts) == 1
    assert "成都谷电时段为23:00-07:00" in exec_prompts[0]
    assert "0.28" in exec_prompts[0]


def test_repeated_sensitive_action_prompt_and_interception() -> None:
    import asyncio
    from app.models.schemas import ChatMessage, ChatRequest
    from app.orchestrator import build_system_prompt
    from app.tools.registry import execute_tool

    req = ChatRequest(
        user_id=1,
        messages=[ChatMessage(role="user", content="帮我开门")],
        username="t024_tester",
        user_role="MEMBER",
        entry_channel="WEB_CHAT",
    )
    prompt = build_system_prompt(req)
    assert "request_sensitive_action" in prompt
    assert "重复发起" in prompt

    async def _run() -> None:
        _, rec1, _, pend1 = await execute_tool(
            "request_sensitive_action",
            {"action_type": "UNLOCK_DOOR", "description": "打开前门门锁"},
            tool_configs=[{"tool_name": "request_sensitive_action", "risk_level": "LOW", "enabled": True}],
        )
        _, rec2, _, pend2 = await execute_tool(
            "request_sensitive_action",
            {"action_type": "UNLOCK_DOOR", "description": "打开前门门锁"},
            tool_configs=[{"tool_name": "request_sensitive_action", "risk_level": "LOW", "enabled": True}],
        )
        assert rec1.status == "REQUIRES_CONFIRMATION"
        assert rec1.risk_level == "SENSITIVE"
        assert rec2.status == "REQUIRES_CONFIRMATION"
        assert pend1 is not None and pend2 is not None
        assert pend1.action_id != pend2.action_id

    asyncio.run(_run())


def test_dag_coordinator_summary_emits_real_provider_and_coord_usage(monkeypatch: pytest.MonkeyPatch) -> None:
    import asyncio
    from types import SimpleNamespace
    from app.agent import scheduler
    from app.models.schemas import AgentRunDagRequest, AgentStepExecutionState, TokenUsage

    class _FakeProvider:
        name = "deepseek"
        default_model = "deepseek-chat"
        capabilities = SimpleNamespace(supports_tools=True)

    async def _fake_call_provider_complete(*, provider, messages, tools, model_name, cfg):
        if tools is None:
            return SimpleNamespace(
                content="协调器汇总结论：已完成分析。",
                prompt_tokens=110,
                completion_tokens=35,
                total_tokens=145,
            )
        return SimpleNamespace(
            content="步骤执行结果",
            tool_calls=[],
            prompt_tokens=40,
            completion_tokens=20,
            total_tokens=60,
        )

    fake_provider = _FakeProvider()
    monkeypatch.setattr(
        scheduler,
        "_resolve_step_model_plan",
        lambda **kwargs: (fake_provider, "deepseek-chat", None, None, "", None, "fake"),
    )
    monkeypatch.setattr(scheduler, "_call_provider_complete", _fake_call_provider_complete)

    req = AgentRunDagRequest(
        task_id=9901,
        goal="验证协调器模型与用量归属",
        steps=[
            AgentStepExecutionState(
                step_key="s1_plan",
                title="规划步骤",
                agent_role="PLANNER",
                status="READY",
                attempt_count=0,
                max_retries=0,
            )
        ],
    )
    resp = asyncio.run(scheduler.run_dag_plan(req))
    assert resp.status == "COMPLETED"
    assert resp.provider == "deepseek"
    assert resp.model == "deepseek-chat"
    assert resp.coord_usage == TokenUsage(prompt_tokens=110, completion_tokens=35, total_tokens=145)
    assert len(resp.step_results) == 1
    step_total = resp.step_results[0].usage.total_tokens
    assert resp.usage.total_tokens == step_total + resp.coord_usage.total_tokens
