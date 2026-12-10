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


class ModelCapabilities(BaseModel):
    """Declared capabilities of a model provider/model instance."""

    streaming: bool = True
    tools: bool = True
    vision: bool = False
    json_mode: bool = True
    max_context_tokens: int = 64000


class RuntimeProviderConfig(BaseModel):
    """Per-request dynamic provider configuration supplied by the backend."""

    provider_code: str = "openai_compat"
    base_url: str = ""
    api_key: str = ""
    model_name: str
    require_api_key: bool = True
    temperature: float = 0.7
    max_tokens: Optional[int] = None
    capabilities: Optional[ModelCapabilities] = None


class ModelTestRequest(BaseModel):
    """Payload for testing connectivity against a model provider endpoint."""

    provider_code: str = "openai_compat"
    base_url: str = ""
    api_key: str = ""
    model_name: str
    require_api_key: bool = True
    temperature: float = 0.7
    capabilities: Optional[ModelCapabilities] = None


class ModelTestResponse(BaseModel):
    """Connectivity and capability probe result for a model provider."""

    ok: bool
    provider: str
    model: str
    latency_ms: int
    message: str
    capabilities: ModelCapabilities = Field(default_factory=ModelCapabilities)


class TokenUsage(BaseModel):
    """Aggregated token consumption across reasoning rounds."""

    prompt_tokens: int = 0
    completion_tokens: int = 0
    total_tokens: int = 0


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
    provider_config: Optional[RuntimeProviderConfig] = None
    temperature: Optional[float] = None
    scene_key: Optional[str] = None
    fallback_provider_config: Optional[RuntimeProviderConfig] = None
    require_tools: Optional[bool] = None
    max_retries: Optional[int] = None
    route_reason: Optional[str] = None


class ChatResponse(BaseModel):
    """Unified chat completion response."""

    reply: str
    provider: str
    model: str
    tool_calls: list[ToolCallRecord] = Field(default_factory=list)
    side_effects: list[SideEffectAction] = Field(default_factory=list)
    pending_confirmations: list[PendingConfirmation] = Field(default_factory=list)
    usage: TokenUsage = Field(default_factory=TokenUsage)
    route_reason: str = ""
    fallback_used: bool = False
    latency_ms: int = 0


class ProviderInfo(BaseModel):
    """Metadata describing a configured model provider."""

    name: str
    model: str
    configured: bool
    active_by_default: bool
    capabilities: ModelCapabilities = Field(default_factory=ModelCapabilities)
    enabled: bool = True
    priority: int = 100


class HealthResponse(BaseModel):
    """Service health response."""

    status: str
    active_provider: str
    active_model: str


class RagChunkInput(BaseModel):
    """Chunk payload submitted for RAG vector indexing."""

    chunk_index: int
    content: str
    char_len: int = 0
    metadata: dict[str, Any] = Field(default_factory=dict)


class RagParsedChunk(BaseModel):
    """Single parsed and chunked document segment."""

    chunk_index: int
    content: str
    char_len: int
    metadata: dict[str, Any] = Field(default_factory=dict)


class RagParseChunkRequest(BaseModel):
    """Request to decode, parse, and chunk a document."""

    kb_id: int
    doc_id: int
    filename: str
    content_base64: str
    chunk_size: Optional[int] = None
    chunk_overlap: Optional[int] = None


class RagParseChunkResponse(BaseModel):
    """Response containing parsed and chunked document segments."""

    kb_id: int
    doc_id: int
    filename: str
    file_ext: str
    chunk_count: int
    chunks: list[RagParsedChunk]


class RagIndexRequest(BaseModel):
    """Request to embed and upsert chunks into the RAG hybrid store."""

    kb_id: int
    doc_id: int
    owner_user_id: int
    kb_name: str = ""
    filename: str = ""
    embedding_provider: str = "local_hybrid"
    embedding_model: str = "hybrid-bm25-v1"
    embedding_config: Optional[RuntimeProviderConfig | dict[str, Any]] = None
    chunks: list[RagChunkInput] = Field(default_factory=list)


class RagIndexResponse(BaseModel):
    """Response summarizing indexed chunk count and embedding provider."""

    ok: bool
    kb_id: int
    doc_id: int
    indexed_count: int
    embedding_provider: str
    embedding_model: str


class RagDeleteRequest(BaseModel):
    """Request to delete indexed chunks for a knowledge base or document."""

    kb_id: int
    owner_user_id: int
    doc_id: Optional[int] = None


class RagDeleteResponse(BaseModel):
    """Response summarizing deleted vector count."""

    ok: bool
    deleted_count: int


class RagCitation(BaseModel):
    """Matched knowledge chunk citation with normalized relevance score."""

    kb_id: int
    kb_name: str
    doc_id: int
    filename: str
    chunk_index: int
    score: float
    snippet: str


class RagSearchRequest(BaseModel):
    """Scoped hybrid RAG search request."""

    query: str
    owner_user_id: int
    kb_ids: list[int] = Field(default_factory=list)
    top_k: int = 5
    score_threshold: float = 0.05
    embedding_config: Optional[RuntimeProviderConfig | dict[str, Any]] = None
    kb_names: dict[str | int, str] = Field(default_factory=dict)


class RagSearchResponse(BaseModel):
    """Scoped hybrid RAG search response with untrusted-context wrapper."""

    query: str
    citations: list[RagCitation]
    wrapped_context: str
