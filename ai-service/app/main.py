from fastapi import FastAPI, Header, HTTPException
from fastapi.responses import StreamingResponse

from app.config import settings
from app.models.schemas import ChatRequest, ChatResponse, HealthResponse, ProviderInfo
from app.orchestrator import run_chat, stream_chat
from app.providers.router import model_router

app = FastAPI(
    title="Project JARVIS AI Service",
    version="0.1.0",
    description="Unified AI model routing, tool calling, and multimodal capability layer.",
)


def _verify_internal_token(x_internal_token: str | None) -> None:
    expected = settings.ai_internal_token.strip()
    if expected and x_internal_token != expected:
        raise HTTPException(status_code=401, detail="Invalid internal service token")


@app.get("/health", response_model=HealthResponse)
async def health() -> HealthResponse:
    provider = model_router.resolve(None)
    return HealthResponse(
        status="ok",
        active_provider=provider.name,
        active_model=provider.default_model,
    )


@app.get("/v1/providers", response_model=list[ProviderInfo])
async def list_providers(
    x_internal_token: str | None = Header(default=None),
) -> list[ProviderInfo]:
    _verify_internal_token(x_internal_token)
    return model_router.list_providers()


@app.post("/v1/chat", response_model=ChatResponse)
async def chat(
    req: ChatRequest,
    x_internal_token: str | None = Header(default=None),
) -> ChatResponse:
    _verify_internal_token(x_internal_token)
    try:
        return await run_chat(req)
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"AI provider error: {exc}") from exc


@app.post("/v1/chat/stream")
async def chat_stream(
    req: ChatRequest,
    x_internal_token: str | None = Header(default=None),
) -> StreamingResponse:
    _verify_internal_token(x_internal_token)
    return StreamingResponse(
        stream_chat(req),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",
        },
    )
