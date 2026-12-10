from abc import ABC, abstractmethod
from typing import Any, AsyncIterator

from app.models.schemas import ModelCapabilities


class ProviderResult:
    """Normalized non-streaming output from a model provider."""

    def __init__(
        self,
        content: str,
        tool_calls: list[dict[str, Any]] | None = None,
        prompt_tokens: int = 0,
        completion_tokens: int = 0,
        total_tokens: int = 0,
    ) -> None:
        self.content = content
        self.tool_calls = tool_calls or []
        self.prompt_tokens = prompt_tokens
        self.completion_tokens = completion_tokens
        self.total_tokens = total_tokens


class ModelProvider(ABC):
    """Unified model adapter interface so business modules stay vendor-agnostic."""

    name: str
    default_model: str
    capabilities: ModelCapabilities = ModelCapabilities()

    @abstractmethod
    def is_configured(self) -> bool:
        """Return whether credentials/endpoint for this provider are ready."""

    @abstractmethod
    async def complete(
        self,
        messages: list[dict[str, Any]],
        tools: list[dict[str, Any]] | None = None,
        model: str | None = None,
        temperature: float | None = None,
        max_tokens: int | None = None,
    ) -> ProviderResult:
        """Run a single chat completion round (optionally with tool schemas)."""

    @abstractmethod
    async def stream_text(
        self,
        messages: list[dict[str, Any]],
        model: str | None = None,
        temperature: float | None = None,
        max_tokens: int | None = None,
    ) -> AsyncIterator[str]:
        """Stream final assistant tokens as plain text chunks."""

    async def test_connection(self, model: str | None = None) -> dict[str, Any]:
        """Probe provider connectivity and return normalized diagnostic metadata."""
        target_model = model or getattr(self, "default_model", "")
        configured = self.is_configured()
        return {
            "ok": configured,
            "provider": getattr(self, "name", "unknown"),
            "model": target_model,
            "latency_ms": 0,
            "message": "Provider 已配置" if configured else "Provider 未配置",
        }
