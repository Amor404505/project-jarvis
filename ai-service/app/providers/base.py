from abc import ABC, abstractmethod
from typing import Any, AsyncIterator


class ProviderResult:
    """Normalized non-streaming output from a model provider."""

    def __init__(
        self,
        content: str,
        tool_calls: list[dict[str, Any]] | None = None,
    ) -> None:
        self.content = content
        self.tool_calls = tool_calls or []


class ModelProvider(ABC):
    """Unified model adapter interface so business modules stay vendor-agnostic."""

    name: str
    default_model: str

    @abstractmethod
    def is_configured(self) -> bool:
        """Return whether credentials/endpoint for this provider are ready."""

    @abstractmethod
    async def complete(
        self,
        messages: list[dict[str, Any]],
        tools: list[dict[str, Any]] | None = None,
        model: str | None = None,
    ) -> ProviderResult:
        """Run a single chat completion round (optionally with tool schemas)."""

    @abstractmethod
    async def stream_text(
        self,
        messages: list[dict[str, Any]],
        model: str | None = None,
    ) -> AsyncIterator[str]:
        """Stream final assistant tokens as plain text chunks."""
