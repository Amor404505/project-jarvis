import asyncio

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
