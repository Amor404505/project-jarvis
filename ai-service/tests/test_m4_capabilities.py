import asyncio
import base64
import io
import zipfile

from fastapi.testclient import TestClient

from app.agent.scheduler import get_role_system_prompt
from app.config import settings
from app.main import app
from app.models.schemas import ChatMessage, ChatRequest, RagCitation, RuntimeProviderConfig
from app.providers.anthropic_provider import AnthropicProvider
from app.providers.gemini_provider import GeminiProvider
from app.providers.router import model_router
from app.rag.parser import parse_and_chunk_document
from app.rag.rerank import LexicalCrossRerankProvider, evaluate_retrieval_metrics
from app.tools.registry import execute_tool, get_enabled_tool_schemas


def _build_minimal_xlsx_b64() -> str:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as zf:
        zf.writestr(
            "xl/sharedStrings.xml",
            '<?xml version="1.0" encoding="UTF-8"?><sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><si><t>设备名称</t></si><si><t>客厅空调</t></si></sst>',
        )
        zf.writestr(
            "xl/worksheets/sheet1.xml",
            '<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c></row><row r="2"><c r="A2"><v>24</v></c></row></sheetData></worksheet>',
        )
    return base64.b64encode(buf.getvalue()).decode("ascii")


def _build_minimal_pptx_b64() -> str:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as zf:
        zf.writestr(
            "ppt/slides/slide1.xml",
            '<?xml version="1.0" encoding="UTF-8"?><p:sld xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><p:cSld><p:spTree><p:sp><p:txBody><a:p><a:r><a:t>JARVIS 家庭部署方案</a:t></a:r></a:p></p:txBody></p:sp></p:spTree></p:cSld></p:sld>',
        )
    return base64.b64encode(buf.getvalue()).decode("ascii")


def test_m4_multi_model_providers_registered_and_buildable() -> None:
    providers = {p.name: p for p in model_router.list_providers()}
    for expected in ("deepseek", "openai", "claude", "gemini", "grok", "ollama", "mock"):
        assert expected in providers

    claude = model_router.build_runtime_provider(
        RuntimeProviderConfig(
            provider_code="claude",
            base_url="https://api.anthropic.com",
            api_key="sk-ant-test",
            model_name="claude-3-5-sonnet-20241022",
        )
    )
    assert isinstance(claude, AnthropicProvider)
    assert claude.is_configured() is True

    gemini = model_router.build_runtime_provider(
        RuntimeProviderConfig(
            provider_code="gemini",
            base_url="https://generativelanguage.googleapis.com/v1beta",
            api_key="AIza-test",
            model_name="gemini-2.0-flash",
        )
    )
    assert isinstance(gemini, GeminiProvider)
    assert gemini.is_configured() is True


def test_m4_xlsx_pptx_parsing_and_rerank_evaluation() -> None:
    xlsx_res = parse_and_chunk_document(1, 10, "devices.xlsx", _build_minimal_xlsx_b64())
    assert xlsx_res.file_ext == ".xlsx"
    assert xlsx_res.chunk_count >= 1
    assert "客厅空调" in xlsx_res.chunks[0].content

    pptx_res = parse_and_chunk_document(1, 11, "plan.pptx", _build_minimal_pptx_b64())
    assert pptx_res.file_ext == ".pptx"
    assert pptx_res.chunk_count >= 1
    assert "JARVIS 家庭部署方案" in pptx_res.chunks[0].content

    reranker = LexicalCrossRerankProvider()
    c1 = RagCitation(kb_id=1, kb_name="home", doc_id=1, filename="a.md", chunk_index=0, score=0.60, snippet="无关内容")
    c2 = RagCitation(kb_id=1, kb_name="home", doc_id=2, filename="b.md", chunk_index=0, score=0.58, snippet="客厅空调温度设定为24度")
    ranked = reranker.rerank("客厅空调", [c1, c2], top_k=2)
    assert ranked[0].doc_id == 2

    metrics = evaluate_retrieval_metrics([2, 5, 1], [2, 9], k=3)
    assert metrics["mrr_at_k"] == 1.0
    assert metrics["recall_at_k"] == 0.5


def test_m4_child_role_tool_isolation_and_domain_prompts() -> None:
    assert "智能中枢" in get_role_system_prompt("SMART_HOME")
    assert "儿童教育" in get_role_system_prompt("EDUCATION")
    assert "家庭生活管家" in get_role_system_prompt("FAMILY")

    child_schemas = get_enabled_tool_schemas(user_role="CHILD")
    child_names = {s["function"]["name"] for s in child_schemas}
    assert "control_smart_home_device" not in child_names
    assert "web_search" not in child_names
    assert "calculate" in child_names

    child_req = ChatRequest(
        user_id=9,
        username="kid",
        user_role="CHILD",
        messages=[ChatMessage(role="user", content="打开门锁")],
    )
    out, rec, eff, pend = asyncio.run(
        execute_tool("control_smart_home_device", {"device_key": "front_door_lock", "command": {"locked": False}}, child_req)
    )
    assert rec.status == "REJECTED"
    assert eff is None and pend is None
    assert "不允许" in out


def test_m4_vision_pet_privacy_gate() -> None:
    client = TestClient(app)
    headers = {"X-Internal-Token": settings.ai_internal_token.strip()} if settings.ai_internal_token.strip() else {}

    unauth = client.post(
        "/v1/vision/pet/analyze",
        headers=headers,
        json={"device_key": "living_cam", "authorized": False, "privacy_mode": False, "frame_hint": "eating"},
    )
    assert unauth.status_code == 200
    assert unauth.json()["status"] == "UNAUTHORIZED"

    masked = client.post(
        "/v1/vision/pet/analyze",
        headers=headers,
        json={"device_key": "living_cam", "authorized": True, "privacy_mode": True, "frame_hint": "eating"},
    )
    assert masked.status_code == 200
    assert masked.json()["status"] == "PRIVACY_MASKED"

    ok = client.post(
        "/v1/vision/pet/analyze",
        headers=headers,
        json={"device_key": "living_cam", "authorized": True, "privacy_mode": False, "frame_hint": "eating"},
    )
    assert ok.status_code == 200
    body = ok.json()
    assert body["ok"] is True
    assert body["posture"] == "EATING"
    assert "不构成" in body["medical_disclaimer"]
