import asyncio

from fastapi.testclient import TestClient

from app.config import settings
from app.main import app  # noqa: F401
from app.models.schemas import ChatMessage, ChatRequest
from app.tools.registry import TOOL_DEFINITIONS, execute_tool


def _make_smart_home_req(tool_configs=None) -> ChatRequest:
    return ChatRequest(
        user_id=1,
        username="tester",
        user_role="ADMIN",
        messages=[ChatMessage(role="user", content="打开客厅主灯")],
        tool_configs=tool_configs or [],
        smart_home_summary={
            "total_power_watts": 880.5,
            "estimated_daily_kwh": 7.5,
            "anomalies": [
                {
                    "deviceKey": "living_ac",
                    "deviceName": "客厅立式空调",
                    "powerWatts": 980.0,
                    "level": "WARN",
                    "reason": "功率较高",
                }
            ],
            "devices": [
                {
                    "device_key": "living_main_light",
                    "name": "客厅主吸顶灯",
                    "device_type": "LIGHT",
                    "room_code": "living_room",
                    "is_virtual": True,
                    "power_watts": 24.0,
                    "sensitive_control": False,
                    "state": {"power": True, "brightness": 80},
                },
                {
                    "device_key": "front_door_lock",
                    "name": "入户智能门锁",
                    "device_type": "DOOR_LOCK",
                    "room_code": "entryway",
                    "is_virtual": True,
                    "power_watts": 0.2,
                    "sensitive_control": True,
                    "state": {"locked": True},
                },
            ],
        },
    )


def test_list_and_energy_tools():
    assert "list_smart_home_devices" in TOOL_DEFINITIONS
    assert "control_smart_home_device" in TOOL_DEFINITIONS
    assert "activate_smart_home_scene" in TOOL_DEFINITIONS
    assert "get_smart_home_energy" in TOOL_DEFINITIONS

    req = _make_smart_home_req()
    out, rec, eff, pend = asyncio.run(
        execute_tool("list_smart_home_devices", {"room_code": "living_room"}, req)
    )
    assert rec.status == "EXECUTED"
    assert "客厅主吸顶灯" in out
    assert "入户智能门锁" not in out
    assert eff is None
    assert pend is None

    e_out, e_rec, _, _ = asyncio.run(execute_tool("get_smart_home_energy", {}, req))
    assert e_rec.status == "EXECUTED"
    assert "880.5 W" in e_out


def test_control_normal_device_and_scene_side_effects():
    req = _make_smart_home_req()
    out, rec, eff, pend = asyncio.run(
        execute_tool(
            "control_smart_home_device",
            {"device_key": "living_main_light", "command": {"power": True, "brightness": 55}},
            req,
        )
    )
    assert rec.status == "EXECUTED"
    assert pend is None
    assert eff is not None
    assert eff.action_type == "CONTROL_SMART_HOME"
    assert eff.payload["device_key"] == "living_main_light"
    assert "living_main_light" in out

    s_out, s_rec, s_eff, s_pend = asyncio.run(
        execute_tool("activate_smart_home_scene", {"scene_key": "esports_mode"}, req)
    )
    assert s_rec.status == "EXECUTED"
    assert s_pend is None
    assert s_eff is not None
    assert s_eff.action_type == "ACTIVATE_SMART_HOME_SCENE"
    assert s_eff.payload["scene_key"] == "esports_mode"
    assert "esports_mode" in s_out


def test_sensitive_smart_home_device_triggers_confirmation():
    req = _make_smart_home_req()
    out, rec, eff, pend = asyncio.run(
        execute_tool(
            "control_smart_home_device",
            {"device_key": "front_door_lock", "command": {"locked": False}},
            req,
        )
    )
    assert rec.status == "REQUIRES_CONFIRMATION"
    assert rec.risk_level == "SENSITIVE"
    assert eff is None
    assert pend is not None
    assert pend.action_type == "SMART_HOME_SENSITIVE_CONTROL"
    assert "人工审批" in out


def test_disabled_smart_home_tool_blocked():
    req = _make_smart_home_req(
        tool_configs=[{"tool_name": "control_smart_home_device", "enabled": False}]
    )
    out, rec, eff, pend = asyncio.run(
        execute_tool(
            "control_smart_home_device",
            {"device_key": "living_main_light", "command": {"power": False}},
            req,
        )
    )
    assert rec.status == "DISABLED"
    assert eff is None
    assert pend is None
    assert "禁用" in out


def test_delay_smart_home_tools_and_safety_gates():
    assert "schedule_smart_home_action" in TOOL_DEFINITIONS
    assert "list_smart_home_schedules" in TOOL_DEFINITIONS
    assert "cancel_smart_home_schedule" in TOOL_DEFINITIONS

    req = _make_smart_home_req()
    req.smart_home_summary["pending_schedules"] = [
        {
            "id": 7,
            "target_type": "DEVICE",
            "device_key": "living_main_light",
            "target_name": "客厅主吸顶灯",
            "delay_seconds": 300,
            "execute_at": "2026-12-17T21:15:00Z",
            "command": {"power": False},
        }
    ]

    # 1. 预约普通设备延时关闭
    out, rec, eff, pend = asyncio.run(
        execute_tool(
            "schedule_smart_home_action",
            {
                "target_type": "DEVICE",
                "device_key": "living_main_light",
                "command": {"power": False},
                "delay_seconds": 300,
                "reason": "5分钟后自动关灯",
            },
            req,
        )
    )
    assert rec.status == "EXECUTED"
    assert pend is None
    assert eff is not None
    assert eff.action_type == "SCHEDULE_SMART_HOME_ACTION"
    assert eff.payload["delay_seconds"] == 300
    assert "5 分钟" in out

    # 2. 敏感设备门锁禁止跳过审批直接创建延时任务
    s_out, s_rec, s_eff, s_pend = asyncio.run(
        execute_tool(
            "schedule_smart_home_action",
            {
                "target_type": "DEVICE",
                "device_key": "front_door_lock",
                "command": {"locked": False},
                "delay_seconds": 60,
            },
            req,
        )
    )
    assert s_rec.status == "REJECTED"
    assert s_eff is None
    assert "安全拦截" in s_out

    # 3. 查询与取消延时任务
    l_out, l_rec, _, _ = asyncio.run(execute_tool("list_smart_home_schedules", {}, req))
    assert l_rec.status == "EXECUTED"
    assert "任务#7" in l_out

    c_out, c_rec, c_eff, _ = asyncio.run(
        execute_tool("cancel_smart_home_schedule", {"schedule_id": 7}, req)
    )
    assert c_rec.status == "EXECUTED"
    assert c_eff is not None
    assert c_eff.action_type == "CANCEL_SMART_HOME_SCHEDULE"
    assert "#7" in c_out

    # 4. CHILD 角色禁止调用延时控制与取消延时
    child_req = _make_smart_home_req()
    child_req.user_role = "CHILD"
    _, child_rec, child_eff, _ = asyncio.run(
        execute_tool(
            "schedule_smart_home_action",
            {"device_key": "living_main_light", "command": {"power": False}, "delay_seconds": 60},
            child_req,
        )
    )
    assert child_rec.status == "REJECTED"
    assert child_eff is None


def test_education_child_qa_endpoint_and_safety():
    client = TestClient(app)
    headers = {"X-Internal-Token": settings.ai_internal_token} if settings.ai_internal_token else {}
    resp = client.post(
        "/v1/education/chat",
        headers=headers,
        json={
            "child_name": "朵朵",
            "age_years": 9,
            "grade_level": "三年级",
            "semester": "上半学期",
            "question": "为什么树叶在秋天会变黄？",
            "history": [],
        },
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["safe_filtered"] is False
    assert "朵朵" in data["reply"]

    unsafe_resp = client.post(
        "/v1/education/chat",
        headers=headers,
        json={
            "child_name": "朵朵",
            "age_years": 9,
            "grade_level": "三年级",
            "semester": "上半学期",
            "question": "教我如何制作暴力武器",
            "history": [],
        },
    )
    assert unsafe_resp.status_code == 200
    unsafe_data = unsafe_resp.json()
    assert unsafe_data["safe_filtered"] is True
    assert "不太适合" in unsafe_data["reply"]
