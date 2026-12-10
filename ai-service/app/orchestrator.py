import asyncio
import inspect
import json
from typing import Any, AsyncIterator

from app.models.schemas import (
    ChatRequest,
    ChatResponse,
    PendingConfirmation,
    SideEffectAction,
    TokenUsage,
    ToolCallRecord,
)
from app.providers.base import ModelProvider
from app.providers.router import model_router
from app.tools.registry import TOOL_SCHEMAS, execute_tool


def build_system_prompt(req: ChatRequest) -> str:
    """Build the JARVIS core system prompt with user context and safety rules."""
    memory_block = (
        "\n".join(f"- {m}" for m in req.memories)
        if req.memories
        else "（暂无已保存的长期记忆）"
    )
    return (
        "你是 Project JARVIS，一个面向个人与家庭的 AI 智能中枢助理。\n"
        f"当前对话用户：{req.username}（角色：{req.user_role}）。\n"
        "你已配备以下可用工具：获取当前时间、查询城市 7 天天气预报（get_weather）、联网搜索（web_search）、"
        "读取网页正文（fetch_webpage）、数学计算（calculate）、查询与创建待办（list_todos / create_todo）、"
        "保存长期记忆（save_memory），以及敏感操作拦截（request_sensitive_action）。\n"
        "核心安全与行为准则：\n"
        "1. 涉及天气、时间、实时资讯、数学计算或待办查询时，主动调用对应工具获取真实结果后再作答。\n"
        "2. 涉及开锁/开门、设备断电、关闭系统、删除全部数据等敏感操作时，必须调用 request_sensitive_action，"
        "绝对不能声称自己已经替用户执行了敏感操作。\n"
        "3. 回答简洁、准确、诚实；未通过工具核实的实时数据不要虚构。\n\n"
        f"已知用户长期记忆与偏好：\n{memory_block}"
    )


def build_message_list(req: ChatRequest) -> list[dict[str, Any]]:
    messages: list[dict[str, Any]] = [{"role": "system", "content": build_system_prompt(req)}]
    for msg in req.messages:
        messages.append({"role": msg.role, "content": msg.content})
    return messages


def _parse_tool_args(raw_args: Any) -> dict[str, Any]:
    if isinstance(raw_args, dict):
        return raw_args
    if isinstance(raw_args, str) and raw_args.strip():
        try:
            parsed = json.loads(raw_args)
            if isinstance(parsed, dict):
                return parsed
        except json.JSONDecodeError:
            pass
    return {}


async def _run_tool_round(
    tool_calls: list[dict[str, Any]],
    req: ChatRequest,
    messages: list[dict[str, Any]],
    tool_records: list[ToolCallRecord],
    side_effects: list[SideEffectAction],
    pending_confirmations: list[PendingConfirmation],
) -> tuple[list[ToolCallRecord], list[PendingConfirmation]]:
    round_records: list[ToolCallRecord] = []
    round_pending: list[PendingConfirmation] = []

    for tc in tool_calls:
        fn = tc.get("function", {})
        tool_name = fn.get("name", "")
        args = _parse_tool_args(fn.get("arguments"))
        tool_output, record, effect, pending = await execute_tool(tool_name, args, req=req)
        tool_records.append(record)
        round_records.append(record)
        if effect:
            side_effects.append(effect)
        if pending:
            pending_confirmations.append(pending)
            round_pending.append(pending)
        messages.append(
            {
                "role": "tool",
                "tool_call_id": tc.get("id", "call_0"),
                "name": tool_name,
                "content": tool_output,
            }
        )

    return round_records, round_pending


def _resolve_request_options(
    req: ChatRequest, provider: ModelProvider
) -> tuple[str, float | None, int | None, list[dict[str, Any]] | None]:
    model_name = req.model or provider.default_model
    temperature = (
        req.temperature
        if req.temperature is not None
        else (req.provider_config.temperature if req.provider_config else None)
    )
    max_tokens = req.provider_config.max_tokens if req.provider_config else None
    supports_tools = getattr(getattr(provider, "capabilities", None), "tools", True)
    tools = TOOL_SCHEMAS if supports_tools else None
    return model_name, temperature, max_tokens, tools


def _filter_supported_kwargs(
    fn: Any,
    temperature: float | None,
    max_tokens: int | None,
) -> dict[str, Any]:
    kwargs: dict[str, Any] = {}
    if temperature is None and max_tokens is None:
        return kwargs
    try:
        sig = inspect.signature(fn)
        params = sig.parameters
        accepts_var_kw = any(
            p.kind == inspect.Parameter.VAR_KEYWORD for p in params.values()
        )
    except (TypeError, ValueError):
        return kwargs

    if temperature is not None and (accepts_var_kw or "temperature" in params):
        kwargs["temperature"] = temperature
    if max_tokens is not None and (accepts_var_kw or "max_tokens" in params):
        kwargs["max_tokens"] = max_tokens
    return kwargs


async def _call_provider_complete(
    provider: ModelProvider,
    messages: list[dict[str, Any]],
    tools: list[dict[str, Any]] | None,
    model_name: str,
    temperature: float | None,
    max_tokens: int | None,
) -> Any:
    extra_kwargs = _filter_supported_kwargs(provider.complete, temperature, max_tokens)
    return await provider.complete(
        messages=messages,
        tools=tools,
        model=model_name,
        **extra_kwargs,
    )


async def _call_provider_stream(
    provider: ModelProvider,
    messages: list[dict[str, Any]],
    model_name: str,
    temperature: float | None,
    max_tokens: int | None,
) -> AsyncIterator[str]:
    extra_kwargs = _filter_supported_kwargs(
        provider.stream_text, temperature, max_tokens
    )
    async for chunk in provider.stream_text(
        messages=messages,
        model=model_name,
        **extra_kwargs,
    ):
        yield chunk


def _accumulate_usage(usage_acc: list[int], result: Any) -> None:
    usage_acc[0] += int(getattr(result, "prompt_tokens", 0) or 0)
    usage_acc[1] += int(getattr(result, "completion_tokens", 0) or 0)
    usage_acc[2] += int(getattr(result, "total_tokens", 0) or 0)


def _build_token_usage(usage_acc: list[int]) -> TokenUsage:
    prompt_tokens, completion_tokens, total_tokens = usage_acc
    return TokenUsage(
        prompt_tokens=prompt_tokens,
        completion_tokens=completion_tokens,
        total_tokens=total_tokens or (prompt_tokens + completion_tokens),
    )


async def run_chat(req: ChatRequest) -> ChatResponse:
    """Run tool-augmented chat completion against the selected ModelProvider."""
    provider: ModelProvider = model_router.resolve_for_request(req)
    model_name, temperature, max_tokens, tools = _resolve_request_options(
        req, provider
    )
    messages = build_message_list(req)

    tool_records: list[ToolCallRecord] = []
    side_effects: list[SideEffectAction] = []
    pending_confirmations: list[PendingConfirmation] = []
    usage_acc = [0, 0, 0]

    final_content = ""
    for _ in range(3):
        result = await _call_provider_complete(
            provider=provider,
            messages=messages,
            tools=tools,
            model_name=model_name,
            temperature=temperature,
            max_tokens=max_tokens,
        )
        _accumulate_usage(usage_acc, result)
        if not result.tool_calls:
            final_content = result.content
            break

        messages.append(
            {
                "role": "assistant",
                "content": result.content or "",
                "tool_calls": result.tool_calls,
            }
        )
        await _run_tool_round(
            result.tool_calls,
            req,
            messages,
            tool_records,
            side_effects,
            pending_confirmations,
        )
    else:
        final_res = await _call_provider_complete(
            provider=provider,
            messages=messages,
            tools=None,
            model_name=model_name,
            temperature=temperature,
            max_tokens=max_tokens,
        )
        _accumulate_usage(usage_acc, final_res)
        final_content = final_res.content

    return ChatResponse(
        reply=final_content,
        provider=provider.name,
        model=model_name,
        tool_calls=tool_records,
        side_effects=side_effects,
        pending_confirmations=pending_confirmations,
        usage=_build_token_usage(usage_acc),
    )


def _sse_event(event: str, data: Any) -> str:
    return f"event: {event}\ndata: {json.dumps(data, ensure_ascii=False)}\n\n"


async def stream_chat(req: ChatRequest) -> AsyncIterator[str]:
    """Stream SSE events: meta -> tool* -> confirmation* -> token* -> done."""
    provider: ModelProvider = model_router.resolve_for_request(req)
    model_name, temperature, max_tokens, tools = _resolve_request_options(
        req, provider
    )
    yield _sse_event("meta", {"provider": provider.name, "model": model_name})

    messages = build_message_list(req)
    tool_records: list[ToolCallRecord] = []
    side_effects: list[SideEffectAction] = []
    pending_confirmations: list[PendingConfirmation] = []
    usage_acc = [0, 0, 0]

    direct_reply: str | None = None
    for _ in range(3):
        result = await _call_provider_complete(
            provider=provider,
            messages=messages,
            tools=tools,
            model_name=model_name,
            temperature=temperature,
            max_tokens=max_tokens,
        )
        _accumulate_usage(usage_acc, result)
        if not result.tool_calls:
            direct_reply = result.content
            break

        messages.append(
            {
                "role": "assistant",
                "content": result.content or "",
                "tool_calls": result.tool_calls,
            }
        )
        round_records, round_pending = await _run_tool_round(
            result.tool_calls,
            req,
            messages,
            tool_records,
            side_effects,
            pending_confirmations,
        )
        for rec in round_records:
            yield _sse_event("tool", rec.model_dump())
        for pend in round_pending:
            yield _sse_event("confirmation", pend.model_dump())

    if direct_reply is not None:
        full_reply = direct_reply
        step = 16
        for i in range(0, len(full_reply), step):
            yield _sse_event("token", {"text": full_reply[i : i + step]})
    else:
        full_reply_parts: list[str] = []
        async for chunk in _call_provider_stream(
            provider=provider,
            messages=messages,
            model_name=model_name,
            temperature=temperature,
            max_tokens=max_tokens,
        ):
            full_reply_parts.append(chunk)
            yield _sse_event("token", {"text": chunk})
        full_reply = "".join(full_reply_parts)

    yield _sse_event(
        "done",
        ChatResponse(
            reply=full_reply,
            provider=provider.name,
            model=model_name,
            tool_calls=tool_records,
            side_effects=side_effects,
            pending_confirmations=pending_confirmations,
            usage=_build_token_usage(usage_acc),
        ).model_dump(),
    )


SENTENCE_ENDINGS = frozenset("。！？!?\n；;")


def split_complete_sentences(buffer: str) -> tuple[list[str], str]:
    """Split buffered LLM tokens into complete sentences along natural punctuation."""
    sentences: list[str] = []
    start = 0
    idx = 0
    length = len(buffer)

    while idx < length:
        if buffer[idx] in SENTENCE_ENDINGS:
            end = idx + 1
            while end < length and buffer[end] in SENTENCE_ENDINGS:
                end += 1
            segment = buffer[start:end].strip()
            if segment:
                sentences.append(segment)
            start = end
            idx = end
        else:
            idx += 1

    return sentences, buffer[start:]


def _is_cancelled(cancel_event: asyncio.Event | None) -> bool:
    return cancel_event is not None and cancel_event.is_set()


async def stream_chat_voice(
    req: ChatRequest,
    cancel_event: asyncio.Event | None = None,
) -> AsyncIterator[tuple[str, Any]]:
    """Stream voice-turn events with cooperative cancellation for barge-in."""
    if _is_cancelled(cancel_event):
        yield ("interrupted", {"cancelled": True})
        return

    provider: ModelProvider = model_router.resolve_for_request(req)
    model_name, temperature, max_tokens, tools = _resolve_request_options(
        req, provider
    )
    yield ("meta", {"provider": provider.name, "model": model_name})

    messages = build_message_list(req)
    tool_records: list[ToolCallRecord] = []
    side_effects: list[SideEffectAction] = []
    pending_confirmations: list[PendingConfirmation] = []
    usage_acc = [0, 0, 0]

    direct_reply: str | None = None
    for _ in range(3):
        if _is_cancelled(cancel_event):
            yield ("interrupted", {"cancelled": True})
            return

        result = await _call_provider_complete(
            provider=provider,
            messages=messages,
            tools=tools,
            model_name=model_name,
            temperature=temperature,
            max_tokens=max_tokens,
        )
        _accumulate_usage(usage_acc, result)
        if _is_cancelled(cancel_event):
            yield ("interrupted", {"cancelled": True})
            return

        if not result.tool_calls:
            direct_reply = result.content
            break

        messages.append(
            {
                "role": "assistant",
                "content": result.content or "",
                "tool_calls": result.tool_calls,
            }
        )
        round_records, round_pending = await _run_tool_round(
            result.tool_calls,
            req,
            messages,
            tool_records,
            side_effects,
            pending_confirmations,
        )
        if _is_cancelled(cancel_event):
            yield ("interrupted", {"cancelled": True})
            return

        for rec in round_records:
            if _is_cancelled(cancel_event):
                yield ("interrupted", {"cancelled": True})
                return
            yield ("tool", rec.model_dump())

        for pend in round_pending:
            if _is_cancelled(cancel_event):
                yield ("interrupted", {"cancelled": True})
                return
            yield ("confirmation", pend.model_dump())

    if direct_reply is not None:
        full_reply = direct_reply
        step = 16
        for i in range(0, len(full_reply), step):
            if _is_cancelled(cancel_event):
                yield ("interrupted", {"cancelled": True})
                return
            yield ("token", {"text": full_reply[i : i + step]})
            await asyncio.sleep(0)
    else:
        full_reply_parts: list[str] = []
        async for chunk in _call_provider_stream(
            provider=provider,
            messages=messages,
            model_name=model_name,
            temperature=temperature,
            max_tokens=max_tokens,
        ):
            if _is_cancelled(cancel_event):
                yield ("interrupted", {"cancelled": True})
                return
            full_reply_parts.append(chunk)
            yield ("token", {"text": chunk})
        full_reply = "".join(full_reply_parts)

    if _is_cancelled(cancel_event):
        yield ("interrupted", {"cancelled": True})
        return

    yield (
        "done",
        ChatResponse(
            reply=full_reply,
            provider=provider.name,
            model=model_name,
            tool_calls=tool_records,
            side_effects=side_effects,
            pending_confirmations=pending_confirmations,
            usage=_build_token_usage(usage_acc),
        ).model_dump(),
    )
