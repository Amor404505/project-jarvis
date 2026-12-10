import asyncio
import json
import time
from typing import Any, AsyncIterator
import httpx

from app.models.schemas import ModelCapabilities
from app.providers.base import ModelProvider, ProviderResult

_RETRYABLE_STATUS_CODES = frozenset({429, 500, 502, 503, 504})


class OpenAICompatProvider(ModelProvider):
    """Adapter for OpenAI-compatible APIs (DeepSeek, OpenAI, Ollama)."""

    def __init__(
        self,
        name: str,
        api_key: str,
        base_url: str,
        default_model: str,
        require_api_key: bool = True,
        temperature: float = 0.7,
        max_tokens: int | None = None,
        timeout_seconds: float = 60.0,
        max_retries: int = 1,
        capabilities: ModelCapabilities | None = None,
    ) -> None:
        self.name = name
        self.api_key = api_key.strip()
        self.base_url = base_url.strip().rstrip("/")
        self.default_model = default_model.strip()
        self.require_api_key = require_api_key
        self.temperature = temperature
        self.max_tokens = max_tokens
        self.timeout_seconds = max(1.0, timeout_seconds)
        self.max_retries = max(0, max_retries)
        self.capabilities = capabilities or ModelCapabilities()
        self.last_stream_usage: dict[str, int] | None = None

    def is_configured(self) -> bool:
        if not self.require_api_key:
            return bool(self.base_url)
        return bool(self.api_key and self.base_url)

    def _headers(self) -> dict[str, str]:
        headers = {"Content-Type": "application/json"}
        if self.api_key:
            headers["Authorization"] = f"Bearer {self.api_key}"
        return headers

    def _sanitize_text(self, text: str) -> str:
        if not text:
            return ""
        sanitized = text
        if self.api_key:
            sanitized = sanitized.replace(self.api_key, "***")
        return sanitized

    def _extract_error_detail(self, resp: httpx.Response) -> str:
        try:
            body = resp.json()
            if isinstance(body, dict):
                err = body.get("error")
                if isinstance(err, dict) and err.get("message"):
                    return self._sanitize_text(str(err["message"]))[:200]
                if body.get("message"):
                    return self._sanitize_text(str(body["message"]))[:200]
        except Exception:
            pass
        text = self._sanitize_text(resp.text.strip())
        return text[:200]

    def _validate_ready(self) -> None:
        if not self.base_url:
            raise RuntimeError("模型服务地址（base_url）未配置")
        if self.require_api_key and not self.api_key:
            raise RuntimeError("模型 API Key 未配置")

    def _build_chat_payload(
        self,
        messages: list[dict[str, Any]],
        stream: bool,
        tools: list[dict[str, Any]] | None = None,
        model: str | None = None,
        temperature: float | None = None,
        max_tokens: int | None = None,
    ) -> dict[str, Any]:
        payload: dict[str, Any] = {
            "model": model or self.default_model,
            "messages": messages,
            "stream": stream,
        }
        effective_temp = self.temperature if temperature is None else temperature
        if effective_temp is not None:
            payload["temperature"] = effective_temp

        effective_max_tokens = self.max_tokens if max_tokens is None else max_tokens
        if effective_max_tokens is not None:
            payload["max_tokens"] = effective_max_tokens

        if tools and self.capabilities.tools:
            payload["tools"] = tools
            payload["tool_choice"] = "auto"

        return payload

    async def complete(
        self,
        messages: list[dict[str, Any]],
        tools: list[dict[str, Any]] | None = None,
        model: str | None = None,
        temperature: float | None = None,
        max_tokens: int | None = None,
    ) -> ProviderResult:
        self._validate_ready()
        payload = self._build_chat_payload(
            messages=messages,
            stream=False,
            tools=tools,
            model=model,
            temperature=temperature,
            max_tokens=max_tokens,
        )

        last_error: Exception | None = None
        async with httpx.AsyncClient(timeout=self.timeout_seconds) as client:
            for attempt in range(self.max_retries + 1):
                try:
                    resp = await client.post(
                        f"{self.base_url}/chat/completions",
                        headers=self._headers(),
                        json=payload,
                    )
                except httpx.TimeoutException as exc:
                    last_error = RuntimeError("模型服务响应超时，请稍后重试")
                    if attempt < self.max_retries:
                        await asyncio.sleep(0.05 * (attempt + 1))
                        continue
                    raise last_error from exc
                except httpx.RequestError as exc:
                    detail = self._sanitize_text(str(exc)) or type(exc).__name__
                    last_error = RuntimeError(f"模型服务网络连接失败：{detail}")
                    if attempt < self.max_retries:
                        await asyncio.sleep(0.05 * (attempt + 1))
                        continue
                    raise last_error from exc

                if resp.status_code in (401, 403):
                    raise RuntimeError("模型 API 鉴权失败，请检查 API Key")

                if resp.status_code in _RETRYABLE_STATUS_CODES or resp.status_code >= 500:
                    last_error = RuntimeError(
                        f"模型服务暂不可用（HTTP {resp.status_code}）"
                    )
                    if attempt < self.max_retries:
                        await asyncio.sleep(0.05 * (attempt + 1))
                        continue
                    raise last_error

                if resp.status_code >= 400:
                    detail = self._extract_error_detail(resp)
                    msg = (
                        f"模型请求失败（HTTP {resp.status_code}）：{detail}"
                        if detail
                        else f"模型请求失败（HTTP {resp.status_code}）"
                    )
                    raise RuntimeError(msg)

                data = resp.json()
                choice = data["choices"][0]["message"]
                usage = data.get("usage") or {}
                prompt_tokens = int(usage.get("prompt_tokens") or 0)
                completion_tokens = int(usage.get("completion_tokens") or 0)
                total_tokens = int(
                    usage.get("total_tokens") or (prompt_tokens + completion_tokens)
                )
                return ProviderResult(
                    content=choice.get("content") or "",
                    tool_calls=choice.get("tool_calls") or [],
                    prompt_tokens=prompt_tokens,
                    completion_tokens=completion_tokens,
                    total_tokens=total_tokens,
                )

        if last_error is not None:
            raise last_error
        raise RuntimeError("模型服务请求失败")

    async def stream_text(
        self,
        messages: list[dict[str, Any]],
        model: str | None = None,
        temperature: float | None = None,
        max_tokens: int | None = None,
        usage_out: dict[str, int] | None = None,
    ) -> AsyncIterator[str]:
        self._validate_ready()
        self.last_stream_usage = None
        if usage_out is not None:
            usage_out.clear()

        if not self.capabilities.streaming:
            res = await self.complete(
                messages=messages,
                tools=None,
                model=model,
                temperature=temperature,
                max_tokens=max_tokens,
            )
            parsed_usage = {
                "prompt_tokens": int(res.prompt_tokens or 0),
                "completion_tokens": int(res.completion_tokens or 0),
                "total_tokens": int(res.total_tokens or (res.prompt_tokens + res.completion_tokens)),
            }
            self.last_stream_usage = parsed_usage
            if usage_out is not None:
                usage_out.update(parsed_usage)
            step = 16
            for i in range(0, len(res.content), step):
                yield res.content[i : i + step]
            return

        payload = self._build_chat_payload(
            messages=messages,
            stream=True,
            tools=None,
            model=model,
            temperature=temperature,
            max_tokens=max_tokens,
        )
        stream_timeout = max(self.timeout_seconds, 90.0)
        async with httpx.AsyncClient(timeout=stream_timeout) as client:
            for attempt in range(self.max_retries + 1):
                emitted_any = False
                try:
                    async with client.stream(
                        "POST",
                        f"{self.base_url}/chat/completions",
                        headers=self._headers(),
                        json=payload,
                    ) as resp:
                        if resp.status_code in (401, 403):
                            raise RuntimeError("模型 API 鉴权失败，请检查 API Key")

                        if (
                            resp.status_code in _RETRYABLE_STATUS_CODES
                            or resp.status_code >= 500
                        ):
                            if attempt < self.max_retries:
                                await asyncio.sleep(0.05 * (attempt + 1))
                                continue
                            raise RuntimeError(
                                f"模型流式服务暂不可用（HTTP {resp.status_code}）"
                            )

                        if resp.status_code >= 400:
                            await resp.aread()
                            detail = self._extract_error_detail(resp)
                            msg = (
                                f"模型流式请求失败（HTTP {resp.status_code}）：{detail}"
                                if detail
                                else f"模型流式请求失败（HTTP {resp.status_code}）"
                            )
                            raise RuntimeError(msg)

                        async for line in resp.aiter_lines():
                            if not line or not line.startswith("data:"):
                                continue
                            raw = line[5:].strip()
                            if raw == "[DONE]":
                                break
                            try:
                                chunk = json.loads(raw)
                            except json.JSONDecodeError:
                                continue
                            if not isinstance(chunk, dict):
                                continue

                            usage = chunk.get("usage")
                            if isinstance(usage, dict):
                                prompt_tokens = int(usage.get("prompt_tokens") or 0)
                                completion_tokens = int(
                                    usage.get("completion_tokens") or 0
                                )
                                total_tokens = int(
                                    usage.get("total_tokens")
                                    or (prompt_tokens + completion_tokens)
                                )
                                parsed_usage = {
                                    "prompt_tokens": prompt_tokens,
                                    "completion_tokens": completion_tokens,
                                    "total_tokens": total_tokens,
                                }
                                self.last_stream_usage = parsed_usage
                                if usage_out is not None:
                                    usage_out.update(parsed_usage)

                            choices = chunk.get("choices")
                            if not isinstance(choices, list) or not choices:
                                continue
                            first_choice = choices[0]
                            delta = (
                                first_choice.get("delta")
                                if isinstance(first_choice, dict)
                                else None
                            )
                            if not isinstance(delta, dict):
                                continue
                            text = delta.get("content")
                            if text:
                                emitted_any = True
                                yield text
                        return
                except httpx.TimeoutException as exc:
                    if not emitted_any and attempt < self.max_retries:
                        await asyncio.sleep(0.05 * (attempt + 1))
                        continue
                    raise RuntimeError("模型流式响应超时，请稍后重试") from exc
                except httpx.RequestError as exc:
                    if not emitted_any and attempt < self.max_retries:
                        await asyncio.sleep(0.05 * (attempt + 1))
                        continue
                    detail = self._sanitize_text(str(exc)) or type(exc).__name__
                    raise RuntimeError(f"模型流式连接失败：{detail}") from exc

    async def test_connection(self, model: str | None = None) -> dict[str, Any]:
        target_model = (model or self.default_model or "").strip()
        if not self.base_url:
            return {
                "ok": False,
                "provider": self.name,
                "model": target_model,
                "latency_ms": 0,
                "message": "模型服务地址（base_url）未配置",
            }
        if self.require_api_key and not self.api_key:
            return {
                "ok": False,
                "provider": self.name,
                "model": target_model,
                "latency_ms": 0,
                "message": "模型 API Key 未配置",
            }

        start = time.perf_counter()

        def _latency_ms() -> int:
            return max(0, int((time.perf_counter() - start) * 1000))

        try:
            async with httpx.AsyncClient(timeout=10.0) as client:
                resp = await client.get(
                    f"{self.base_url}/models",
                    headers=self._headers(),
                )

                if resp.status_code == 200:
                    return {
                        "ok": True,
                        "provider": self.name,
                        "model": target_model,
                        "latency_ms": _latency_ms(),
                        "message": f"连接成功，模型 {target_model} 接口可用",
                    }

                if resp.status_code in (401, 403):
                    return {
                        "ok": False,
                        "provider": self.name,
                        "model": target_model,
                        "latency_ms": _latency_ms(),
                        "message": "模型 API 鉴权失败，请检查 API Key",
                    }

                if resp.status_code in (404, 405):
                    probe_payload: dict[str, Any] = {
                        "model": target_model,
                        "messages": [{"role": "user", "content": "hi"}],
                        "max_tokens": 4,
                        "stream": False,
                    }
                    probe_resp = await client.post(
                        f"{self.base_url}/chat/completions",
                        headers=self._headers(),
                        json=probe_payload,
                    )
                    if probe_resp.status_code == 200:
                        return {
                            "ok": True,
                            "provider": self.name,
                            "model": target_model,
                            "latency_ms": _latency_ms(),
                            "message": f"连接成功，模型 {target_model} 探测响应正常",
                        }
                    if probe_resp.status_code in (401, 403):
                        return {
                            "ok": False,
                            "provider": self.name,
                            "model": target_model,
                            "latency_ms": _latency_ms(),
                            "message": "模型 API 鉴权失败，请检查 API Key",
                        }
                    detail = self._extract_error_detail(probe_resp)
                    return {
                        "ok": False,
                        "provider": self.name,
                        "model": target_model,
                        "latency_ms": _latency_ms(),
                        "message": (
                            f"模型探测失败（HTTP {probe_resp.status_code}）：{detail}"
                            if detail
                            else f"模型探测失败（HTTP {probe_resp.status_code}）"
                        ),
                    }

                detail = self._extract_error_detail(resp)
                return {
                    "ok": False,
                    "provider": self.name,
                    "model": target_model,
                    "latency_ms": _latency_ms(),
                    "message": (
                        f"模型服务返回异常状态（HTTP {resp.status_code}）：{detail}"
                        if detail
                        else f"模型服务返回异常状态（HTTP {resp.status_code}）"
                    ),
                }
        except httpx.TimeoutException:
            return {
                "ok": False,
                "provider": self.name,
                "model": target_model,
                "latency_ms": _latency_ms(),
                "message": "连接模型服务超时，请检查网络或服务地址",
            }
        except httpx.RequestError as exc:
            detail = self._sanitize_text(str(exc)) or type(exc).__name__
            return {
                "ok": False,
                "provider": self.name,
                "model": target_model,
                "latency_ms": _latency_ms(),
                "message": f"连接模型服务失败：{detail}",
            }
        except Exception as exc:
            detail = self._sanitize_text(str(exc)) or type(exc).__name__
            return {
                "ok": False,
                "provider": self.name,
                "model": target_model,
                "latency_ms": _latency_ms(),
                "message": f"模型测活异常：{detail}",
            }
