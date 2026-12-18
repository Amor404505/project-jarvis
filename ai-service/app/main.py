import asyncio
from collections import OrderedDict
import inspect
import json
from typing import Any

from fastapi import FastAPI, Header, HTTPException, WebSocket, WebSocketDisconnect
from fastapi.responses import StreamingResponse

from app.agent import classify_intent, generate_agent_plan, run_dag_plan
from app.config import settings
from app.models.schemas import (
    AgentIntentRequest,
    AgentIntentResponse,
    AgentPlanRequest,
    AgentPlanResponse,
    AgentRunDagRequest,
    AgentRunDagResponse,
    ChatMessage,
    ChatRequest,
    ChatResponse,
    EducationChatRequest,
    EducationChatResponse,
    HealthResponse,
    LayeredMemoryItem,
    ModelTestRequest,
    ModelTestResponse,
    ProviderInfo,
    RagDeleteRequest,
    RagDeleteResponse,
    RagIndexRequest,
    RagIndexResponse,
    RagParseChunkRequest,
    RagParseChunkResponse,
    RagSearchRequest,
    RagSearchResponse,
    RuntimeProviderConfig,
)
from app.orchestrator import (
    run_chat,
    split_complete_sentences,
    stream_chat,
    stream_chat_voice,
)
from app.providers.router import model_router
from app.rag import parse_and_chunk_document, rag_store, wrap_untrusted_knowledge_context
from app.rag.rerank import evaluate_retrieval_metrics
from app.vision.pet_vision import analyze_pet_camera_frame
from app.voice.router import voice_router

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


@app.get("/v1/voice/status")
async def voice_status(
    x_internal_token: str | None = Header(default=None),
) -> dict[str, Any]:
    _verify_internal_token(x_internal_token)
    return {
        "voice_enabled": settings.voice_enabled,
        "default_asr": voice_router.default_asr_provider_name(),
        "default_tts": voice_router.default_tts_provider_name(),
        "asr_providers": voice_router.list_asr_providers(),
        "tts_providers": voice_router.list_tts_providers(),
        "privacy_policy": "录音仅在当前会话内存中实时转写，默认不保存原始音频文件至磁盘。",
    }


@app.post("/v1/models/test", response_model=ModelTestResponse)
async def test_model_connection(
    req: ModelTestRequest,
    x_internal_token: str | None = Header(default=None),
) -> ModelTestResponse:
    _verify_internal_token(x_internal_token)
    runtime_cfg = RuntimeProviderConfig(
        provider_code=req.provider_code,
        base_url=req.base_url,
        api_key=req.api_key,
        model_name=req.model_name,
        require_api_key=req.require_api_key,
        temperature=req.temperature,
        capabilities=req.capabilities,
    )
    provider = model_router.build_runtime_provider(runtime_cfg)
    result = await provider.test_connection(model=req.model_name)
    return ModelTestResponse(
        ok=bool(result.get("ok", False)),
        provider=str(result.get("provider") or provider.name),
        model=str(result.get("model") or req.model_name or provider.default_model),
        latency_ms=int(result.get("latency_ms") or 0),
        message=str(result.get("message") or ""),
        capabilities=provider.capabilities,
    )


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


@app.post("/v1/rag/parse-chunk", response_model=RagParseChunkResponse)
async def rag_parse_chunk(
    req: RagParseChunkRequest,
    x_internal_token: str | None = Header(default=None),
) -> RagParseChunkResponse:
    _verify_internal_token(x_internal_token)
    try:
        return await asyncio.to_thread(
            parse_and_chunk_document,
            req.kb_id,
            req.doc_id,
            req.filename,
            req.content_base64,
            req.chunk_size,
            req.chunk_overlap,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"文档解析失败：{exc}") from exc


@app.post("/v1/rag/index", response_model=RagIndexResponse)
async def rag_index(
    req: RagIndexRequest,
    x_internal_token: str | None = Header(default=None),
) -> RagIndexResponse:
    _verify_internal_token(x_internal_token)
    try:
        return await rag_store.index_chunks(req)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"知识库向量索引失败：{exc}") from exc


@app.post("/v1/rag/delete", response_model=RagDeleteResponse)
async def rag_delete(
    req: RagDeleteRequest,
    x_internal_token: str | None = Header(default=None),
) -> RagDeleteResponse:
    _verify_internal_token(x_internal_token)
    try:
        return await asyncio.to_thread(rag_store.delete_chunks, req)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"知识库向量删除失败：{exc}") from exc


@app.post("/v1/rag/search", response_model=RagSearchResponse)
async def rag_search(
    req: RagSearchRequest,
    x_internal_token: str | None = Header(default=None),
) -> RagSearchResponse:
    _verify_internal_token(x_internal_token)
    try:
        if not req.kb_ids:
            return RagSearchResponse(query=req.query, citations=[], wrapped_context="")
        citations = await rag_store.search(req)
        wrapped = wrap_untrusted_knowledge_context(citations)
        return RagSearchResponse(
            query=req.query,
            citations=citations,
            wrapped_context=wrapped,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"知识库混合检索失败：{exc}") from exc


@app.post("/v1/rag/evaluate")
async def rag_evaluate(
    payload: dict[str, Any],
    x_internal_token: str | None = Header(default=None),
) -> dict[str, Any]:
    _verify_internal_token(x_internal_token)
    retrieved = [int(x) for x in (payload.get("retrieved_doc_ids") or [])]
    relevant = [int(x) for x in (payload.get("relevant_doc_ids") or [])]
    k = int(payload.get("k") or 5)
    return evaluate_retrieval_metrics(retrieved, relevant, k=k)


@app.post("/v1/vision/pet/analyze")
async def vision_pet_analyze(
    payload: dict[str, Any],
    x_internal_token: str | None = Header(default=None),
) -> dict[str, Any]:
    _verify_internal_token(x_internal_token)
    return analyze_pet_camera_frame(
        device_key=str(payload.get("device_key") or "living_cam"),
        authorized=bool(payload.get("authorized", False)),
        privacy_mode=bool(payload.get("privacy_mode", True)),
        frame_hint=payload.get("frame_hint"),
    )


_EDU_UNSAFE_KEYWORDS = ("暴力", "赌博", "色情", "自残", "武器", "毒品", "杀", "血腥")


@app.post("/v1/education/chat", response_model=EducationChatResponse)
async def education_chat(
    req: EducationChatRequest,
    x_internal_token: str | None = Header(default=None),
) -> EducationChatResponse:
    _verify_internal_token(x_internal_token)
    question = (req.question or "").strip()
    if any(kw in question for kw in _EDU_UNSAFE_KEYWORDS):
        return EducationChatResponse(
            reply=(
                f"{req.child_name}，这个问题涉及到不太适合小朋友的内容哦。"
                "我们一起聊聊科学小实验、自然百科、数学思维或者有趣的古诗故事好不好？"
            ),
            provider="safety-guard",
            model="child-safe-filter",
            pet_reaction="SIT_LISTEN",
            safe_filtered=True,
        )

    system_prompt = (
        f"你是 JARVIS 亲子伴学小伙伴「小汪老师」，正在和 {req.age_years} 岁的 {req.child_name}"
        f"（{req.grade_level}{req.semester}）对话。\n"
        "请严格遵守以下儿童教育沟通原则：\n"
        "1. 语言温暖、活泼、有童趣，用符合该年龄和年级学生能听懂的生活比喻解释概念。\n"
        "2. 采用启发式引导，分 2-3 个简短小点说明，必要时在结尾提一个轻松的互动思考问题，不要冷冰冰直接扔答案。\n"
        "3. 可以适当结合身边的小实验或小狗互动鼓励（答得好/爱提问可以得到小狗星星）。\n"
        "4. 绝对禁止涉及暴力、恐怖、成人或危险操作（如触碰插座、明火等），如遇作业抄写请引导思路。\n"
    )
    messages: list[dict[str, Any]] = [{"role": "system", "content": system_prompt}]
    for item in (req.history or [])[-8:]:
        role = item.get("role", "user")
        content = (item.get("content") or "").strip()
        if role in {"user", "assistant"} and content:
            messages.append({"role": role, "content": content})
    messages.append({"role": "user", "content": question})

    provider = None
    if req.provider_config is not None:
        provider = model_router.build_runtime_provider(req.provider_config)
    else:
        provider = model_router.resolve(None)

    try:
        if provider.name == "mock":
            reply = (
                f"{req.child_name}，真高兴收到你的提问！对于{req.grade_level}{req.semester}的小探索家来说，"
                f"「{question[:32]}」是一个特别值得动脑筋的问题：\n"
                "1. 先想一想你在生活里有没有看到过类似的小现象？\n"
                "2. 可以试着动手做个小观察，看看变化规律。\n"
                "你先猜猜看会是什么原因呀？告诉我你的想法，小狗也会为你加油哦！"
            )
            return EducationChatResponse(
                reply=reply,
                provider=provider.name,
                model=provider.default_model,
                pet_reaction="HAPPY",
                safe_filtered=False,
            )
        result = await provider.complete(messages=messages, tools=None, model=provider.default_model)
        reply_text = (result.content or "").strip() or "这个问题很有趣！我们一起再查一查课本和小实验吧。"
        return EducationChatResponse(
            reply=reply_text,
            provider=provider.name,
            model=provider.default_model,
            pet_reaction="HAPPY",
            safe_filtered=False,
        )
    except Exception:
        if req.fallback_provider_config is not None:
            try:
                fb = model_router.build_runtime_provider(req.fallback_provider_config)
                res_fb = await fb.complete(messages=messages, tools=None, model=fb.default_model)
                return EducationChatResponse(
                    reply=(res_fb.content or "").strip() or "这个问题很有趣！我们一起慢慢探索吧。",
                    provider=fb.name,
                    model=fb.default_model,
                    pet_reaction="HAPPY",
                    safe_filtered=False,
                )
            except Exception:
                pass
        return EducationChatResponse(
            reply=(
                f"{req.child_name}，你问的「{question[:30]}」非常棒！"
                "我们可以先试着自己猜想一个小答案，再结合今天学到的知识点对比看看哦！"
            ),
            provider="local-fallback",
            model="jarvis-kid-guide",
            pet_reaction="ENCOURAGE",
            safe_filtered=False,
        )


@app.post("/v1/agent/intent", response_model=AgentIntentResponse)
async def agent_intent(
    req: AgentIntentRequest,
    x_internal_token: str | None = Header(default=None),
) -> AgentIntentResponse:
    _verify_internal_token(x_internal_token)
    try:
        return classify_intent(
            req.goal,
            messages=req.messages,
            allowed_kb_ids=req.allowed_kb_ids,
            force_mode=req.force_mode,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"意图识别失败：{exc}") from exc


@app.post("/v1/agent/plan", response_model=AgentPlanResponse)
async def agent_plan(
    req: AgentPlanRequest,
    x_internal_token: str | None = Header(default=None),
) -> AgentPlanResponse:
    _verify_internal_token(x_internal_token)
    try:
        return await generate_agent_plan(req)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Agent 规划生成失败：{exc}") from exc


@app.post("/v1/agent/run-dag", response_model=AgentRunDagResponse)
async def agent_run_dag(
    req: AgentRunDagRequest,
    x_internal_token: str | None = Header(default=None),
) -> AgentRunDagResponse:
    _verify_internal_token(x_internal_token)
    try:
        return await run_dag_plan(req)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Agent DAG 执行失败：{exc}") from exc


MAX_SEEN_TURN_IDS = 1000


def _build_voice_chat_request(turn_params: dict[str, Any], transcript: str) -> ChatRequest:
    """Build a ChatRequest from start_turn context parameters and ASR transcript."""
    raw_messages = turn_params.get("messages") or []
    chat_messages: list[ChatMessage] = []
    for item in raw_messages:
        if isinstance(item, ChatMessage):
            chat_messages.append(item)
        elif isinstance(item, dict):
            chat_messages.append(ChatMessage.model_validate(item))
    chat_messages.append(ChatMessage(role="user", content=transcript))

    user_id_val = turn_params.get("user_id")
    user_id = int(user_id_val) if user_id_val is not None else 0
    username = str(turn_params.get("username") or "voice-user")
    user_role = str(turn_params.get("user_role") or "MEMBER")

    conv_id_val = turn_params.get("conversationId")
    conversation_id = int(conv_id_val) if conv_id_val is not None else None

    memories = [str(m) for m in (turn_params.get("memories") or [])]
    todos = [dict(t) for t in (turn_params.get("todos") or []) if isinstance(t, dict)]

    raw_provider = turn_params.get("provider")
    provider = str(raw_provider).strip() or None if raw_provider is not None else None

    raw_model = turn_params.get("model")
    model = str(raw_model).strip() or None if raw_model is not None else None

    raw_scene = turn_params.get("scene_key")
    scene_key = str(raw_scene).strip() or "voice" if raw_scene is not None else "voice"

    raw_provider_cfg = turn_params.get("provider_config")
    provider_config = (
        RuntimeProviderConfig.model_validate(raw_provider_cfg)
        if isinstance(raw_provider_cfg, dict)
        else None
    )

    raw_fallback_cfg = turn_params.get("fallback_provider_config")
    fallback_provider_config = (
        RuntimeProviderConfig.model_validate(raw_fallback_cfg)
        if isinstance(raw_fallback_cfg, dict)
        else None
    )

    raw_require_tools = turn_params.get("require_tools")
    require_tools = bool(raw_require_tools) if raw_require_tools is not None else None

    raw_max_retries = turn_params.get("max_retries")
    max_retries: int | None = None
    if raw_max_retries is not None and not isinstance(raw_max_retries, bool):
        try:
            max_retries = int(raw_max_retries)
        except (TypeError, ValueError):
            max_retries = None

    raw_route_reason = turn_params.get("route_reason")
    route_reason = str(raw_route_reason).strip() or None if raw_route_reason is not None else None

    raw_layered = turn_params.get("layered_memories")
    layered_memories: dict[str, list[LayeredMemoryItem | str]] = {}
    if isinstance(raw_layered, dict):
        for k, v in raw_layered.items():
            if isinstance(v, list):
                parsed_items: list[LayeredMemoryItem | str] = []
                for item in v:
                    if isinstance(item, LayeredMemoryItem):
                        parsed_items.append(item)
                    elif isinstance(item, dict):
                        parsed_items.append(LayeredMemoryItem.model_validate(item))
                    elif isinstance(item, str):
                        cleaned = item.strip()
                        if cleaned:
                            parsed_items.append(cleaned)
                    elif item is not None:
                        raise ValueError("layered_memories 元素必须为 LayeredMemoryItem 或字符串")
                layered_memories[str(k)] = parsed_items

    raw_kb_ids = turn_params.get("allowed_kb_ids") or []
    allowed_kb_ids: list[int] = []
    if isinstance(raw_kb_ids, list):
        for kid in raw_kb_ids:
            if kid is not None and not isinstance(kid, bool):
                try:
                    allowed_kb_ids.append(int(kid))
                except (TypeError, ValueError):
                    pass

    raw_kb_names = turn_params.get("kb_names")
    kb_names = (
        {str(k): str(v) for k, v in raw_kb_names.items() if v is not None}
        if isinstance(raw_kb_names, dict)
        else {}
    )

    tool_configs = [
        dict(c) for c in (turn_params.get("tool_configs") or []) if isinstance(c, dict)
    ]
    project_tasks_summary = [
        dict(t) for t in (turn_params.get("project_tasks_summary") or []) if isinstance(t, dict)
    ]
    raw_smart_home = turn_params.get("smart_home_summary")
    smart_home_summary = dict(raw_smart_home) if isinstance(raw_smart_home, dict) else {}
    raw_exec_mode = turn_params.get("execution_mode")
    execution_mode = (
        str(raw_exec_mode).strip() or None if raw_exec_mode is not None else None
    )
    entry_channel = str(turn_params.get("entry_channel") or "VOICE_WS").strip() or "VOICE_WS"

    return ChatRequest(
        user_id=user_id,
        username=username,
        user_role=user_role,
        conversation_id=conversation_id,
        messages=chat_messages,
        memories=memories,
        layered_memories=layered_memories,
        todos=todos,
        provider=provider,
        model=model,
        provider_config=provider_config,
        scene_key=scene_key,
        fallback_provider_config=fallback_provider_config,
        require_tools=require_tools,
        max_retries=max_retries,
        route_reason=route_reason,
        allowed_kb_ids=allowed_kb_ids,
        kb_names=kb_names,
        tool_configs=tool_configs,
        project_tasks_summary=project_tasks_summary,
        smart_home_summary=smart_home_summary,
        execution_mode=execution_mode,
        entry_channel=entry_channel,
    )


@app.websocket("/v1/voice/ws")
async def voice_ws(websocket: WebSocket) -> None:
    """Full-duplex WebSocket endpoint for streaming ASR -> LLM -> TTS with barge-in."""
    expected = settings.ai_internal_token.strip()
    if expected and websocket.headers.get("x-internal-token") != expected:
        await websocket.close(code=1008, reason="Invalid internal service token")
        return

    await websocket.accept()

    send_lock = asyncio.Lock()
    seen_turn_ids: OrderedDict[str, None] = OrderedDict()
    listening_turn_id: str | None = None
    listening_params: dict[str, Any] | None = None
    audio_buffer = bytearray()
    max_turn_bytes = max(1, settings.voice_max_turn_seconds) * 16000 * 2

    active_turn_id: str | None = None
    active_cancel_event: asyncio.Event | None = None
    active_task: asyncio.Task[None] | None = None

    async def safe_send_json(payload: dict[str, Any]) -> bool:
        try:
            async with send_lock:
                await websocket.send_json(payload)
            return True
        except (WebSocketDisconnect, RuntimeError):
            return False

    async def safe_send_bytes(data: bytes) -> bool:
        try:
            async with send_lock:
                await websocket.send_bytes(data)
            return True
        except (WebSocketDisconnect, RuntimeError):
            return False

    async def _cancel_running_turn() -> None:
        nonlocal active_task, active_cancel_event, active_turn_id
        if active_task is not None and not active_task.done():
            if active_cancel_event is not None:
                active_cancel_event.set()
            try:
                await asyncio.wait_for(active_task, timeout=0.5)
            except asyncio.TimeoutError:
                active_task.cancel()
                try:
                    await active_task
                except (asyncio.CancelledError, Exception):
                    pass
            except (asyncio.CancelledError, Exception):
                pass
        active_task = None
        active_cancel_event = None
        active_turn_id = None

    async def _process_voice_turn(
        turn_id: str,
        pcm_bytes: bytes,
        turn_params: dict[str, Any],
        cancel_event: asyncio.Event,
    ) -> None:
        nonlocal active_turn_id, active_cancel_event, active_task
        interrupted_sent = False

        async def emit_interrupted() -> None:
            nonlocal interrupted_sent
            if not interrupted_sent:
                interrupted_sent = True
                await safe_send_json({"type": "interrupted", "turnId": turn_id})

        try:
            if cancel_event.is_set():
                await emit_interrupted()
                return

            if not pcm_bytes:
                await safe_send_json(
                    {
                        "type": "error",
                        "turnId": turn_id,
                        "message": "未收到有效语音数据",
                    }
                )
                return

            asr = voice_router.resolve_asr(turn_params.get("asr_provider"))
            transcribe_kwargs: dict[str, Any] = {
                "sample_rate": 16000,
                "language": "zh",
            }
            try:
                asr_sig = inspect.signature(asr.transcribe)
                if "cancel_event" in asr_sig.parameters or any(
                    param.kind == inspect.Parameter.VAR_KEYWORD
                    for param in asr_sig.parameters.values()
                ):
                    transcribe_kwargs["cancel_event"] = cancel_event
            except (TypeError, ValueError):
                pass

            asr_task = asyncio.create_task(
                asr.transcribe(pcm_bytes, **transcribe_kwargs)
            )
            cancel_wait_task = asyncio.create_task(cancel_event.wait())
            try:
                done_tasks, _ = await asyncio.wait(
                    {asr_task, cancel_wait_task},
                    return_when=asyncio.FIRST_COMPLETED,
                )
                if cancel_wait_task in done_tasks or cancel_event.is_set():
                    if not asr_task.done():
                        asr_task.cancel()
                    await asyncio.gather(asr_task, return_exceptions=True)
                    await emit_interrupted()
                    return
                transcript = asr_task.result()
            except BaseException:
                if not asr_task.done():
                    asr_task.cancel()
                if not cancel_wait_task.done():
                    cancel_wait_task.cancel()
                await asyncio.gather(
                    asr_task, cancel_wait_task, return_exceptions=True
                )
                raise
            finally:
                if not cancel_wait_task.done():
                    cancel_wait_task.cancel()
                await asyncio.gather(cancel_wait_task, return_exceptions=True)

            if cancel_event.is_set():
                await emit_interrupted()
                return

            if not transcript or not transcript.strip():
                await safe_send_json(
                    {
                        "type": "error",
                        "turnId": turn_id,
                        "message": "未识别到有效语音内容",
                    }
                )
                return

            await safe_send_json(
                {"type": "asr_final", "turnId": turn_id, "text": transcript}
            )

            chat_req = _build_voice_chat_request(turn_params, transcript)
            tts = voice_router.resolve_tts(turn_params.get("tts_provider"))
            voice_name = (
                (turn_params.get("voice") or "").strip() or settings.voice_tts_voice
            )

            sentence_buffer = ""
            tts_started = False
            segment_index = 0
            done_payload: dict[str, Any] | None = None

            async def _speak_sentence(sentence_text: str) -> bool:
                nonlocal tts_started, segment_index
                clean_sentence = sentence_text.strip()
                if not clean_sentence:
                    return True
                segment_started = False
                async for audio_chunk in tts.synthesize_stream(
                    clean_sentence,
                    voice=voice_name,
                    cancel_event=cancel_event,
                ):
                    if cancel_event.is_set():
                        return False
                    if not audio_chunk:
                        continue
                    if not tts_started:
                        ok_start = await safe_send_json(
                            {
                                "type": "tts_start",
                                "turnId": turn_id,
                                "codec": tts.codec,
                                "sampleRate": tts.sample_rate,
                            }
                        )
                        if not ok_start:
                            return False
                        tts_started = True
                    if not segment_started:
                        ok_segment = await safe_send_json(
                            {
                                "type": "tts_segment",
                                "turnId": turn_id,
                                "segmentIndex": segment_index,
                                "codec": tts.codec,
                                "sampleRate": tts.sample_rate,
                                "text": clean_sentence,
                            }
                        )
                        if not ok_segment:
                            return False
                        segment_index += 1
                        segment_started = True
                    ok_bytes = await safe_send_bytes(audio_chunk)
                    if not ok_bytes:
                        return False
                return not cancel_event.is_set()

            async for event_name, payload in stream_chat_voice(
                chat_req, cancel_event=cancel_event
            ):
                if event_name == "interrupted":
                    await emit_interrupted()
                    return
                if event_name == "tool":
                    await safe_send_json(
                        {"type": "tool", "turnId": turn_id, "data": payload}
                    )
                elif event_name == "confirmation":
                    await safe_send_json(
                        {"type": "confirmation", "turnId": turn_id, "data": payload}
                    )
                elif event_name == "token":
                    text_chunk = payload.get("text", "")
                    if text_chunk:
                        await safe_send_json(
                            {"type": "llm_token", "turnId": turn_id, "text": text_chunk}
                        )
                        sentence_buffer += text_chunk
                        sentences, sentence_buffer = split_complete_sentences(
                            sentence_buffer
                        )
                        for sentence in sentences:
                            if not await _speak_sentence(sentence):
                                await emit_interrupted()
                                return
                elif event_name == "done":
                    done_payload = payload

            if cancel_event.is_set():
                await emit_interrupted()
                return

            if sentence_buffer.strip():
                if not await _speak_sentence(sentence_buffer.strip()):
                    await emit_interrupted()
                    return

            if cancel_event.is_set():
                await emit_interrupted()
                return

            if tts_started:
                await safe_send_json({"type": "tts_end", "turnId": turn_id})

            if done_payload is not None:
                await safe_send_json(
                    {"type": "done", "turnId": turn_id, "data": done_payload}
                )
        except asyncio.CancelledError:
            raise
        except Exception as exc:
            await safe_send_json(
                {
                    "type": "error",
                    "turnId": turn_id,
                    "message": f"语音处理异常：{exc}",
                }
            )
        finally:
            if active_turn_id == turn_id:
                active_turn_id = None
                active_cancel_event = None
                active_task = None

    try:
        while True:
            message = await websocket.receive()
            if message.get("type") == "websocket.disconnect":
                break

            raw_bytes = message.get("bytes")
            if raw_bytes is not None:
                if listening_turn_id is None:
                    await safe_send_json(
                        {
                            "type": "error",
                            "turnId": active_turn_id or "",
                            "message": "请先发送 start_turn 开始语音回合",
                        }
                    )
                    continue

                if len(audio_buffer) + len(raw_bytes) > max_turn_bytes:
                    exceeded_turn_id = listening_turn_id
                    audio_buffer.clear()
                    listening_turn_id = None
                    listening_params = None
                    await safe_send_json(
                        {
                            "type": "error",
                            "turnId": exceeded_turn_id,
                            "message": "单轮语音时长超过限制",
                        }
                    )
                    continue

                audio_buffer.extend(raw_bytes)
                continue

            raw_text = message.get("text")
            if raw_text is None:
                continue

            try:
                payload = json.loads(raw_text)
            except json.JSONDecodeError:
                await safe_send_json(
                    {
                        "type": "error",
                        "turnId": "",
                        "message": "消息格式错误，请发送合法的 JSON 对象",
                    }
                )
                continue

            if not isinstance(payload, dict):
                await safe_send_json(
                    {
                        "type": "error",
                        "turnId": "",
                        "message": "消息格式错误，请发送 JSON 对象",
                    }
                )
                continue

            msg_type = payload.get("type")
            if not isinstance(msg_type, str) or not msg_type.strip():
                await safe_send_json(
                    {
                        "type": "error",
                        "turnId": str(payload.get("turnId") or ""),
                        "message": "缺少消息类型 type 字段",
                    }
                )
                continue

            msg_type = msg_type.strip()

            if msg_type == "ping":
                await safe_send_json({"type": "pong"})
                continue

            if msg_type == "start_turn":
                turn_id = payload.get("turnId")
                if not isinstance(turn_id, str) or not turn_id.strip():
                    await safe_send_json(
                        {
                            "type": "error",
                            "turnId": "",
                            "message": "缺少有效的 turnId",
                        }
                    )
                    continue
                turn_id = turn_id.strip()

                if turn_id in seen_turn_ids:
                    await safe_send_json(
                        {
                            "type": "error",
                            "turnId": turn_id,
                            "message": "重复的 turnId 请求，已忽略",
                        }
                    )
                    continue

                # Validate optional context collections before altering turn state.
                for list_field in ("messages", "memories", "todos"):
                    val = payload.get(list_field)
                    if val is not None and not isinstance(val, list):
                        await safe_send_json(
                            {
                                "type": "error",
                                "turnId": turn_id,
                                "message": f"参数 {list_field} 格式错误，应为数组",
                            }
                        )
                        break
                else:
                    seen_turn_ids[turn_id] = None
                    if len(seen_turn_ids) > MAX_SEEN_TURN_IDS:
                        seen_turn_ids.popitem(last=False)

                    await _cancel_running_turn()

                    listening_turn_id = turn_id
                    audio_buffer.clear()
                    listening_params = {
                        "conversationId": payload.get("conversationId"),
                        "mode": payload.get("mode"),
                        "provider": payload.get("provider"),
                        "model": payload.get("model"),
                        "user_id": payload.get("user_id"),
                        "username": payload.get("username"),
                        "user_role": payload.get("user_role"),
                        "messages": payload.get("messages"),
                        "memories": payload.get("memories"),
                        "todos": payload.get("todos"),
                        "asr_provider": payload.get("asr_provider"),
                        "tts_provider": payload.get("tts_provider"),
                        "voice": payload.get("voice"),
                        "scene_key": payload.get("scene_key"),
                        "route_reason": payload.get("route_reason"),
                        "max_retries": payload.get("max_retries"),
                        "require_tools": payload.get("require_tools"),
                        "provider_config": payload.get("provider_config"),
                        "fallback_provider_config": payload.get("fallback_provider_config"),
                        "layered_memories": payload.get("layered_memories"),
                        "allowed_kb_ids": payload.get("allowed_kb_ids"),
                        "kb_names": payload.get("kb_names"),
                        "tool_configs": payload.get("tool_configs"),
                        "project_tasks_summary": payload.get("project_tasks_summary"),
                        "smart_home_summary": payload.get("smart_home_summary"),
                        "execution_mode": payload.get("execution_mode"),
                        "entry_channel": payload.get("entry_channel") or "VOICE_WS",
                    }
                continue

            if msg_type == "end_utterance":
                turn_id = payload.get("turnId")
                if not isinstance(turn_id, str) or not turn_id.strip():
                    await safe_send_json(
                        {
                            "type": "error",
                            "turnId": "",
                            "message": "缺少有效的 turnId",
                        }
                    )
                    continue
                turn_id = turn_id.strip()

                if listening_turn_id is None or turn_id != listening_turn_id:
                    await safe_send_json(
                        {
                            "type": "error",
                            "turnId": turn_id,
                            "message": "当前没有匹配的活跃语音回合，请先发送 start_turn",
                        }
                    )
                    continue

                pcm_bytes = bytes(audio_buffer)
                turn_params = listening_params or {}
                listening_turn_id = None
                listening_params = None
                audio_buffer.clear()

                await _cancel_running_turn()

                cancel_event = asyncio.Event()
                active_turn_id = turn_id
                active_cancel_event = cancel_event
                active_task = asyncio.create_task(
                    _process_voice_turn(turn_id, pcm_bytes, turn_params, cancel_event)
                )
                continue

            if msg_type in ("barge_in", "cancel"):
                turn_id = payload.get("turnId")
                if turn_id is not None and not isinstance(turn_id, str):
                    await safe_send_json(
                        {
                            "type": "error",
                            "turnId": "",
                            "message": "turnId 格式错误",
                        }
                    )
                    continue

                if active_task is not None and not active_task.done():
                    if not turn_id or turn_id == active_turn_id:
                        if active_cancel_event is not None:
                            active_cancel_event.set()
                    else:
                        await safe_send_json(
                            {
                                "type": "error",
                                "turnId": turn_id,
                                "message": "未找到匹配的运行中语音回合",
                            }
                        )
                elif listening_turn_id is not None:
                    if not turn_id or turn_id == listening_turn_id:
                        cancelled_id = listening_turn_id
                        listening_turn_id = None
                        listening_params = None
                        audio_buffer.clear()
                        await safe_send_json(
                            {"type": "interrupted", "turnId": cancelled_id}
                        )
                    else:
                        await safe_send_json(
                            {
                                "type": "error",
                                "turnId": turn_id,
                                "message": "未找到匹配的活跃语音回合",
                            }
                        )
                elif turn_id and turn_id in seen_turn_ids:
                    # Stale barge_in/cancel for an already finished turn; ignore cleanly.
                    continue
                else:
                    await safe_send_json(
                        {
                            "type": "error",
                            "turnId": turn_id or "",
                            "message": "当前没有可中断的语音回合",
                        }
                    )
                continue

            await safe_send_json(
                {
                    "type": "error",
                    "turnId": str(payload.get("turnId") or ""),
                    "message": f"未知的消息类型：{msg_type}",
                }
            )
    except WebSocketDisconnect:
        pass
    finally:
        if active_cancel_event is not None:
            active_cancel_event.set()
        if active_task is not None and not active_task.done():
            active_task.cancel()
            try:
                await active_task
            except (asyncio.CancelledError, Exception):
                pass
