from app.config import settings
from app.models.schemas import (
    ChatRequest,
    ModelCapabilities,
    ProviderInfo,
    RuntimeProviderConfig,
)
from app.providers.anthropic_provider import AnthropicProvider
from app.providers.base import ModelProvider
from app.providers.gemini_provider import GeminiProvider
from app.providers.mock_provider import MockProvider
from app.providers.openai_compat import OpenAICompatProvider


_SCENE_LABELS: dict[str, str] = {
    "complex_reasoning": "复杂推理",
    "coding": "代码编程",
    "planning": "任务规划",
    "voice": "语音交互",
    "chat_default": "默认对话",
}

_SCENE_PROVIDER_ORDER: dict[str, tuple[str, ...]] = {
    "complex_reasoning": ("deepseek", "openai", "ollama"),
    "coding": ("deepseek", "openai", "ollama"),
    "planning": ("deepseek", "openai", "ollama"),
    "voice": ("openai", "deepseek", "ollama"),
    "chat_default": ("deepseek", "openai", "ollama"),
}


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
            "claude": AnthropicProvider(
                name="claude",
                api_key=settings.claude_api_key,
                base_url=settings.claude_base_url,
                default_model=settings.claude_model,
            ),
            "gemini": GeminiProvider(
                name="gemini",
                api_key=settings.gemini_api_key,
                base_url=settings.gemini_base_url,
                default_model=settings.gemini_model,
            ),
            "grok": OpenAICompatProvider(
                name="grok",
                api_key=settings.grok_api_key,
                base_url=settings.grok_base_url,
                default_model=settings.grok_model,
                capabilities=ModelCapabilities(
                    streaming=True,
                    tools=True,
                    vision=True,
                    json_mode=True,
                    max_context_tokens=131072,
                ),
            ),
            "mock": MockProvider(),
        }
        self._priorities: dict[str, int] = {
            "deepseek": 10,
            "openai": 20,
            "claude": 25,
            "gemini": 26,
            "grok": 28,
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

    def build_runtime_provider(
        self,
        cfg: RuntimeProviderConfig,
        max_retries: int | None = None,
    ) -> ModelProvider:
        code = (cfg.provider_code or "openai_compat").strip().lower()
        if code == "mock":
            return MockProvider(
                default_model=cfg.model_name,
                capabilities=cfg.capabilities,
            )

        base_url = (cfg.base_url or "").strip().rstrip("/")
        require_api_key = cfg.require_api_key
        api_key = (cfg.api_key or "").strip()
        resolved_retries = 1 if max_retries is None else max(0, min(2, int(max_retries)))

        if code in {"claude", "anthropic"}:
            return AnthropicProvider(
                name=code,
                api_key=api_key,
                base_url=base_url or settings.claude_base_url,
                default_model=cfg.model_name or settings.claude_model,
                temperature=cfg.temperature,
                max_tokens=cfg.max_tokens,
                max_retries=resolved_retries,
                capabilities=cfg.capabilities,
            )
        if code in {"gemini", "google"}:
            return GeminiProvider(
                name=code,
                api_key=api_key,
                base_url=base_url or settings.gemini_base_url,
                default_model=cfg.model_name or settings.gemini_model,
                temperature=cfg.temperature,
                max_tokens=cfg.max_tokens,
                max_retries=resolved_retries,
                capabilities=cfg.capabilities,
            )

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
            max_retries=resolved_retries,
            capabilities=cfg.capabilities,
        )

    @staticmethod
    def _supports_tools(provider: ModelProvider) -> bool:
        caps = getattr(provider, "capabilities", None)
        return bool(getattr(caps, "tools", True))

    @staticmethod
    def _format_scene(scene_key: str | None) -> tuple[str, str]:
        raw = (scene_key or "").strip()
        norm = raw.lower() if raw else "chat_default"
        label = _SCENE_LABELS.get(norm, raw or "默认对话")
        return raw or norm, label

    def _resolve_fallback_config(
        self, req: ChatRequest
    ) -> tuple[ModelProvider | None, str]:
        if req.fallback_provider_config is None:
            return None, ""
        fb = self.build_runtime_provider(
            req.fallback_provider_config, max_retries=req.max_retries
        )
        if req.require_tools and not self._supports_tools(fb):
            return (
                None,
                f"备用配置 {fb.name}/{fb.default_model} 不支持工具调用（require_tools=True），已跳过",
            )
        return fb, f"备用模型 {fb.name}/{fb.default_model}"

    def _auto_candidates(self, scene_norm: str) -> list[ModelProvider]:
        preferred_default = settings.ai_default_provider.strip().lower()
        order: list[str] = []
        if preferred_default in self._providers and preferred_default not in (
            "auto",
            "mock",
        ):
            order.append(preferred_default)
        for name in _SCENE_PROVIDER_ORDER.get(
            scene_norm, _SCENE_PROVIDER_ORDER["chat_default"]
        ):
            if name not in order:
                order.append(name)

        candidates: list[ModelProvider] = []
        for name in order:
            provider = self._providers.get(name)
            if provider is None or not provider.is_configured():
                continue
            # Do not auto-route to local Ollama unless explicitly enabled as default provider.
            if name == "ollama" and preferred_default != "ollama":
                continue
            candidates.append(provider)

        mock_provider = self._providers.get("mock")
        if mock_provider is not None and mock_provider.is_configured():
            candidates.append(mock_provider)
        return candidates

    def resolve_plan(
        self, req: ChatRequest
    ) -> tuple[ModelProvider, ModelProvider | None, str]:
        """Resolve primary provider, optional bounded fallback provider, and explainable reason."""
        scene_code, scene_label = self._format_scene(req.scene_key)
        require_tools = bool(req.require_tools)

        if req.provider_config is not None:
            primary = self.build_runtime_provider(
                req.provider_config, max_retries=req.max_retries
            )
            if require_tools and not self._supports_tools(primary):
                raise ValueError(
                    f"主模型 {primary.name}/{primary.default_model} 不支持工具调用（require_tools=True）"
                )
            model_name = (req.model or primary.default_model).strip()
            fallback, fb_note = self._resolve_fallback_config(req)
            reason = f"场景[{scene_code}:{scene_label}]使用显式配置路由至 {primary.name}/{model_name}"
            if fb_note:
                reason = f"{reason}（{fb_note}）"
            return primary, fallback, reason

        scene_norm = scene_code.lower()
        requested = (req.provider or "").strip().lower()
        candidates = self._auto_candidates(scene_norm)

        primary: ModelProvider | None = None
        select_note = ""

        if requested and requested != "auto":
            explicit = self._providers.get(requested)
            if explicit is not None and explicit.is_configured():
                if require_tools and not self._supports_tools(explicit):
                    raise ValueError(
                        f"指定模型 {explicit.name}/{explicit.default_model} 不支持工具调用（require_tools=True）"
                    )
                primary = explicit
                model_name = (req.model or primary.default_model).strip()
                select_note = f"场景[{scene_code}:{scene_label}]按指定 provider={requested} 路由至 {primary.name}/{model_name}"

        if primary is None:
            eligible = [
                p
                for p in candidates
                if not require_tools or self._supports_tools(p)
            ]
            if not eligible:
                raise ValueError("没有支持工具调用的可用模型（require_tools=True）")
            primary = eligible[0]
            model_name = (req.model or primary.default_model).strip()
            if requested and requested != "auto":
                select_note = (
                    f"指定 provider={requested} 未配置或不可用，"
                    f"已按场景[{scene_code}:{scene_label}]回退路由至 {primary.name}/{model_name}"
                )
            else:
                select_note = f"按场景[{scene_code}:{scene_label}]智能路由至 {primary.name}/{model_name}"

        if req.fallback_provider_config is not None:
            fallback, fb_note = self._resolve_fallback_config(req)
        else:
            fallback = next(
                (
                    p
                    for p in candidates
                    if p.name != primary.name
                    and p.name != "mock"
                    and (not require_tools or self._supports_tools(p))
                ),
                None,
            )
            fb_note = (
                f"备用模型 {fallback.name}/{fallback.default_model}"
                if fallback is not None
                else ""
            )

        reason = f"{select_note}（{fb_note}）" if fb_note else select_note
        return primary, fallback, reason

    def resolve_for_request(self, req: ChatRequest) -> ModelProvider:
        primary, _, _ = self.resolve_plan(req)
        return primary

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
