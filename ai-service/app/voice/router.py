from typing import Any

from app.config import settings
from app.voice.base import AsrProvider, TtsProvider
from app.voice.mock_voice import MockAsrProvider, MockTtsProvider


class VoiceRouter:
    """Resolves ASR and TTS providers with safe fallback to mock engines."""

    def __init__(self) -> None:
        self._asr_providers: dict[str, AsrProvider] = {
            "mock": MockAsrProvider(),
        }
        self._tts_providers: dict[str, TtsProvider] = {
            "mock": MockTtsProvider(),
        }

        try:
            from app.voice.faster_whisper_asr import FasterWhisperAsrProvider

            self._asr_providers["faster-whisper"] = FasterWhisperAsrProvider()
        except Exception:
            pass

        try:
            from app.voice.edge_tts_provider import EdgeTtsProvider

            self._tts_providers["edge-tts"] = EdgeTtsProvider()
        except Exception:
            pass

    def default_asr_provider_name(self) -> str:
        preferred = settings.voice_asr_provider.strip().lower()
        if preferred in self._asr_providers and self._asr_providers[preferred].is_configured():
            return preferred
        if preferred == "auto":
            for name, provider in self._asr_providers.items():
                if name != "mock" and provider.is_configured():
                    return name
        return "mock"

    def default_tts_provider_name(self) -> str:
        preferred = settings.voice_tts_provider.strip().lower()
        if preferred in self._tts_providers and self._tts_providers[preferred].is_configured():
            return preferred
        if preferred == "auto":
            for name, provider in self._tts_providers.items():
                if name != "mock" and provider.is_configured():
                    return name
        return "mock"

    def resolve_asr(self, requested: str | None = None) -> AsrProvider:
        if requested and requested.strip():
            key = requested.strip().lower()
            if key == "auto":
                return self._asr_providers[self.default_asr_provider_name()]
            provider = self._asr_providers.get(key)
            if provider and provider.is_configured():
                return provider
        return self._asr_providers[self.default_asr_provider_name()]

    def resolve_tts(self, requested: str | None = None) -> TtsProvider:
        if requested and requested.strip():
            key = requested.strip().lower()
            if key == "auto":
                return self._tts_providers[self.default_tts_provider_name()]
            provider = self._tts_providers.get(key)
            if provider and provider.is_configured():
                return provider
        return self._tts_providers[self.default_tts_provider_name()]

    def list_asr_providers(self) -> list[dict[str, Any]]:
        default_name = self.default_asr_provider_name()
        return [
            {
                "name": provider.name,
                "configured": provider.is_configured(),
                "active_by_default": provider.name == default_name,
                "voice_enabled": settings.voice_enabled,
            }
            for provider in self._asr_providers.values()
        ]

    def list_tts_providers(self) -> list[dict[str, Any]]:
        default_name = self.default_tts_provider_name()
        return [
            {
                "name": provider.name,
                "codec": provider.codec,
                "sample_rate": provider.sample_rate,
                "configured": provider.is_configured(),
                "active_by_default": provider.name == default_name,
                "voice_enabled": settings.voice_enabled,
            }
            for provider in self._tts_providers.values()
        ]


voice_router = VoiceRouter()
