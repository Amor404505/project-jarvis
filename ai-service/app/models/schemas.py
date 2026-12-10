from typing import Any, Literal, Optional
from pydantic import BaseModel, Field


class ChatMessage(BaseModel):
    """Single conversation turn passed to a model provider."""

    role: Literal["system", "user", "assistant", "tool"]
    content: str
    tool_call_id: Optional[str] = None
    name: Optional[str] = None


class ToolCallRecord(BaseModel):
    """Audit record of a tool invocation during reasoning."""

    tool_name: str
    risk_level: Literal["LOW", "SENSITIVE"]
    arguments: dict[str, Any] = Field(default_factory=dict)
    status: Literal["EXECUTED", "REQUIRES_CONFIRMATION", "REJECTED"]
    result_summary: str


class SideEffectAction(BaseModel):
    """Structured persistence action returned to the Spring Boot backend."""

    action_type: Literal["CREATE_TODO", "SAVE_MEMORY"]
    payload: dict[str, Any] = Field(default_factory=dict)


class PendingConfirmation(BaseModel):
    """Sensitive action awaiting explicit user approval."""

    action_id: str
    action_type: str
    description: str
    arguments: dict[str, Any] = Field(default_factory=dict)


class ChatRequest(BaseModel):
    """Chat request from Spring Boot main backend."""

    user_id: int
    username: str
    user_role: str = "MEMBER"
    conversation_id: Optional[int] = None
    messages: list[ChatMessage]
    memories: list[str] = Field(default_factory=list)
    todos: list[dict[str, Any]] = Field(default_factory=list)
    provider: Optional[str] = None
    model: Optional[str] = None


class ChatResponse(BaseModel):
    """Unified chat completion response."""

    reply: str
    provider: str
    model: str
    tool_calls: list[ToolCallRecord] = Field(default_factory=list)
    side_effects: list[SideEffectAction] = Field(default_factory=list)
    pending_confirmations: list[PendingConfirmation] = Field(default_factory=list)


class ProviderInfo(BaseModel):
    """Metadata describing a configured model provider."""

    name: str
    model: str
    configured: bool
    active_by_default: bool


class HealthResponse(BaseModel):
    """Service health response."""

    status: str
    active_provider: str
    active_model: str
