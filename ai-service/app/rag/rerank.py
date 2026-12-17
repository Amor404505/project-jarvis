from abc import ABC, abstractmethod
import re
from typing import Any

from app.models.schemas import RagCitation

_TOKEN_RE = re.compile(r"[a-z0-9_]+|[\u4e00-\u9fff]{1,2}")


class RerankProvider(ABC):
    """Pluggable Rerank provider interface (supports local lexical or future cross-encoder models)."""

    name: str

    @abstractmethod
    def rerank(self, query: str, candidates: list[RagCitation], top_k: int) -> list[RagCitation]:
        ...


class LexicalCrossRerankProvider(RerankProvider):
    """Deterministic zero-heavy-dependency reranker combining dense/BM25 score with exact phrase overlap."""

    name = "lexical_cross_rerank"

    def rerank(self, query: str, candidates: list[RagCitation], top_k: int) -> list[RagCitation]:
        if not candidates or top_k <= 0:
            return []
        q_norm = (query or "").strip().lower()
        q_tokens = set(_TOKEN_RE.findall(q_norm))
        scored: list[tuple[float, RagCitation]] = []
        for item in candidates:
            snippet_low = (item.snippet or "").lower()
            s_tokens = set(_TOKEN_RE.findall(snippet_low))
            overlap = (len(q_tokens & s_tokens) / max(1, len(q_tokens))) if q_tokens else 0.0
            exact_bonus = 0.15 if q_norm and q_norm in snippet_low else 0.0
            new_score = round(min(1.0, 0.72 * float(item.score) + 0.28 * overlap + exact_bonus), 4)
            scored.append((new_score, item.model_copy(update={"score": new_score})))
        scored.sort(key=lambda pair: -pair[0])
        return [item for _, item in scored[:top_k]]


default_reranker: RerankProvider = LexicalCrossRerankProvider()


def evaluate_retrieval_metrics(
    retrieved_doc_ids: list[int],
    relevant_doc_ids: list[int],
    k: int = 5,
) -> dict[str, Any]:
    """Compute Precision@K, Recall@K, and MRR@K for knowledge retrieval evaluation."""
    top = retrieved_doc_ids[: max(1, k)]
    rel_set = set(relevant_doc_ids)
    hits = [idx for idx, doc_id in enumerate(top, start=1) if doc_id in rel_set]
    precision = len(hits) / max(1, len(top))
    recall = len(set(top) & rel_set) / max(1, len(rel_set)) if rel_set else 0.0
    mrr = (1.0 / hits[0]) if hits else 0.0
    return {
        "k": k,
        "precision_at_k": round(precision, 4),
        "recall_at_k": round(recall, 4),
        "mrr_at_k": round(mrr, 4),
        "hit_count": len(hits),
    }
