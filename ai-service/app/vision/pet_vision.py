from typing import Any


def analyze_pet_camera_frame(
    *,
    device_key: str,
    authorized: bool,
    privacy_mode: bool,
    frame_hint: str | None = None,
) -> dict[str, Any]:
    """
    Analyze pet posture/activity from an authorized camera frame.
    Strictly forbids medical diagnosis and refuses execution unless explicitly authorized.
    """
    if not authorized:
        return {
            "ok": False,
            "status": "UNAUTHORIZED",
            "device_key": device_key,
            "message": "摄像头视觉分析未获用户授权，已拒绝访问摄像头画面。",
        }
    if privacy_mode:
        return {
            "ok": False,
            "status": "PRIVACY_MASKED",
            "device_key": device_key,
            "message": "摄像头处于隐私遮蔽模式，已暂停宠物视觉识别。",
        }

    hint = (frame_hint or "resting").strip().lower()
    mapping = {
        "eating": ("EATING", "正在进食", 0.86),
        "drinking": ("DRINKING", "正在饮水", 0.84),
        "playing": ("PLAYING", "活跃玩耍中", 0.82),
        "walking": ("ACTIVE", "室内走动中", 0.80),
        "resting": ("RESTING", "安静趴卧休息", 0.88),
    }
    posture, label, conf = mapping.get(hint, ("RESTING", "安静休息（默认占位识别）", 0.75))
    return {
        "ok": True,
        "status": "MOCK_ANALYZED",
        "device_key": device_key,
        "posture": posture,
        "activity_label": label,
        "confidence": conf,
        "medical_disclaimer": "仅提供日常行为姿态观察参考，不构成任何兽医医疗诊断。",
    }
