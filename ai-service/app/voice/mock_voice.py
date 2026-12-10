import asyncio
from typing import AsyncIterator

from app.voice.base import AsrProvider, TtsProvider

MOCK_TEXT_PREFIX = b"JARVIS_MOCK_TEXT:"
DEFAULT_MOCK_TRANSCRIPT = "你好，这是模拟语音识别输入"


class MockAsrProvider(AsrProvider):
    """Deterministic offline ASR mock for automated testing and fallback."""

    name = "mock"

    def is_configured(self) -> bool:
        return True

    async def transcribe(
        self,
        pcm_bytes: bytes,
        sample_rate: int = 16000,
        language: str = "zh",
    ) -> str:
        if not pcm_bytes:
            return ""
        if pcm_bytes.startswith(MOCK_TEXT_PREFIX):
            decoded = pcm_bytes[len(MOCK_TEXT_PREFIX) :].decode("utf-8", errors="replace").strip()
            return decoded
        return DEFAULT_MOCK_TRANSCRIPT


class MockTtsProvider(TtsProvider):
    """Deterministic streaming PCM TTS mock supporting cooperative cancellation."""

    name = "mock"
    codec = "audio/pcm"
    sample_rate = 24000
    chunk_size = 1280
    chunk_count = 10
    chunk_delay_seconds = 0.015

    def is_configured(self) -> bool:
        return True

    async def synthesize_stream(
        self,
        text: str,
        voice: str | None = None,
        cancel_event: asyncio.Event | None = None,
    ) -> AsyncIterator[bytes]:
        if not text or not text.strip():
            return

        # Emit deterministic 16-bit PCM chunks with cooperative cancellation checks
        # so barge_in/cancel reliably interrupts before all chunks are sent.
        sample_frame = b"\x01\x00" * (self.chunk_size // 2)
        for idx in range(self.chunk_count):
            if cancel_event is not None and cancel_event.is_set():
                return
            yield sample_frame
            if idx < self.chunk_count - 1:
                await asyncio.sleep(self.chunk_delay_seconds)
                if cancel_event is not None and cancel_event.is_set():
                    return
