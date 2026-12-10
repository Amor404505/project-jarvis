from app.config import settings
from app.models.schemas import ProviderInfo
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
            ),
            "openai": OpenAICompatProvider(
                name="openai",
                api_key=settings.openai_api_key,
                base_url=settings.openai_base_url,
                default_model=settings.openai_model,
            ),
            "ollama": OpenAICompatProvider(
                name="ollama",
                api_key="ollama",
                base_url=f"{settings.ollama_base_url.rstrip('/')}/v1",
                default_model=settings.ollama_model,
                require_api_key=False,
            ),
            "mock": MockProvider(),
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

    def list_providers(self) -> list[ProviderInfo]:
        default_name = self.default_provider_name()
        return [
            ProviderInfo(
                name=p.name,
                model=p.default_model,
                configured=p.is_configured(),
                active_by_default=(p.name == default_name),
            )
            for p in self._providers.values()
        ]


model_router = ModelRouter()
