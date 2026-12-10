import json
from typing import Any, Literal

RISK_RANK: dict[str, int] = {
    "READ_ONLY": 0,
    "LOW": 0,
    "SIDE_EFFECT": 1,
    "SENSITIVE": 2,
}


def normalize_risk_level(raw: Any, default: str = "READ_ONLY") -> str:
    """Normalize a raw risk string into READ_ONLY, SIDE_EFFECT, or SENSITIVE."""
    text = str(raw or "").strip().upper()
    if text == "SENSITIVE":
        return "SENSITIVE"
    if text == "SIDE_EFFECT":
        return "SIDE_EFFECT"
    if text in {"READ_ONLY", "LOW"}:
        return "READ_ONLY"
    return default


def max_risk_level(base_risk: str, configured_risk: Any = None) -> str:
    """Enforce monotonic risk ceiling so runtime config can never downgrade SENSITIVE tools."""
    base_norm = normalize_risk_level(base_risk, default="READ_ONLY")
    if configured_risk is None or not str(configured_risk).strip():
        return base_norm
    cfg_norm = normalize_risk_level(configured_risk, default=base_norm)
    return base_norm if RISK_RANK[base_norm] >= RISK_RANK[cfg_norm] else cfg_norm


def to_record_risk_level(risk_level: str) -> Literal["LOW", "SENSITIVE"]:
    """Map 3-tier governance risk level to ToolCallRecord's M1-compatible 2-tier level."""
    return "SENSITIVE" if normalize_risk_level(risk_level) == "SENSITIVE" else "LOW"


def build_tool_config_map(
    tool_configs: list[dict[str, Any]] | None,
) -> dict[str, dict[str, Any]]:
    """Index backend-injected tool_configs by tool_name (supporting snake/camel case)."""
    mapping: dict[str, dict[str, Any]] = {}
    if not tool_configs:
        return mapping
    for item in tool_configs:
        if not isinstance(item, dict):
            continue
        name = str(
            item.get("tool_name")
            or item.get("toolName")
            or item.get("name")
            or ""
        ).strip()
        if name:
            mapping[name] = item
    return mapping


def is_tool_enabled(
    tool_name: str,
    config_map: dict[str, dict[str, Any]],
) -> bool:
    """Check whether a tool is enabled under injected tool_configs (enabled by default)."""
    cfg = config_map.get(tool_name)
    if not cfg:
        return True
    if "enabled" in cfg and cfg["enabled"] is not None:
        return bool(cfg["enabled"])
    if "is_enabled" in cfg and cfg["is_enabled"] is not None:
        return bool(cfg["is_enabled"])
    if "isEnabled" in cfg and cfg["isEnabled"] is not None:
        return bool(cfg["isEnabled"])
    return True


def resolve_tool_timeout(
    tool_name: str,
    config_map: dict[str, dict[str, Any]],
    default_timeout: float = 15.0,
) -> float:
    """Resolve effective timeout seconds from tool_configs with positive fallback."""
    cfg = config_map.get(tool_name) or {}
    raw = cfg.get("timeout_seconds")
    if raw is None:
        raw = cfg.get("timeoutSeconds")
    if raw is not None and not isinstance(raw, bool):
        try:
            parsed = float(raw)
            if parsed > 0:
                return parsed
        except (TypeError, ValueError):
            pass
    return max(0.01, float(default_timeout or 15.0))


class LoopGuard:
    """Detect repetitive identical tool invocations within a single conversation turn."""

    def __init__(self, max_consecutive: int = 2, max_per_turn: int = 3) -> None:
        self.max_consecutive = max(2, int(max_consecutive))
        self.max_per_turn = max(2, int(max_per_turn))
        self._last_sig: tuple[str, str] | None = None
        self._consecutive_count: int = 0
        self._counts: dict[tuple[str, str], int] = {}

    @staticmethod
    def normalize_args(arguments: dict[str, Any] | None) -> str:
        """Produce a canonical deterministic JSON string for argument comparison."""
        return json.dumps(
            arguments or {},
            sort_keys=True,
            ensure_ascii=False,
            separators=(",", ":"),
            default=str,
        )

    def reset(self) -> None:
        """Clear accumulated call history for a fresh turn."""
        self._last_sig = None
        self._consecutive_count = 0
        self._counts.clear()

    def check_and_record(
        self,
        tool_name: str,
        arguments: dict[str, Any] | None = None,
    ) -> str | None:
        """Record a call signature and return a Chinese warning if loop limits are reached."""
        sig = (str(tool_name or ""), self.normalize_args(arguments))
        if sig == self._last_sig:
            self._consecutive_count += 1
        else:
            self._last_sig = sig
            self._consecutive_count = 1

        total = self._counts.get(sig, 0) + 1
        self._counts[sig] = total

        if self._consecutive_count >= self.max_consecutive:
            return (
                f"循环安全拦截：检测到工具「{tool_name}」使用相同参数连续重复调用已达 "
                f"{self._consecutive_count} 次，已阻断执行以防死循环。请直接根据已有结果作答或调整参数。"
            )
        if total >= self.max_per_turn:
            return (
                f"循环安全拦截：检测到工具「{tool_name}」使用相同参数在本轮累计调用已达 "
                f"{total} 次，已阻断执行以防死循环。请直接根据已有结果作答或更换策略。"
            )
        return None
