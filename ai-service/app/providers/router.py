from app.config import settings
from app.models.schemas import (
    ChatRequest,
    ModelCapabilities,
    ProviderInfo,
    RuntimeProviderConfig,
)
from app.providers.base import ModelProvider
from app.providers.mock_provider import MockProvider
from app.providers.openai_compat import OpenAICompatProvider


class ModelRouter:
    """Resolves configured model providers without tying business logic to one vendor."""

    def __init__(self) -> None:
        self._providers: dict[str, ModelProvider] = {
            "deepseek": OpenAICompatProvider(
                name="deepseek",
                api_key=settings.deepseek_api_key,
                base_url=settings.deepseek_base_url,
                default_model=settings.deepseek_model,
                capabilities=ModelCapabilities(
                    streaming=True,
                    tools=True,
                    vision=False,
                    json_mode=True,
                    max_context_tokens=64000,
                ),
            ),
            "openai": OpenAICompatProvider(
                name="openai",
                api_key=settings.openai_api_key,
                base_url=settings.openai_base_url,
                default_model=settings.openai_model,
                capabilities=ModelCapabilities(
                    streaming=True,
                    tools=True,
                    vision=True,
                    json_mode=True,
                    max_context_tokens=128000,
                ),
            ),
            "ollama": OpenAICompatProvider(
                name="ollama",
                api_key="ollama",
                base_url=f"{settings.ollama_base_url.rstrip('/')}/v1",
                default_model=settings.ollama_model,
                require_api_key=False,
                capabilities=ModelCapabilities(
                    streaming=True,
                    tools=True,
                    vision=False,
                    json_mode=True,
                    max_context_tokens=32768,
                ),
            ),
            "mock": MockProvider(),
        }
        self._priorities: dict[str, int] = {
            "deepseek": 10,
            "openai": 20,
            "ollama": 30,
            "mock": 100,
        }

    def default_provider_name(self) -> str:
        preferred = settings.ai_default_provider.strip().lower()
        if preferred == "auto":
            return "deepseek" if self._providers["deepseek"].is_configured() else "mock"
        if preferred in self._providers and self._providers[preferred].is_configured():
            return preferred
        return "mock"

    def resolve(self, requested: str | None = None) -> ModelProvider:
        if requested and requested.strip():
            key = requested.strip().lower()
            if key == "auto":
                return self._providers[self.default_provider_name()]
            provider = self._providers.get(key)
            if provider and provider.is_configured():
                return provider
        return self._providers[self.default_provider_name()]

    def build_runtime_provider(self, cfg: RuntimeProviderConfig) -> ModelProvider:
        code = (cfg.provider_code or "openai_compat").strip().lower()
        if code == "mock":
            return MockProvider(
                default_model=cfg.model_name,
                capabilities=cfg.capabilities,
            )

        base_url = (cfg.base_url or "").strip().rstrip("/")
        require_api_key = cfg.require_api_key
        api_key = (cfg.api_key or "").strip()

        if code == "ollama":
            if base_url and not base_url.endswith("/v1"):
                base_url = f"{base_url}/v1"
            require_api_key = False
            if not api_key:
                api_key = "ollama"

        return OpenAICompatProvider(
            name=code or "openai_compat",
            api_key=api_key,
            base_url=base_url,
            default_model=cfg.model_name,
            require_api_key=require_api_key,
            temperature=cfg.temperature,
            max_tokens=cfg.max_tokens,
            capabilities=cfg.capabilities,
        )

    def resolve_for_request(self, req: ChatRequest) -> ModelProvider:
        if req.provider_config is not None:
            return self.build_runtime_provider(req.provider_config)
        return self.resolve(req.provider)

    def list_providers(self) -> list[ProviderInfo]:
        default_name = self.default_provider_name()
        return [
            ProviderInfo(
                name=p.name,
                model=p.default_model,
                configured=p.is_configured(),
                active_by_default=(p.name == default_name),
                capabilities=p.capabilities,
                enabled=True,
                priority=self._priorities.get(p.name, 100),
            )
            for p in self._providers.values()
        ]


model_router = ModelRouter()
