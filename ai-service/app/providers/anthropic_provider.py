import asyncio
import json
import time
from typing import Any, AsyncIterator

import httpx

from app.models.schemas import ModelCapabilities
from app.providers.base import ModelProvider, ProviderResult


class AnthropicProvider(ModelProvider):
    """Anthropic Claude Messages API adapter with tool-calling support."""

    def __init__(
        self,
        name: str = "claude",
        api_key: str = "",
        base_url: str = "https://api.anthropic.com",
        default_model: str = "claude-3-5-sonnet-20241022",
        temperature: float = 0.7,
        max_tokens: int | None = None,
        max_retries: int = 1,
        capabilities: ModelCapabilities | None = None,
    ) -> None:
        self.name = name
        self.api_key = (api_key or "").strip()
        self.base_url = (base_url or "https://api.anthropic.com").strip().rstrip("/")
        self.default_model = (default_model or "claude-3-5-sonnet-20241022").strip()
        self.temperature = temperature
        self.max_tokens = max_tokens or 2048
        self.max_retries = max(0, min(2, max_retries))
        self.capabilities = capabilities or ModelCapabilities(
            streaming=True,
            tools=True,
            vision=True,
            json_mode=False,
            max_context_tokens=200000,
        )

    def is_configured(self) -> bool:
        return bool(self.api_key and self.base_url and self.default_model)

    async def complete(
        self,
        messages: list[dict[str, Any]],
        tools: list[dict[str, Any]] | None = None,
        model: str | None = None,
        temperature: float | None = None,
        max_tokens: int | None = None,
    ) -> ProviderResult:
        if not self.is_configured():
            raise RuntimeError(f"Provider '{self.name}' is not configured.")

        system_parts: list[str] = []
        converted: list[dict[str, Any]] = []
        for m in messages:
            role = m.get("role", "user")
            content = str(m.get("content") or "")
            if role == "system":
                if content:
                    system_parts.append(content)
            elif role == "assistant":
                converted.append({"role": "assistant", "content": content})
            elif role == "tool":
                converted.append({"role": "user", "content": f"[Tool Result]\n{content}"})
            else:
                converted.append({"role": "user", "content": content})

        payload: dict[str, Any] = {
            "model": (model or self.default_model).strip(),
            "max_tokens": max_tokens if max_tokens is not None else self.max_tokens,
            "temperature": self.temperature if temperature is None else temperature,
            "messages": converted or [{"role": "user", "content": "Hello"}],
        }
        if system_parts:
            payload["system"] = "\n\n".join(system_parts)
        if tools and self.capabilities.tools:
            payload["tools"] = [
                {
                    "name": t["function"]["name"],
                    "description": t["function"].get("description", ""),
                    "input_schema": t["function"].get("parameters", {"type": "object", "properties": {}}),
                }
                for t in tools
                if "function" in t
            ]

        headers = {
            "x-api-key": self.api_key,
            "anthropic-version": "2023-06-01",
            "content-type": "application/json",
        }
        endpoint = f"{self.base_url}/v1/messages"

        last_exc: Exception | None = None
        for attempt in range(self.max_retries + 1):
            try:
                async with httpx.AsyncClient(timeout=45.0) as client:
                    resp = await client.post(endpoint, headers=headers, json=payload)
                resp.raise_for_status()
                data = resp.json()
                text_chunks: list[str] = []
                tool_calls: list[dict[str, Any]] = []
                for blk in data.get("content", []):
                    if blk.get("type") == "text":
                        text_chunks.append(blk.get("text", ""))
                    elif blk.get("type") == "tool_use":
                        tool_calls.append(
                            {
                                "id": blk.get("id", "claude_tool"),
                                "type": "function",
                                "function": {
                                    "name": blk.get("name", ""),
                                    "arguments": json.dumps(blk.get("input") or {}, ensure_ascii=False),
                                },
                            }
                        )
                usage = data.get("usage") or {}
                pt = int(usage.get("input_tokens") or 0)
                ct = int(usage.get("output_tokens") or 0)
                return ProviderResult(
                    content="".join(text_chunks),
                    tool_calls=tool_calls or None,
                    prompt_tokens=pt,
                    completion_tokens=ct,
                    total_tokens=pt + ct,
                )
            except Exception as exc:
                last_exc = exc
                if attempt < self.max_retries:
                    await asyncio.sleep(0.4 * (attempt + 1))
        raise RuntimeError(f"Claude 调用失败：{last_exc}")

    async def stream_text(
        self,
        messages: list[dict[str, Any]],
        model: str | None = None,
        temperature: float | None = None,
        max_tokens: int | None = None,
    ) -> AsyncIterator[str]:
        res = await self.complete(
            messages=messages,
            model=model,
            temperature=temperature,
            max_tokens=max_tokens,
        )
        if res.content:
            yield res.content

    async def test_connection(self, model: str | None = None) -> dict[str, Any]:
        started = time.perf_counter()
        if not self.is_configured():
            return {
                "ok": False,
                "provider": self.name,
                "model": model or self.default_model,
                "latency_ms": 0,
                "message": "Claude 未配置 API Key",
            }
        try:
            await self.complete([{"role": "user", "content": "ping"}], model=model, max_tokens=16)
            return {
                "ok": True,
                "provider": self.name,
                "model": model or self.default_model,
                "latency_ms": int((time.perf_counter() - started) * 1000),
                "message": "Claude 连接测活成功",
            }
        except Exception as exc:
            return {
                "ok": False,
                "provider": self.name,
                "model": model or self.default_model,
                "latency_ms": int((time.perf_counter() - started) * 1000),
                "message": str(exc),
            }
