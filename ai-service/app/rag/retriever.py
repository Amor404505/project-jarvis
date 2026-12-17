from collections import Counter
import html
import math
from pathlib import Path
import re
import threading
from typing import Any
import uuid

from qdrant_client import QdrantClient, models

from app.config import settings
from app.models.schemas import (
    RagCitation,
    RagDeleteRequest,
    RagDeleteResponse,
    RagIndexRequest,
    RagIndexResponse,
    RagSearchRequest,
)
from app.rag.embeddings import build_embedding_provider
from app.rag.rerank import default_reranker

_COLLECTION_PREFIX = "jarvis_rag_d"
_WORD_RE = re.compile(r"[a-z0-9_]+")
_CJK_SEQ_RE = re.compile(r"[\u4e00-\u9fff]+")


def tokenize_for_bm25(text: str) -> list[str]:
    """Tokenize mixed Chinese/English text into CJK unigrams/bigrams and English words."""
    lowered = (text or "").lower().strip()
    if not lowered:
        return []

    tokens: list[str] = []
    tokens.extend(_WORD_RE.findall(lowered))

    for seq in _CJK_SEQ_RE.findall(lowered):
        for ch in seq:
            tokens.append(ch)
        for i in range(len(seq) - 1):
            tokens.append(seq[i : i + 2])

    return tokens


class OkapiBM25:
    """Lightweight in-memory Okapi BM25 scorer over scoped candidate chunks."""

    def __init__(
        self,
        documents: list[list[str]],
        k1: float = 1.5,
        b: float = 0.75,
    ) -> None:
        self.k1 = k1
        self.b = b
        self.corpus_size = len(documents)
        self.doc_freqs: list[Counter[str]] = []
        self.doc_lengths: list[int] = []
        self.df: Counter[str] = Counter()

        total_len = 0
        for doc_tokens in documents:
            freq = Counter(doc_tokens)
            self.doc_freqs.append(freq)
            doc_len = len(doc_tokens)
            self.doc_lengths.append(doc_len)
            total_len += doc_len
            for term in freq:
                self.df[term] += 1

        self.avgdl = (total_len / self.corpus_size) if self.corpus_size > 0 else 0.0

    def _idf(self, term: str) -> float:
        n_q = self.df.get(term, 0)
        if n_q == 0:
            return 0.0
        return math.log(((self.corpus_size - n_q + 0.5) / (n_q + 0.5)) + 1.0)

    def score_all(self, query_tokens: list[str]) -> list[float]:
        if not query_tokens or self.corpus_size == 0 or self.avgdl <= 0.0:
            return [0.0] * self.corpus_size

        unique_query_terms = list(dict.fromkeys(query_tokens))
        scores = [0.0] * self.corpus_size
        for term in unique_query_terms:
            idf = self._idf(term)
            if idf <= 0.0:
                continue
            for idx, freq_map in enumerate(self.doc_freqs):
                tf = freq_map.get(term, 0)
                if tf <= 0:
                    continue
                dl = self.doc_lengths[idx]
                denom = tf + self.k1 * (1.0 - self.b + self.b * (dl / self.avgdl))
                scores[idx] += idf * ((tf * (self.k1 + 1.0)) / denom)
        return scores


def wrap_untrusted_knowledge_context(citations: list[RagCitation]) -> str:
    """Wrap retrieved chunks inside escaped untrusted-data boundaries to prevent prompt injection."""
    if not citations:
        return ""

    blocks: list[str] = []
    for item in citations:
        safe_source = html.escape(str(item.filename or ""), quote=True)
        safe_snippet = html.escape(str(item.snippet or ""), quote=False)
        blocks.append(
            f'<untrusted_knowledge_context kb_id="{int(item.kb_id)}" '
            f'doc_id="{int(item.doc_id)}" '
            f'source="{safe_source}" '
            f'chunk_index="{int(item.chunk_index)}">\n'
            f"{safe_snippet}\n"
            f"</untrusted_knowledge_context>"
        )
    return "\n".join(blocks)


class QdrantHybridStore:
    """Lazy-initialized Qdrant local vector store paired with Okapi BM25 hybrid retrieval."""

    def __init__(self, path: str | None = None) -> None:
        self._explicit_path = path
        self._active_path: str | None = None
        self._client: QdrantClient | None = None
        self._lock = threading.RLock()

    def _target_path(self) -> str:
        if self._explicit_path is not None:
            return self._explicit_path
        return settings.rag_qdrant_path

    def _get_client(self) -> QdrantClient:
        with self._lock:
            target = self._target_path()
            if self._client is not None and self._active_path != target:
                try:
                    self._client.close()
                except Exception:
                    pass
                self._client = None
                self._active_path = None

            if self._client is None:
                if target != ":memory:":
                    Path(target).mkdir(parents=True, exist_ok=True)
                self._client = QdrantClient(path=target)
                self._active_path = target
            return self._client

    def close(self) -> None:
        with self._lock:
            if self._client is not None:
                try:
                    self._client.close()
                except Exception:
                    pass
                self._client = None
                self._active_path = None

    @staticmethod
    def _collection_name(dim: int) -> str:
        return f"{_COLLECTION_PREFIX}{dim}"

    @staticmethod
    def _point_id(owner_user_id: int, kb_id: int, doc_id: int, chunk_index: int) -> str:
        raw = f"jarvis-rag:{owner_user_id}:{kb_id}:{doc_id}:{chunk_index}"
        return str(uuid.uuid5(uuid.NAMESPACE_DNS, raw))

    @staticmethod
    def _build_scope_filter(
        owner_user_id: int,
        kb_id: int | None = None,
        kb_ids: list[int] | None = None,
        doc_id: int | None = None,
    ) -> models.Filter:
        conditions: list[models.Condition] = [
            models.FieldCondition(
                key="owner_user_id",
                match=models.MatchValue(value=int(owner_user_id)),
            )
        ]
        if kb_id is not None:
            conditions.append(
                models.FieldCondition(
                    key="kb_id",
                    match=models.MatchValue(value=int(kb_id)),
                )
            )
        elif kb_ids is not None:
            conditions.append(
                models.FieldCondition(
                    key="kb_id",
                    match=models.MatchAny(any=[int(k) for k in kb_ids]),
                )
            )
        if doc_id is not None:
            conditions.append(
                models.FieldCondition(
                    key="doc_id",
                    match=models.MatchValue(value=int(doc_id)),
                )
            )
        return models.Filter(must=conditions)

    def _ensure_collection(self, client: QdrantClient, dim: int) -> str:
        name = self._collection_name(dim)
        if not client.collection_exists(name):
            client.create_collection(
                collection_name=name,
                vectors_config=models.VectorParams(
                    size=dim,
                    distance=models.Distance.COSINE,
                ),
            )
        return name

    def _delete_by_filter(
        self,
        client: QdrantClient,
        flt: models.Filter,
    ) -> int:
        deleted_total = 0
        collections = client.get_collections().collections
        for col in collections:
            if not col.name.startswith(_COLLECTION_PREFIX):
                continue
            count_res = client.count(
                collection_name=col.name,
                count_filter=flt,
                exact=True,
            )
            matched = int(getattr(count_res, "count", 0) or 0)
            if matched > 0:
                client.delete(
                    collection_name=col.name,
                    points_selector=models.FilterSelector(filter=flt),
                )
                deleted_total += matched
        return deleted_total

    async def index_chunks(self, req: RagIndexRequest) -> RagIndexResponse:
        embedder = build_embedding_provider(
            embedding_provider=req.embedding_provider,
            embedding_model=req.embedding_model,
            embedding_config=req.embedding_config,
        )

        valid_chunks = [c for c in req.chunks if (c.content or "").strip()]
        if not valid_chunks:
            with self._lock:
                client = self._get_client()
                self._delete_by_filter(
                    client,
                    self._build_scope_filter(
                        owner_user_id=req.owner_user_id,
                        kb_id=req.kb_id,
                        doc_id=req.doc_id,
                    ),
                )
            return RagIndexResponse(
                ok=True,
                kb_id=req.kb_id,
                doc_id=req.doc_id,
                indexed_count=0,
                embedding_provider=embedder.name,
                embedding_model=embedder.model_name,
            )

        texts = [c.content for c in valid_chunks]
        vectors = await embedder.embed_texts(texts)
        if not vectors or not vectors[0]:
            raise RuntimeError("Embedding 服务未返回有效向量")

        dim = len(vectors[0])
        points: list[models.PointStruct] = []
        for chunk, vec in zip(valid_chunks, vectors):
            if len(vec) != dim:
                raise RuntimeError("Embedding 向量维度不一致")
            chunk_meta = dict(chunk.metadata or {})
            chunk_filename = (
                req.filename
                or str(chunk_meta.get("filename") or "")
            )
            payload: dict[str, Any] = {
                "owner_user_id": int(req.owner_user_id),
                "kb_id": int(req.kb_id),
                "kb_name": req.kb_name,
                "doc_id": int(req.doc_id),
                "filename": chunk_filename,
                "chunk_index": int(chunk.chunk_index),
                "content": chunk.content,
                "char_len": int(chunk.char_len or len(chunk.content)),
                "metadata": chunk_meta,
            }
            points.append(
                models.PointStruct(
                    id=self._point_id(
                        req.owner_user_id,
                        req.kb_id,
                        req.doc_id,
                        chunk.chunk_index,
                    ),
                    vector=vec,
                    payload=payload,
                )
            )

        with self._lock:
            client = self._get_client()
            self._delete_by_filter(
                client,
                self._build_scope_filter(
                    owner_user_id=req.owner_user_id,
                    kb_id=req.kb_id,
                    doc_id=req.doc_id,
                ),
            )
            col_name = self._ensure_collection(client, dim)
            client.upsert(collection_name=col_name, points=points)

        return RagIndexResponse(
            ok=True,
            kb_id=req.kb_id,
            doc_id=req.doc_id,
            indexed_count=len(points),
            embedding_provider=embedder.name,
            embedding_model=embedder.model_name,
        )

    def delete_chunks(self, req: RagDeleteRequest) -> RagDeleteResponse:
        with self._lock:
            client = self._get_client()
            flt = self._build_scope_filter(
                owner_user_id=req.owner_user_id,
                kb_id=req.kb_id,
                doc_id=req.doc_id,
            )
            deleted_count = self._delete_by_filter(client, flt)
        return RagDeleteResponse(ok=True, deleted_count=deleted_count)

    def _scroll_scoped_records(
        self,
        client: QdrantClient,
        collection_name: str,
        scope_filter: models.Filter,
        max_records: int = 2000,
    ) -> dict[str, dict[str, Any]]:
        records_by_id: dict[str, dict[str, Any]] = {}
        offset: Any = None
        while len(records_by_id) < max_records:
            batch_limit = min(256, max_records - len(records_by_id))
            points, next_offset = client.scroll(
                collection_name=collection_name,
                scroll_filter=scope_filter,
                limit=batch_limit,
                offset=offset,
                with_payload=True,
                with_vectors=False,
            )
            if not points:
                break
            for pt in points:
                if pt.payload:
                    records_by_id[str(pt.id)] = dict(pt.payload)
            if next_offset is None:
                break
            offset = next_offset
        return records_by_id

    async def search(self, req: RagSearchRequest) -> list[RagCitation]:
        if not req.kb_ids or not (req.query or "").strip() or req.top_k <= 0:
            return []

        embedder = build_embedding_provider(embedding_config=req.embedding_config)
        query_vector = await embedder.embed_query(req.query)
        if not query_vector:
            return []

        col_name = self._collection_name(len(query_vector))
        scope_filter = self._build_scope_filter(
            owner_user_id=req.owner_user_id,
            kb_ids=req.kb_ids,
        )

        with self._lock:
            client = self._get_client()
            if not client.collection_exists(col_name):
                return []

            vec_limit = max(req.top_k * 5, 50)
            query_res = client.query_points(
                collection_name=col_name,
                query=query_vector,
                query_filter=scope_filter,
                limit=vec_limit,
                with_payload=True,
            )
            scoped_payloads = self._scroll_scoped_records(
                client=client,
                collection_name=col_name,
                scope_filter=scope_filter,
            )

        vec_scores: dict[str, float] = {}
        for pt in query_res.points:
            pid = str(pt.id)
            clamped = max(0.0, min(1.0, float(pt.score)))
            vec_scores[pid] = clamped
            if pid not in scoped_payloads and pt.payload:
                scoped_payloads[pid] = dict(pt.payload)

        if not scoped_payloads:
            return []

        point_ids = list(scoped_payloads.keys())
        tokenized_docs = [
            tokenize_for_bm25(str(scoped_payloads[pid].get("content") or ""))
            for pid in point_ids
        ]
        bm25 = OkapiBM25(tokenized_docs)
        query_tokens = tokenize_for_bm25(req.query)
        bm25_raw_scores = bm25.score_all(query_tokens)

        scored_candidates: list[tuple[float, int, int, int, dict[str, Any]]] = []
        for pid, raw_bm25 in zip(point_ids, bm25_raw_scores):
            payload = scoped_payloads[pid]
            vec_score = vec_scores.get(pid, 0.0)
            bm25_norm = (raw_bm25 / (raw_bm25 + 2.0)) if raw_bm25 > 0.0 else 0.0
            fused_score = 0.55 * vec_score + 0.45 * bm25_norm

            if fused_score < req.score_threshold:
                continue

            kb_id_val = int(payload.get("kb_id", 0))
            doc_id_val = int(payload.get("doc_id", 0))
            chunk_idx_val = int(payload.get("chunk_index", 0))
            scored_candidates.append(
                (fused_score, kb_id_val, doc_id_val, chunk_idx_val, payload)
            )

        scored_candidates.sort(key=lambda item: (-item[0], item[1], item[2], item[3]))
        rerank_pool = scored_candidates[: max(req.top_k * 2, req.top_k)]

        citations: list[RagCitation] = []
        for fused_score, kb_id_val, doc_id_val, chunk_idx_val, payload in rerank_pool:
            resolved_kb_name = (
                req.kb_names.get(kb_id_val)
                or req.kb_names.get(str(kb_id_val))
                or str(payload.get("kb_name") or "")
            )
            citations.append(
                RagCitation(
                    kb_id=kb_id_val,
                    kb_name=resolved_kb_name,
                    doc_id=doc_id_val,
                    filename=str(payload.get("filename") or ""),
                    chunk_index=chunk_idx_val,
                    score=round(float(fused_score), 4),
                    snippet=str(payload.get("content") or ""),
                )
            )
        return default_reranker.rerank(req.query, citations, req.top_k)


rag_store = QdrantHybridStore()
