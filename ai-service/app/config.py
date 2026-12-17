from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict

ROOT_ENV = Path(__file__).resolve().parents[2] / ".env"


class Settings(BaseSettings):
    """Configuration for the JARVIS AI capability service."""

    model_config = SettingsConfigDict(
        env_file=str(ROOT_ENV) if ROOT_ENV.exists() else None,
        env_file_encoding="utf-8",
        extra="ignore",
    )

    ai_service_port: int = 8001
    ai_default_provider: str = "auto"
    ai_internal_token: str = ""

    deepseek_api_key: str = ""
    deepseek_base_url: str = "https://api.deepseek.com"
    deepseek_model: str = "deepseek-chat"

    openai_api_key: str = ""
    openai_base_url: str = "https://api.openai.com/v1"
    openai_model: str = "gpt-4o-mini"

    ollama_base_url: str = "http://127.0.0.1:11434"
    ollama_model: str = "qwen2.5:7b"

    claude_api_key: str = ""
    claude_base_url: str = "https://api.anthropic.com"
    claude_model: str = "claude-3-5-sonnet-20241022"

    gemini_api_key: str = ""
    gemini_base_url: str = "https://generativelanguage.googleapis.com/v1beta"
    gemini_model: str = "gemini-2.0-flash"

    grok_api_key: str = ""
    grok_base_url: str = "https://api.x.ai/v1"
    grok_model: str = "grok-2-latest"

    tavily_api_key: str = ""

    # Voice settings (M2 Route B defaults; isolated & optional)
    voice_enabled: bool = False
    voice_asr_provider: str = "auto"
    voice_asr_model: str = "small"
    voice_asr_local_dir: str = ""
    voice_asr_local_files_only: bool = False
    voice_asr_device: str = "cpu"
    voice_asr_compute_type: str = "int8"
    voice_asr_beam_size: int = 1
    voice_asr_vad_filter: bool = True
    voice_vad_provider: str = "silero"
    voice_tts_provider: str = "auto"
    voice_tts_voice: str = "zh-CN-XiaoxiaoNeural"
    voice_tts_timeout_seconds: float = 15.0
    voice_max_turn_seconds: int = 60

    # Knowledge Base & RAG settings (T-020)
    rag_qdrant_path: str = "data/qdrant"
    rag_chunk_size: int = 500
    rag_chunk_overlap: int = 80
    rag_default_top_k: int = 5


settings = Settings()
