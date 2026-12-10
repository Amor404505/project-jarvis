import asyncio
import importlib
from typing import Any, AsyncIterator

from app.config import settings
from app.voice.base import TtsProvider

_STOP_ITERATION = object()


class EdgeTtsProvider(TtsProvider):
    """Optional isolated Edge TTS streaming provider (audio/mpeg, 24kHz)."""

    name = "edge-tts"
    codec = "audio/mpeg"
    sample_rate = 24000

    @staticmethod
    def _import_edge_tts() -> Any:
        try:
            edge_tts_mod = importlib.import_module("edge_tts")
        except Exception as exc:
            raise RuntimeError(
                "Edge TTS 依赖（edge-tts）未安装或不可用，"
                "请先安装 ai-service/requirements-voice.txt"
            ) from exc
        if edge_tts_mod is None or not hasattr(edge_tts_mod, "Communicate"):
            raise RuntimeError("Edge TTS 依赖不完整，缺少 Communicate 类")
        return edge_tts_mod

    @staticmethod
    def _import_aiohttp_client_error() -> tuple[type[BaseException], ...]:
        try:
            aiohttp_mod = importlib.import_module("aiohttp")
            client_err = getattr(aiohttp_mod, "ClientError", None)
            if isinstance(client_err, type) and issubclass(client_err, BaseException):
                return (client_err,)
        except Exception:
            pass
        return ()

    def is_configured(self) -> bool:
        if not settings.voice_enabled:
            return False
        try:
            self._import_edge_tts()
            return True
        except RuntimeError:
            return False

    @staticmethod
    async def _next_chunk_with_timeout_and_cancel(
        stream_iter: AsyncIterator[Any],
        timeout_seconds: float,
        cancel_event: asyncio.Event | None,
    ) -> Any:
        if cancel_event is None:
            try:
                return await asyncio.wait_for(
                    stream_iter.__anext__(), timeout=timeout_seconds
                )
            except StopAsyncIteration:
                return _STOP_ITERATION

        if cancel_event.is_set():
            return _STOP_ITERATION

        next_task = asyncio.create_task(stream_iter.__anext__())
        cancel_task = asyncio.create_task(cancel_event.wait())
        try:
            done, _ = await asyncio.wait(
                {next_task, cancel_task},
                timeout=timeout_seconds,
                return_when=asyncio.FIRST_COMPLETED,
            )
            if not done:
                next_task.cancel()
                cancel_task.cancel()
                await asyncio.gather(next_task, cancel_task, return_exceptions=True)
                raise asyncio.TimeoutError()

            if cancel_task in done and cancel_event.is_set():
                next_task.cancel()
                await asyncio.gather(next_task, return_exceptions=True)
                return _STOP_ITERATION

            cancel_task.cancel()
            await asyncio.gather(cancel_task, return_exceptions=True)
            try:
                return next_task.result()
            except StopAsyncIteration:
                return _STOP_ITERATION
        except BaseException:
            for task in (next_task, cancel_task):
                if not task.done():
                    task.cancel()
            await asyncio.gather(next_task, cancel_task, return_exceptions=True)
            raise

    @classmethod
    def _translate_exception(
        cls,
        exc: Exception,
        edge_tts_mod: Any,
        timeout_seconds: float,
    ) -> RuntimeError:
        exc_mod = getattr(edge_tts_mod, "exceptions", None)
        no_audio_cls = getattr(exc_mod, "NoAudioReceived", None) if exc_mod else None
        ws_err_cls = getattr(exc_mod, "WebSocketError", None) if exc_mod else None

        if (
            no_audio_cls is not None and isinstance(exc, no_audio_cls)
        ) or type(exc).__name__ == "NoAudioReceived":
            return RuntimeError("Edge TTS 未生成有效音频，请检查文本或音色配置")

        network_types: list[type[BaseException]] = [OSError, ConnectionError]
        network_types.extend(cls._import_aiohttp_client_error())
        if isinstance(ws_err_cls, type) and issubclass(ws_err_cls, BaseException):
            network_types.append(ws_err_cls)

        if isinstance(exc, tuple(network_types)):
            return RuntimeError(f"Edge TTS 网络连接异常：{exc}")

        if isinstance(exc, asyncio.TimeoutError):
            return RuntimeError(
                f"Edge TTS 语音合成超时（超过 {timeout_seconds:g} 秒）"
            )

        return RuntimeError(f"Edge TTS 语音合成失败：{exc}")

    async def synthesize_stream(
        self,
        text: str,
        voice: str | None = None,
        cancel_event: asyncio.Event | None = None,
    ) -> AsyncIterator[bytes]:
        if not text or not text.strip():
            return
        if cancel_event is not None and cancel_event.is_set():
            return

        edge_tts_mod = self._import_edge_tts()
        target_voice = (
            (voice if voice is not None else settings.voice_tts_voice)
            or "zh-CN-XiaoxiaoNeural"
        ).strip() or "zh-CN-XiaoxiaoNeural"

        raw_timeout = float(settings.voice_tts_timeout_seconds)
        timeout_seconds = raw_timeout if raw_timeout > 0 else 15.0

        stream_iter: AsyncIterator[Any] | None = None
        try:
            communicate = edge_tts_mod.Communicate(text=text, voice=target_voice)
            raw_stream = communicate.stream()
            stream_iter = (
                raw_stream
                if hasattr(raw_stream, "__anext__")
                else raw_stream.__aiter__()
            )

            while True:
                if cancel_event is not None and cancel_event.is_set():
                    return
                chunk = await self._next_chunk_with_timeout_and_cancel(
                    stream_iter, timeout_seconds, cancel_event
                )
                if chunk is _STOP_ITERATION:
                    break
                if cancel_event is not None and cancel_event.is_set():
                    return
                if isinstance(chunk, dict) and chunk.get("type") == "audio":
                    data = chunk.get("data")
                    if data:
                        yield bytes(data)
        except asyncio.CancelledError:
            raise
        except asyncio.TimeoutError as exc:
            raise RuntimeError(
                f"Edge TTS 语音合成超时（超过 {timeout_seconds:g} 秒）"
            ) from exc
        except RuntimeError:
            raise
        except Exception as exc:
            raise self._translate_exception(exc, edge_tts_mod, timeout_seconds) from exc
        finally:
            if stream_iter is not None:
                aclose = getattr(stream_iter, "aclose", None)
                if callable(aclose):
                    try:
                        await aclose()
                    except Exception:
                        pass
