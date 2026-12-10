import asyncio
from abc import ABC, abstractmethod
from typing import AsyncIterator


class AsrProvider(ABC):
    """Unified Automatic Speech Recognition (ASR) provider interface."""

    name: str

    @abstractmethod
    def is_configured(self) -> bool:
        """Return whether this ASR backend is ready for inference."""

    @abstractmethod
    async def transcribe(
        self,
        pcm_bytes: bytes,
        sample_rate: int = 16000,
        language: str = "zh",
    ) -> str:
        """Transcribe 16-bit signed LE PCM audio into text."""


class TtsProvider(ABC):
    """Unified Text-to-Speech (TTS) streaming provider interface."""

    name: str
    codec: str
    sample_rate: int

    @abstractmethod
    def is_configured(self) -> bool:
        """Return whether this TTS backend is ready for synthesis."""

    @abstractmethod
    async def synthesize_stream(
        self,
        text: str,
        voice: str | None = None,
        cancel_event: asyncio.Event | None = None,
    ) -> AsyncIterator[bytes]:
        """Stream synthesized audio chunks and abort promptly if cancel_event is set."""
        if False:  # pragma: no cover
            yield b""
