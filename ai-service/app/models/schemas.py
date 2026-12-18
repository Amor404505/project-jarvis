from typing import Any, Literal, Optional
from pydantic import BaseModel, Field, field_validator


ALLOWED_ENTRY_CHANNELS = frozenset({"WEB_CHAT", "VOICE_WS", "API"})


def _validate_entry_channel_value(value: str) -> str:
    cleaned = str(value or "").strip().upper()
    if cleaned not in ALLOWED_ENTRY_CHANNELS:
        raise ValueError("entry_channel 仅支持 WEB_CHAT、VOICE_WS 或 API")
    return cleaned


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
    status: Literal[
        "EXECUTED",
        "REQUIRES_CONFIRMATION",
        "REJECTED",
        "DISABLED",
        "LOOP_BLOCKED",
        "TIMEOUT",
    ]
    result_summary: str


class SideEffectAction(BaseModel):
    """Structured persistence action returned to the Spring Boot backend."""

    action_type: Literal[
        "CREATE_TODO",
        "SAVE_MEMORY",
        "CONTROL_SMART_HOME",
        "ACTIVATE_SMART_HOME_SCENE",
        "SCHEDULE_SMART_HOME_ACTION",
        "CANCEL_SMART_HOME_SCHEDULE",
    ]
    payload: dict[str, Any] = Field(default_factory=dict)


class PendingConfirmation(BaseModel):
    """Sensitive action awaiting explicit user approval."""

    action_id: str
    action_type: str
    description: str
    arguments: dict[str, Any] = Field(default_factory=dict)
    step_key: Optional[str] = None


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


class RagCitation(BaseModel):
    """Matched knowledge chunk citation with normalized relevance score."""

    kb_id: int
    kb_name: str
    doc_id: int
    filename: str
    chunk_index: int
    score: float
    snippet: str


class LayeredMemoryItem(BaseModel):
    """Structured layered memory item aligned with Spring LayeredMemoryService."""

    id: Optional[int] = None
    memory_layer: Optional[str] = None
    scope_ref: Optional[str] = None
    memory_key: Optional[str] = None
    content: str = Field(..., min_length=1)
    source_type: Optional[str] = None
    source_ref: Optional[str] = None
    confidence: Optional[float] = None
    expires_at: Optional[str] = None

    @field_validator("content")
    @classmethod
    def _validate_content_non_blank(cls, value: str) -> str:
        cleaned = str(value or "").strip()
        if not cleaned:
            raise ValueError("layered_memories 记忆条目 content 不能为空")
        return cleaned


class RoleModelRouteConfig(BaseModel):
    """Role- or step-scoped routing configuration sent by Spring Boot."""

    scene_key: Optional[str] = None
    route_reason: Optional[str] = None
    max_retries: Optional[int] = None
    require_tools: Optional[bool] = None
    provider_config: Optional[RuntimeProviderConfig] = None
    fallback_provider_config: Optional[RuntimeProviderConfig] = None


class TaskWorkingMemoryEntry(BaseModel):
    """Structured task working memory item returned after DAG execution."""

    memory_key: str = Field(..., min_length=1)
    content: str = Field(..., min_length=1)
    source_step_key: Optional[str] = None


class ChatRequest(BaseModel):
    """Chat request from Spring Boot main backend."""

    user_id: int
    username: str
    user_role: str = "MEMBER"
    conversation_id: Optional[int] = None
    messages: list[ChatMessage]
    memories: list[str] = Field(default_factory=list)
    layered_memories: dict[str, list[LayeredMemoryItem | str]] = Field(default_factory=dict)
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
    allowed_kb_ids: list[int] = Field(default_factory=list)
    kb_names: dict[str | int, str] = Field(default_factory=dict)
    tool_configs: list[dict[str, Any]] = Field(default_factory=list)
    project_tasks_summary: list[dict[str, Any]] = Field(default_factory=list)
    smart_home_summary: dict[str, Any] = Field(default_factory=dict)
    execution_mode: Optional[str] = None
    entry_channel: str = "WEB_CHAT"

    @field_validator("entry_channel")
    @classmethod
    def _validate_chat_entry_channel(cls, value: str) -> str:
        return _validate_entry_channel_value(value)


class ChatResponse(BaseModel):
    """Unified chat completion response."""

    reply: str
    provider: str
    model: str
    tool_calls: list[ToolCallRecord] = Field(default_factory=list)
    side_effects: list[SideEffectAction] = Field(default_factory=list)
    pending_confirmations: list[PendingConfirmation] = Field(default_factory=list)
    citations: list[RagCitation] = Field(default_factory=list)
    agent_task: Optional[dict[str, Any]] = None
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


class AgentIntentRequest(BaseModel):
    """Request payload for classifying user goal into FAST or DAG mode."""

    goal: str
    messages: list[ChatMessage | dict[str, Any]] = Field(default_factory=list)
    allowed_kb_ids: list[int] = Field(default_factory=list)
    force_mode: Optional[str] = None


class AgentIntentResponse(BaseModel):
    """Intent classification result driving FAST vs DAG execution routing."""

    intent_type: Literal["GENERAL_CHAT", "TOOL_SINGLE", "KNOWLEDGE_QA", "COMPLEX_DAG"]
    execution_mode: Literal["FAST", "DAG"]
    confidence: float
    reason: str


class AgentDagStepSpec(BaseModel):
    """Single validated node specification inside an Agent execution DAG."""

    step_key: str
    title: str
    agent_role: str
    priority: int = 100
    depends_on: list[str] = Field(default_factory=list)
    conflict_key: Optional[str] = None
    model_policy_key: str = "chat_default"
    requires_approval: bool = False
    max_attempts: int = 2
    timeout_seconds: int = 45
    tool_hints: list[str] = Field(default_factory=list)
    input_payload: dict[str, Any] = Field(default_factory=dict)


class AgentPlanRequest(BaseModel):
    """Request payload for generating and validating a multi-step Agent DAG."""

    user_id: int = 0
    username: str = "anonymous"
    goal: str
    max_steps: int = 12
    allowed_kb_ids: list[int] = Field(default_factory=list)
    tool_configs: list[dict[str, Any]] = Field(default_factory=list)
    provider_config: Optional[RuntimeProviderConfig] = None
    messages: list[ChatMessage | dict[str, Any]] = Field(default_factory=list)


class AgentPlanResponse(BaseModel):
    """Generated and topologically validated Agent DAG plan."""

    goal: str
    intent_type: str
    execution_mode: str
    plan_summary: str
    steps: list[AgentDagStepSpec] = Field(default_factory=list)


class AgentStepExecutionState(BaseModel):
    """Runtime step execution state supplied to or resumed by the DAG scheduler."""

    step_key: str
    title: str
    agent_role: str = "EXECUTOR"
    priority: int = 100
    depends_on: list[str] = Field(default_factory=list)
    conflict_key: Optional[str] = None
    model_policy_key: str = "chat_default"
    scene_key: Optional[str] = None
    route_reason: Optional[str] = None
    max_retries: Optional[int] = None
    require_tools: Optional[bool] = None
    provider_config: Optional[RuntimeProviderConfig] = None
    fallback_provider_config: Optional[RuntimeProviderConfig] = None
    requires_approval: bool = False
    approved: bool = False
    status: str = "READY"
    attempt_count: int = 0
    max_attempts: int = 2
    timeout_seconds: int = 45
    tool_hints: list[str] = Field(default_factory=list)
    input_payload: dict[str, Any] = Field(default_factory=dict)
    output_json: Optional[str] = None
    output_summary: Optional[str] = None
    output_payload: dict[str, Any] = Field(default_factory=dict)
    error_message: Optional[str] = None


class AgentStepExecutionResult(BaseModel):
    """Execution outcome of a single DAG step."""

    step_key: str
    status: str
    agent_role: str
    assigned_provider: str = ""
    assigned_model: str = ""
    model_policy_key: str = "chat_default"
    attempt_count: int = 0
    output_summary: str = ""
    output_payload: dict[str, Any] = Field(default_factory=dict)
    error_message: Optional[str] = None
    requires_approval: bool = False
    pending_confirmation: Optional[PendingConfirmation] = None
    usage: TokenUsage = Field(default_factory=TokenUsage)
    latency_ms: int = 0


class AgentRunDagRequest(BaseModel):
    """Runtime DAG execution request with layered memories and role model bindings."""

    task_id: Optional[int] = None
    user_id: int = 0
    username: str = "user"
    user_role: str = "MEMBER"
    conversation_id: Optional[int] = None
    turn_id: Optional[str] = None
    goal: str = ""
    intent_type: Optional[str] = None
    execution_mode: Optional[str] = None
    entry_channel: str = "WEB_CHAT"
    max_steps: int = 12
    timeout_seconds: int = 120
    allowed_kb_ids: list[int] = Field(default_factory=list)
    kb_names: dict[str | int, str] = Field(default_factory=dict)
    tool_configs: list[dict[str, Any]] = Field(default_factory=list)
    scene_key: Optional[str] = None
    route_reason: Optional[str] = None
    provider: Optional[str] = None
    model: Optional[str] = None
    provider_config: Optional[RuntimeProviderConfig] = None
    fallback_provider_config: Optional[RuntimeProviderConfig] = None
    role_model_configs: dict[str, RoleModelRouteConfig] = Field(default_factory=dict)
    memories: list[str] = Field(default_factory=list)
    layered_memories: dict[str, list[LayeredMemoryItem | str]] = Field(default_factory=dict)
    todos: list[dict[str, Any]] = Field(default_factory=list)
    project_tasks_summary: list[dict[str, Any]] = Field(default_factory=list)
    steps: list[AgentStepExecutionState] = Field(default_factory=list)

    @field_validator("entry_channel")
    @classmethod
    def _validate_dag_entry_channel(cls, value: str) -> str:
        return _validate_entry_channel_value(value)


class AgentRunDagResponse(BaseModel):
    """Aggregated DAG runtime execution result with citations and working memories."""

    task_id: Optional[int] = None
    status: str = "COMPLETED"
    final_summary: str = ""
    step_results: list[AgentStepExecutionResult] = Field(default_factory=list)
    citations: list[RagCitation] = Field(default_factory=list)
    pending_confirmations: list[PendingConfirmation] = Field(default_factory=list)
    working_memories: list[TaskWorkingMemoryEntry] = Field(default_factory=list)
    usage: TokenUsage = Field(default_factory=TokenUsage)
    provider: str = ""
    model: str = ""
    coord_usage: TokenUsage = Field(default_factory=TokenUsage)


class EducationChatRequest(BaseModel):
    """Child-safe educational Q&A request."""

    child_name: str = "小朋友"
    age_years: int = 8
    grade_level: str = "三年级"
    semester: str = "上半学期"
    question: str = Field(..., min_length=1)
    history: list[dict[str, str]] = Field(default_factory=list)
    provider_config: Optional[RuntimeProviderConfig] = None
    fallback_provider_config: Optional[RuntimeProviderConfig] = None


class EducationChatResponse(BaseModel):
    """Child-safe educational Q&A response."""

    reply: str
    provider: str = "mock"
    model: str = "jarvis-kid-guide"
    pet_reaction: str = "HAPPY"
    safe_filtered: bool = False
