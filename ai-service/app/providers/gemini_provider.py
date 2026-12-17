import asyncio
import time
from typing import Any, AsyncIterator

import httpx

from app.models.schemas import ModelCapabilities
from app.providers.base import ModelProvider, ProviderResult


class GeminiProvider(ModelProvider):
    """Google Gemini REST API adapter."""

    def __init__(
        self,
        name: str = "gemini",
        api_key: str = "",
        base_url: str = "https://generativelanguage.googleapis.com/v1beta",
        default_model: str = "gemini-2.0-flash",
        temperature: float = 0.7,
        max_tokens: int | None = None,
        max_retries: int = 1,
        capabilities: ModelCapabilities | None = None,
    ) -> None:
        self.name = name
        self.api_key = (api_key or "").strip()
        self.base_url = (base_url or "https://generativelanguage.googleapis.com/v1beta").strip().rstrip("/")
        self.default_model = (default_model or "gemini-2.0-flash").strip()
        self.temperature = temperature
        self.max_tokens = max_tokens or 2048
        self.max_retries = max(0, min(2, max_retries))
        self.capabilities = capabilities or ModelCapabilities(
            streaming=True,
            tools=True,
            vision=True,
            json_mode=True,
            max_context_tokens=1000000,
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

        target_model = (model or self.default_model).strip()
        system_texts: list[str] = []
        contents: list[dict[str, Any]] = []
        for m in messages:
            role = m.get("role", "user")
            text = str(m.get("content") or "")
            if role == "system":
                if text:
                    system_texts.append(text)
            elif role == "assistant":
                contents.append({"role": "model", "parts": [{"text": text}]})
            else:
                contents.append({"role": "user", "parts": [{"text": text}]})

        payload: dict[str, Any] = {
            "contents": contents or [{"role": "user", "parts": [{"text": "Hello"}]}],
            "generationConfig": {
                "temperature": self.temperature if temperature is None else temperature,
                "maxOutputTokens": max_tokens if max_tokens is not None else self.max_tokens,
            },
        }
        if system_texts:
            payload["systemInstruction"] = {"parts": [{"text": "\n\n".join(system_texts)}]}

        endpoint = f"{self.base_url}/models/{target_model}:generateContent"
        params = {"key": self.api_key}

        last_exc: Exception | None = None
        for attempt in range(self.max_retries + 1):
            try:
                async with httpx.AsyncClient(timeout=45.0) as client:
                    resp = await client.post(endpoint, params=params, json=payload)
                resp.raise_for_status()
                data = resp.json()
                candidates = data.get("candidates") or []
                text_out = ""
                if candidates:
                    parts = (candidates[0].get("content") or {}).get("parts") or []
                    text_out = "".join(str(p.get("text") or "") for p in parts)
                usage = data.get("usageMetadata") or {}
                pt = int(usage.get("promptTokenCount") or 0)
                ct = int(usage.get("candidatesTokenCount") or 0)
                return ProviderResult(
                    content=text_out,
                    tool_calls=None,
                    prompt_tokens=pt,
                    completion_tokens=ct,
                    total_tokens=pt + ct,
                )
            except Exception as exc:
                last_exc = exc
                if attempt < self.max_retries:
                    await asyncio.sleep(0.4 * (attempt + 1))
        raise RuntimeError(f"Gemini 调用失败：{last_exc}")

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
                "message": "Gemini 未配置 API Key",
            }
        try:
            await self.complete([{"role": "user", "content": "ping"}], model=model, max_tokens=16)
            return {
                "ok": True,
                "provider": self.name,
                "model": model or self.default_model,
                "latency_ms": int((time.perf_counter() - started) * 1000),
                "message": "Gemini 连接测活成功",
            }
        except Exception as exc:
            return {
                "ok": False,
                "provider": self.name,
                "model": model or self.default_model,
                "latency_ms": int((time.perf_counter() - started) * 1000),
                "message": str(exc),
            }
