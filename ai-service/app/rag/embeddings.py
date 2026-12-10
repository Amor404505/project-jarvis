from abc import ABC, abstractmethod
import hashlib
import math
import re
from typing import Any

import httpx

from app.models.schemas import RuntimeProviderConfig

_WORD_RE = re.compile(r"[a-z0-9_]+")
_CJK_SEQ_RE = re.compile(r"[\u4e00-\u9fff]+")


class EmbeddingProvider(ABC):
    """Abstract interface for text embedding providers."""

    name: str
    model_name: str

    @abstractmethod
    async def embed_texts(self, texts: list[str]) -> list[list[float]]:
        """Generate dense embedding vectors for a batch of input texts."""

    async def embed_query(self, query: str) -> list[float]:
        """Generate an embedding vector for a single search query."""
        vectors = await self.embed_texts([query])
        return vectors[0] if vectors else []


class LocalHybridEmbeddingProvider(EmbeddingProvider):
    """Deterministic offline 256-dim L2-normalized feature-hashing embedder."""

    def __init__(
        self,
        model_name: str = "hybrid-bm25-v1",
        dimension: int = 256,
    ) -> None:
        self.name = "local_hybrid"
        self.model_name = model_name or "hybrid-bm25-v1"
        self.dimension = dimension

    def _hash_feature(self, feature: str) -> tuple[int, float]:
        digest = hashlib.blake2b(feature.encode("utf-8"), digest_size=8).digest()
        bucket = int.from_bytes(digest[:4], "little") % self.dimension
        sign = 1.0 if (digest[4] & 1) == 0 else -1.0
        return bucket, sign

    def _extract_weighted_features(self, text: str) -> list[tuple[str, float]]:
        lowered = text.lower().strip()
        if not lowered:
            return []

        features: list[tuple[str, float]] = []
        for word in _WORD_RE.findall(lowered):
            features.append((f"w:{word}", 1.5))
            if len(word) >= 3:
                for i in range(len(word) - 1):
                    features.append((f"wb:{word[i : i + 2]}", 0.4))

        for seq in _CJK_SEQ_RE.findall(lowered):
            for ch in seq:
                features.append((f"c1:{ch}", 0.7))
            for i in range(len(seq) - 1):
                features.append((f"c2:{seq[i : i + 2]}", 1.5))

        return features

    def encode_single(self, text: str) -> list[float]:
        vec = [0.0] * self.dimension
        features = self._extract_weighted_features(text)
        if not features:
            return vec

        for feat, weight in features:
            idx, sign = self._hash_feature(feat)
            vec[idx] += sign * weight

        norm = math.sqrt(sum(v * v for v in vec))
        if norm > 0.0:
            vec = [v / norm for v in vec]
        return vec

    async def embed_texts(self, texts: list[str]) -> list[list[float]]:
        return [self.encode_single(t) for t in texts]


class OpenAICompatEmbeddingProvider(EmbeddingProvider):
    """OpenAI-compatible `/embeddings` HTTP client."""

    def __init__(
        self,
        base_url: str,
        api_key: str,
        model_name: str,
        require_api_key: bool = True,
        timeout_seconds: float = 30.0,
    ) -> None:
        self.name = "openai_compat"
        self.base_url = (base_url or "").strip().rstrip("/")
        self.api_key = (api_key or "").strip()
        self.model_name = (model_name or "").strip()
        self.require_api_key = require_api_key
        self.timeout_seconds = max(1.0, float(timeout_seconds))

    def _validate(self) -> None:
        if not self.base_url:
            raise ValueError("Embedding 服务地址（base_url）未配置")
        if not self.model_name:
            raise ValueError("Embedding 模型名称（model_name）未配置")
        if self.require_api_key and not self.api_key:
            raise ValueError("Embedding 模型 API Key 未配置")

    def _sanitize(self, text: str) -> str:
        if not text:
            return ""
        if self.api_key:
            return text.replace(self.api_key, "***")
        return text

    def _headers(self) -> dict[str, str]:
        headers = {"Content-Type": "application/json"}
        if self.api_key:
            headers["Authorization"] = f"Bearer {self.api_key}"
        return headers

    async def embed_texts(self, texts: list[str]) -> list[list[float]]:
        self._validate()
        if not texts:
            return []

        url = f"{self.base_url}/embeddings"
        payload = {
            "model": self.model_name,
            "input": texts,
        }

        try:
            async with httpx.AsyncClient(timeout=self.timeout_seconds) as client:
                resp = await client.post(url, headers=self._headers(), json=payload)
        except httpx.TimeoutException as exc:
            raise RuntimeError("调用 Embedding 服务超时，请稍后重试") from exc
        except httpx.HTTPError as exc:
            raise RuntimeError(
                f"调用 Embedding 服务网络失败：{self._sanitize(str(exc))}"
            ) from exc

        if resp.status_code == 401:
            raise RuntimeError("Embedding 模型鉴权失败（401），请检查 API Key 是否有效")
        if resp.status_code >= 400:
            detail = self._sanitize(resp.text.strip())[:200]
            raise RuntimeError(
                f"Embedding 服务返回错误（HTTP {resp.status_code}）：{detail or '未知错误'}"
            )

        try:
            body = resp.json()
        except Exception as exc:
            raise RuntimeError("Embedding 服务响应非合法 JSON 格式") from exc

        items = body.get("data")
        if not isinstance(items, list) or len(items) != len(texts):
            raise RuntimeError("Embedding 服务返回的向量数量与输入文本不一致")

        sorted_items = sorted(
            items,
            key=lambda item: int(item.get("index", 0))
            if isinstance(item, dict)
            else 0,
        )
        vectors: list[list[float]] = []
        for item in sorted_items:
            if not isinstance(item, dict) or not isinstance(item.get("embedding"), list):
                raise RuntimeError("Embedding 服务返回的向量格式无效")
            vectors.append([float(v) for v in item["embedding"]])
        return vectors


def build_embedding_provider(
    embedding_provider: str = "local_hybrid",
    embedding_model: str = "hybrid-bm25-v1",
    embedding_config: RuntimeProviderConfig | dict[str, Any] | None = None,
) -> EmbeddingProvider:
    """Resolve an EmbeddingProvider from explicit provider name or runtime config."""
    provider_code = (embedding_provider or "local_hybrid").strip().lower()

    if embedding_config is not None:
        if isinstance(embedding_config, RuntimeProviderConfig):
            cfg_dict = embedding_config.model_dump()
        elif isinstance(embedding_config, dict):
            cfg_dict = dict(embedding_config)
        else:
            raise ValueError("embedding_config 格式无效")

        cfg_provider = str(cfg_dict.get("provider_code") or provider_code).strip().lower()
        if cfg_provider and cfg_provider != "local_hybrid":
            model_name = str(
                cfg_dict.get("model_name")
                or cfg_dict.get("model")
                or embedding_model
                or ""
            ).strip()
            return OpenAICompatEmbeddingProvider(
                base_url=str(cfg_dict.get("base_url") or ""),
                api_key=str(cfg_dict.get("api_key") or ""),
                model_name=model_name,
                require_api_key=bool(cfg_dict.get("require_api_key", True)),
            )

        local_model = str(
            cfg_dict.get("model_name")
            or cfg_dict.get("model")
            or embedding_model
            or "hybrid-bm25-v1"
        ).strip()
        return LocalHybridEmbeddingProvider(model_name=local_model)

    if provider_code == "openai_compat":
        raise ValueError("使用 openai_compat 向量模型时必须提供 embedding_config 配置")

    if provider_code != "local_hybrid":
        raise ValueError(f"不支持的向量模型提供方：{provider_code}")

    return LocalHybridEmbeddingProvider(
        model_name=(embedding_model or "hybrid-bm25-v1").strip()
    )
