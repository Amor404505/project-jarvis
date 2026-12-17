package com.jarvis.core.service;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.jarvis.core.dto.ApiDtos.KnowledgeBaseCreateRequest;
import com.jarvis.core.dto.ApiDtos.KnowledgeBaseView;
import com.jarvis.core.dto.ApiDtos.KnowledgeCitationView;
import com.jarvis.core.dto.ApiDtos.KnowledgeDocumentView;
import com.jarvis.core.dto.ApiDtos.KnowledgeSearchRequest;
import com.jarvis.core.dto.ApiDtos.KnowledgeSearchResponse;
import com.jarvis.core.entity.KnowledgeBaseEntity;
import com.jarvis.core.entity.KnowledgeChunkEntity;
import com.jarvis.core.entity.KnowledgeDocumentEntity;
import com.jarvis.core.exception.AiErrorMessageResolver;
import com.jarvis.core.repository.KnowledgeBaseRepository;
import com.jarvis.core.repository.KnowledgeChunkRepository;
import com.jarvis.core.repository.KnowledgeDocumentRepository;
import com.jarvis.core.security.UserPrincipal;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Instant;
import java.util.*;
import java.util.stream.Stream;

@Service
public class KnowledgeService {

    private static final long MAX_FILE_SIZE_BYTES = 20L * 1024 * 1024;
    private static final Set<String> ALLOWED_EXTENSIONS = Set.of("txt", "md", "pdf", "docx", "xlsx", "pptx");
    private static final Set<String> ALLOWED_SCOPES = Set.of("PERSONAL", "PROJECT", "FAMILY");
    private static final Set<String> ALLOWED_EMBEDDING_PROVIDERS = Set.of("local_hybrid", "openai_compat");
    private static final int MAX_ERROR_MESSAGE_LEN = 500;
    private static final int DEFAULT_TOP_K = 5;
    private static final int MAX_TOP_K = 20;

    private final KnowledgeBaseRepository knowledgeBaseRepository;
    private final KnowledgeDocumentRepository knowledgeDocumentRepository;
    private final KnowledgeChunkRepository knowledgeChunkRepository;
    private final AiClientService aiClientService;
    private final AuditService auditService;
    private final ObjectMapper objectMapper;
    private final TransactionTemplate transactionTemplate;
    private final String kbStorageDir;

    public KnowledgeService(
            KnowledgeBaseRepository knowledgeBaseRepository,
            KnowledgeDocumentRepository knowledgeDocumentRepository,
            KnowledgeChunkRepository knowledgeChunkRepository,
            AiClientService aiClientService,
            AuditService auditService,
            ObjectMapper objectMapper,
            TransactionTemplate transactionTemplate,
            @Value("${jarvis.kb-storage-dir:data/kb}") String kbStorageDir
    ) {
        this.knowledgeBaseRepository = knowledgeBaseRepository;
        this.knowledgeDocumentRepository = knowledgeDocumentRepository;
        this.knowledgeChunkRepository = knowledgeChunkRepository;
        this.aiClientService = aiClientService;
        this.auditService = auditService;
        this.objectMapper = objectMapper;
        this.transactionTemplate = transactionTemplate;
        this.kbStorageDir = kbStorageDir;
    }

    @Transactional(readOnly = true)
    public List<KnowledgeBaseView> listKnowledgeBases(UserPrincipal user) {
        return knowledgeBaseRepository.findByOwnerUserIdOrderByUpdatedAtDescIdDesc(user.userId()).stream()
                .map(this::toKnowledgeBaseView)
                .toList();
    }

    @Transactional
    public KnowledgeBaseView createKnowledgeBase(UserPrincipal user, KnowledgeBaseCreateRequest req) {
        String name = req.name() != null ? req.name().trim() : "";
        if (name.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "知识库名称不能为空");
        }
        String description = req.description() != null ? req.description().trim() : "";
        if (description.length() > 255) {
            description = description.substring(0, 255);
        }

        String scopeType = (req.scopeType() == null || req.scopeType().isBlank())
                ? "PERSONAL"
                : req.scopeType().trim().toUpperCase(Locale.ROOT);
        if (!ALLOWED_SCOPES.contains(scopeType)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "不支持的知识库作用域，仅支持 PERSONAL、PROJECT 或 FAMILY");
        }

        String embeddingProvider = (req.embeddingProvider() == null || req.embeddingProvider().isBlank())
                ? "local_hybrid"
                : req.embeddingProvider().trim().toLowerCase(Locale.ROOT);
        if (!ALLOWED_EMBEDDING_PROVIDERS.contains(embeddingProvider)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "不支持的向量模型提供商，仅支持 local_hybrid 或 openai_compat");
        }

        String embeddingModel = (req.embeddingModel() == null || req.embeddingModel().isBlank())
                ? "hybrid-bm25-v1"
                : req.embeddingModel().trim();
        if (embeddingModel.length() > 96) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "向量模型名称长度不能超过 96 个字符");
        }

        KnowledgeBaseEntity entity = new KnowledgeBaseEntity();
        entity.setOwnerUserId(user.userId());
        entity.setScopeType(scopeType);
        entity.setName(name);
        entity.setDescription(description);
        entity.setEmbeddingProvider(embeddingProvider);
        entity.setEmbeddingModel(embeddingModel);

        KnowledgeBaseEntity saved = knowledgeBaseRepository.save(entity);
        auditService.record(
                user.userId(),
                user.username(),
                "KB_CREATE",
                "LOW",
                "kbId=" + saved.getId() + ", name=" + saved.getName() + ", scope=" + saved.getScopeType()
        );
        return toKnowledgeBaseView(saved);
    }

    public void deleteKnowledgeBase(UserPrincipal user, Long kbId) {
        KnowledgeBaseEntity kb = loadOwnedKbOrThrow(user.userId(), kbId);

        Map<String, Object> deletePayload = new LinkedHashMap<>();
        deletePayload.put("kb_id", kbId);
        deletePayload.put("owner_user_id", user.userId());
        try {
            aiClientService.ragDelete(deletePayload);
        } catch (Exception ex) {
            throw toClientException(ex, "删除知识库向量索引失败");
        }

        deleteKbDirectorySafely(kbId);

        transactionTemplate.executeWithoutResult(status -> {
            knowledgeChunkRepository.deleteByKbId(kbId);
            knowledgeDocumentRepository.deleteByKbId(kbId);
            knowledgeBaseRepository.delete(kb);
        });

        auditService.record(
                user.userId(),
                user.username(),
                "KB_DELETE",
                "LOW",
                "kbId=" + kbId + ", name=" + kb.getName()
        );
    }

    @Transactional(readOnly = true)
    public List<KnowledgeDocumentView> listDocuments(UserPrincipal user, Long kbId) {
        loadOwnedKbOrThrow(user.userId(), kbId);
        return knowledgeDocumentRepository.findByKbIdOrderByCreatedAtDescIdDesc(kbId).stream()
                .map(this::toDocumentView)
                .toList();
    }

    public KnowledgeDocumentView uploadDocument(UserPrincipal user, Long kbId, MultipartFile file) {
        KnowledgeBaseEntity kb = loadOwnedKbOrThrow(user.userId(), kbId);

        if (file == null || file.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "上传文件不能为空");
        }
        if (file.getSize() > MAX_FILE_SIZE_BYTES) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "上传文件大小不能超过 20MB");
        }

        ValidatedFilename validated = validateAndSanitizeFilename(file.getOriginalFilename());

        byte[] bytes;
        try {
            bytes = file.getBytes();
        } catch (IOException ex) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "读取上传文件内容失败");
        }
        if (bytes.length == 0) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "上传文件不能为空");
        }
        if (bytes.length > MAX_FILE_SIZE_BYTES) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "上传文件大小不能超过 20MB");
        }

        String sha256 = sha256Hex(bytes);
        String storedFilename = UUID.randomUUID().toString().replace("-", "") + "_" + validated.safeName();
        String storageRelPath = kbId + "/" + storedFilename;

        Path kbRoot = getKbRoot();
        Path kbDir = kbRoot.resolve(String.valueOf(kbId)).toAbsolutePath().normalize();
        if (!kbDir.startsWith(kbRoot)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "非法的知识库存储目录");
        }
        Path targetFile = kbDir.resolve(storedFilename).toAbsolutePath().normalize();
        if (!targetFile.startsWith(kbRoot) || !targetFile.startsWith(kbDir)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "非法的文档存储路径");
        }

        try {
            Files.createDirectories(kbDir);
            Files.write(targetFile, bytes);
        } catch (IOException ex) {
            throw new ResponseStatusException(HttpStatus.INTERNAL_SERVER_ERROR, "保存文档到安全存储目录失败");
        }

        KnowledgeDocumentEntity doc = transactionTemplate.execute(status -> {
            KnowledgeDocumentEntity entity = new KnowledgeDocumentEntity();
            entity.setKbId(kbId);
            entity.setOwnerUserId(user.userId());
            entity.setFilename(validated.displayFilename());
            entity.setFileExt(validated.ext());
            entity.setFileSize(bytes.length);
            entity.setStorageRelPath(storageRelPath);
            entity.setSha256(sha256);
            entity.setStatus("PARSING");
            entity.setChunkCount(0);
            entity.setErrorMessage(null);
            return knowledgeDocumentRepository.save(entity);
        });
        if (doc == null) {
            throw new ResponseStatusException(HttpStatus.INTERNAL_SERVER_ERROR, "创建文档记录失败");
        }

        return parseChunkAndIndex(kb, doc, bytes, false, user);
    }

    public KnowledgeDocumentView reindexDocument(UserPrincipal user, Long docId) {
        KnowledgeDocumentEntity doc = loadOwnedDocOrThrow(user.userId(), docId);
        KnowledgeBaseEntity kb = loadOwnedKbOrThrow(user.userId(), doc.getKbId());

        Path targetFile = resolveSafeDocumentPath(doc.getStorageRelPath());
        if (!Files.exists(targetFile) || !Files.isRegularFile(targetFile)) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "文档本地源文件不存在，无法重新索引");
        }

        byte[] bytes;
        try {
            bytes = Files.readAllBytes(targetFile);
        } catch (IOException ex) {
            throw new ResponseStatusException(HttpStatus.INTERNAL_SERVER_ERROR, "读取本地文档源文件失败");
        }

        KnowledgeDocumentEntity parsingDoc = transactionTemplate.execute(status -> {
            doc.setStatus("PARSING");
            doc.setErrorMessage(null);
            doc.setUpdatedAt(Instant.now());
            return knowledgeDocumentRepository.save(doc);
        });
        KnowledgeDocumentEntity effectiveDoc = parsingDoc != null ? parsingDoc : doc;

        return parseChunkAndIndex(kb, effectiveDoc, bytes, true, user);
    }

    public void deleteDocument(UserPrincipal user, Long docId) {
        KnowledgeDocumentEntity doc = loadOwnedDocOrThrow(user.userId(), docId);

        Map<String, Object> deletePayload = new LinkedHashMap<>();
        deletePayload.put("kb_id", doc.getKbId());
        deletePayload.put("doc_id", doc.getId());
        deletePayload.put("owner_user_id", user.userId());
        try {
            aiClientService.ragDelete(deletePayload);
        } catch (Exception ex) {
            throw toClientException(ex, "删除文档向量索引失败");
        }

        Path targetFile = resolveSafeDocumentPath(doc.getStorageRelPath());
        try {
            Files.deleteIfExists(targetFile);
        } catch (IOException ex) {
            throw new ResponseStatusException(HttpStatus.INTERNAL_SERVER_ERROR, "清理本地文档文件失败");
        }

        transactionTemplate.executeWithoutResult(status -> {
            knowledgeChunkRepository.deleteByDocId(doc.getId());
            knowledgeDocumentRepository.delete(doc);
        });

        auditService.record(
                user.userId(),
                user.username(),
                "KB_DOC_DELETE",
                "LOW",
                "kbId=" + doc.getKbId() + ", docId=" + doc.getId() + ", filename=" + doc.getFilename()
        );
    }

    @Transactional(readOnly = true)
    public KnowledgeSearchResponse searchKnowledgeBase(UserPrincipal user, Long kbId, KnowledgeSearchRequest req) {
        int topK = req.topK() != null ? req.topK() : DEFAULT_TOP_K;
        Double threshold = req.scoreThreshold();
        return executeUserKnowledgeSearch(user.userId(), List.of(kbId), req.query(), topK, threshold);
    }

    /**
     * 可复用的用户多知识库混合检索方法（供对话与后续 Agent 引擎调用），强制校验全部 kbIds 归属。
     */
    @Transactional(readOnly = true)
    public KnowledgeSearchResponse searchUserKnowledgeBases(
            Long userId,
            List<Long> kbIds,
            String query,
            int topK
    ) {
        return executeUserKnowledgeSearch(userId, kbIds, query, topK, null);
    }

    private KnowledgeSearchResponse executeUserKnowledgeSearch(
            Long userId,
            List<Long> kbIds,
            String query,
            int topK,
            Double scoreThreshold
    ) {
        String normalizedQuery = query != null ? query.trim() : "";
        if (normalizedQuery.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "检索问题不能为空");
        }
        int boundedTopK = Math.max(1, Math.min(topK, MAX_TOP_K));
        if (scoreThreshold != null && (Double.isNaN(scoreThreshold) || scoreThreshold < 0.0 || scoreThreshold > 1.0)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "scoreThreshold 需在 0.0 到 1.0 之间");
        }

        List<KnowledgeBaseEntity> targetKbs;
        if (kbIds == null || kbIds.isEmpty()) {
            targetKbs = knowledgeBaseRepository.findByOwnerUserIdOrderByUpdatedAtDescIdDesc(userId);
            if (targetKbs.isEmpty()) {
                return new KnowledgeSearchResponse(normalizedQuery, List.of(), "");
            }
        } else {
            List<Long> uniqueIds = kbIds.stream()
                    .filter(Objects::nonNull)
                    .distinct()
                    .toList();
            if (uniqueIds.isEmpty()) {
                return new KnowledgeSearchResponse(normalizedQuery, List.of(), "");
            }
            targetKbs = new ArrayList<>(uniqueIds.size());
            for (Long id : uniqueIds) {
                targetKbs.add(loadOwnedKbOrThrow(userId, id));
            }
        }

        List<Long> resolvedKbIds = new ArrayList<>(targetKbs.size());
        Map<String, String> kbNames = new LinkedHashMap<>();
        for (KnowledgeBaseEntity kb : targetKbs) {
            resolvedKbIds.add(kb.getId());
            kbNames.put(String.valueOf(kb.getId()), kb.getName());
        }

        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("owner_user_id", userId);
        payload.put("kb_ids", resolvedKbIds);
        payload.put("kb_names", kbNames);
        payload.put("query", normalizedQuery);
        payload.put("top_k", boundedTopK);
        if (scoreThreshold != null) {
            payload.put("score_threshold", scoreThreshold);
        }

        Map<String, Object> resp;
        try {
            resp = aiClientService.ragSearch(payload);
        } catch (Exception ex) {
            throw toClientException(ex, "知识库检索失败");
        }

        List<KnowledgeCitationView> citations = parseCitations(resp, kbNames);
        String wrappedContext = extractWrappedContext(resp);
        return new KnowledgeSearchResponse(normalizedQuery, citations, wrappedContext);
    }

    private KnowledgeDocumentView parseChunkAndIndex(
            KnowledgeBaseEntity kb,
            KnowledgeDocumentEntity doc,
            byte[] bytes,
            boolean reindex,
            UserPrincipal user
    ) {
        try {
            Map<String, Object> parsePayload = new LinkedHashMap<>();
            parsePayload.put("kb_id", kb.getId());
            parsePayload.put("doc_id", doc.getId());
            parsePayload.put("filename", doc.getFilename());
            parsePayload.put("content_base64", Base64.getEncoder().encodeToString(bytes));

            Map<String, Object> parseResp = aiClientService.ragParseChunk(parsePayload);
            List<ParsedChunk> parsedChunks = extractParsedChunks(parseResp);

            if (reindex) {
                Map<String, Object> deletePayload = new LinkedHashMap<>();
                deletePayload.put("kb_id", kb.getId());
                deletePayload.put("doc_id", doc.getId());
                deletePayload.put("owner_user_id", kb.getOwnerUserId());
                aiClientService.ragDelete(deletePayload);
            }

            List<KnowledgeChunkEntity> savedChunks = transactionTemplate.execute(status -> {
                if (reindex) {
                    knowledgeChunkRepository.deleteByDocId(doc.getId());
                }
                if (parsedChunks.isEmpty()) {
                    return List.of();
                }
                List<KnowledgeChunkEntity> toSave = new ArrayList<>(parsedChunks.size());
                for (ParsedChunk chunk : parsedChunks) {
                    KnowledgeChunkEntity entity = new KnowledgeChunkEntity();
                    entity.setKbId(kb.getId());
                    entity.setDocId(doc.getId());
                    entity.setOwnerUserId(kb.getOwnerUserId());
                    entity.setChunkIndex(chunk.chunkIndex());
                    entity.setContent(chunk.content());
                    entity.setCharLen(chunk.charLen());
                    entity.setMetadataJson(chunk.metadataJson());
                    toSave.add(entity);
                }
                return knowledgeChunkRepository.saveAll(toSave);
            });
            List<KnowledgeChunkEntity> effectiveChunks = savedChunks != null ? savedChunks : List.of();

            List<Map<String, Object>> indexChunksPayload = new ArrayList<>(effectiveChunks.size());
            for (int i = 0; i < effectiveChunks.size(); i++) {
                KnowledgeChunkEntity chunkEntity = effectiveChunks.get(i);
                ParsedChunk rawChunk = parsedChunks.get(i);
                Map<String, Object> chunkMap = new LinkedHashMap<>();
                chunkMap.put("chunk_index", chunkEntity.getChunkIndex());
                chunkMap.put("content", chunkEntity.getContent());
                chunkMap.put("char_len", chunkEntity.getCharLen());
                if (rawChunk.metadataMap() != null) {
                    chunkMap.put("metadata", rawChunk.metadataMap());
                }
                if (chunkEntity.getMetadataJson() != null) {
                    chunkMap.put("metadata_json", chunkEntity.getMetadataJson());
                }
                indexChunksPayload.add(chunkMap);
            }

            Map<String, Object> indexPayload = new LinkedHashMap<>();
            indexPayload.put("kb_id", kb.getId());
            indexPayload.put("kb_name", kb.getName());
            indexPayload.put("doc_id", doc.getId());
            indexPayload.put("owner_user_id", kb.getOwnerUserId());
            indexPayload.put("filename", doc.getFilename());
            indexPayload.put("embedding_provider", kb.getEmbeddingProvider());
            indexPayload.put("embedding_model", kb.getEmbeddingModel());
            indexPayload.put("chunks", indexChunksPayload);

            aiClientService.ragIndex(indexPayload);

            KnowledgeDocumentEntity updated = transactionTemplate.execute(status -> {
                doc.setStatus("INDEXED");
                doc.setChunkCount(effectiveChunks.size());
                doc.setErrorMessage(null);
                doc.setUpdatedAt(Instant.now());
                kb.setUpdatedAt(Instant.now());
                knowledgeBaseRepository.save(kb);
                return knowledgeDocumentRepository.save(doc);
            });

            auditService.record(
                    user.userId(),
                    user.username(),
                    reindex ? "KB_DOC_REINDEX" : "KB_DOC_UPLOAD",
                    "LOW",
                    "kbId=" + kb.getId() + ", docId=" + doc.getId()
                            + ", filename=" + doc.getFilename() + ", chunks=" + effectiveChunks.size()
            );

            return toDocumentView(updated != null ? updated : doc);
        } catch (Exception ex) {
            ResponseStatusException clientEx = toClientException(ex, reindex ? "文档重新索引失败" : "文档解析或索引失败");
            String safeErr = sanitizeAndTruncateError(clientEx.getReason());
            transactionTemplate.executeWithoutResult(status -> {
                doc.setStatus("FAILED");
                doc.setErrorMessage(safeErr);
                doc.setUpdatedAt(Instant.now());
                knowledgeDocumentRepository.save(doc);
            });
            auditService.record(
                    user.userId(),
                    user.username(),
                    reindex ? "KB_DOC_REINDEX_FAILED" : "KB_DOC_UPLOAD_FAILED",
                    "LOW",
                    "kbId=" + kb.getId() + ", docId=" + doc.getId() + ", reason=" + safeErr
            );
            throw clientEx;
        }
    }

    private List<ParsedChunk> extractParsedChunks(Map<String, Object> parseResp) {
        if (parseResp == null || !(parseResp.get("chunks") instanceof List<?> rawList)) {
            throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "AI 服务未返回有效的文档切片列表");
        }
        List<ParsedChunk> result = new ArrayList<>(rawList.size());
        for (int i = 0; i < rawList.size(); i++) {
            Object item = rawList.get(i);
            if (!(item instanceof Map<?, ?> rawMap)) {
                continue;
            }
            Object contentObj = rawMap.get("content");
            String content = contentObj != null ? String.valueOf(contentObj) : "";
            if (content.isBlank()) {
                continue;
            }
            int chunkIndex = parseInt(rawMap.get("chunk_index"), rawMap.get("chunkIndex"), i);
            int charLen = parseInt(rawMap.get("char_len"), rawMap.get("charLen"), content.length());

            Map<String, Object> metadataMap = null;
            Object metaObj = rawMap.get("metadata");
            if (metaObj instanceof Map<?, ?> mapMeta) {
                metadataMap = new LinkedHashMap<>();
                for (Map.Entry<?, ?> entry : mapMeta.entrySet()) {
                    if (entry.getKey() != null) {
                        metadataMap.put(String.valueOf(entry.getKey()), entry.getValue());
                    }
                }
            }
            String metadataJson = null;
            Object metaJsonObj = rawMap.get("metadata_json");
            if (metaJsonObj == null) {
                metaJsonObj = rawMap.get("metadataJson");
            }
            if (metaJsonObj != null && !String.valueOf(metaJsonObj).isBlank()) {
                metadataJson = String.valueOf(metaJsonObj);
            } else if (metadataMap != null) {
                try {
                    metadataJson = objectMapper.writeValueAsString(metadataMap);
                } catch (JsonProcessingException ignored) {
                    metadataJson = null;
                }
            }
            result.add(new ParsedChunk(chunkIndex, content, charLen, metadataMap, metadataJson));
        }
        return result;
    }

    private List<KnowledgeCitationView> parseCitations(Map<String, Object> resp, Map<String, String> kbNames) {
        if (resp == null || !(resp.get("citations") instanceof List<?> rawList)) {
            return List.of();
        }
        List<KnowledgeCitationView> citations = new ArrayList<>(rawList.size());
        for (Object item : rawList) {
            if (!(item instanceof Map<?, ?> map)) {
                continue;
            }
            Long kbId = parseLong(map.get("kb_id"), map.get("kbId"));
            String kbName = parseString(map.get("kb_name"), map.get("kbName"));
            if ((kbName == null || kbName.isBlank()) && kbId != null) {
                kbName = kbNames.getOrDefault(String.valueOf(kbId), "");
            }
            Long docId = parseLong(map.get("doc_id"), map.get("docId"));
            String filename = parseString(map.get("filename"), map.get("fileName"));
            int chunkIndex = parseInt(map.get("chunk_index"), map.get("chunkIndex"), 0);
            double score = parseDouble(map.get("score"), 0.0);
            String snippet = parseString(map.get("snippet"), map.get("content"));
            citations.add(new KnowledgeCitationView(
                    kbId,
                    kbName != null ? kbName : "",
                    docId,
                    filename != null ? filename : "",
                    chunkIndex,
                    score,
                    snippet != null ? snippet : ""
            ));
        }
        return citations;
    }

    private String extractWrappedContext(Map<String, Object> resp) {
        if (resp == null) {
            return "";
        }
        String wrapped = parseString(resp.get("wrapped_context"), resp.get("wrappedContext"));
        return wrapped != null ? wrapped : "";
    }

    private KnowledgeBaseEntity loadOwnedKbOrThrow(Long userId, Long kbId) {
        KnowledgeBaseEntity kb = knowledgeBaseRepository.findById(kbId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "知识库不存在"));
        if (!Objects.equals(kb.getOwnerUserId(), userId)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "无权访问或操作其他用户的知识库");
        }
        return kb;
    }

    private KnowledgeDocumentEntity loadOwnedDocOrThrow(Long userId, Long docId) {
        KnowledgeDocumentEntity doc = knowledgeDocumentRepository.findById(docId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "知识库文档不存在"));
        if (!Objects.equals(doc.getOwnerUserId(), userId)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "无权访问或操作其他用户的知识库文档");
        }
        return doc;
    }

    private Path getKbRoot() {
        return Paths.get(kbStorageDir).toAbsolutePath().normalize();
    }

    private Path resolveSafeDocumentPath(String storageRelPath) {
        if (storageRelPath == null || storageRelPath.isBlank() || storageRelPath.contains("..") || storageRelPath.contains("\\")) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "非法的文档存储路径");
        }
        Path kbRoot = getKbRoot();
        Path resolved = kbRoot.resolve(storageRelPath).toAbsolutePath().normalize();
        if (!resolved.startsWith(kbRoot)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "非法的文档存储路径");
        }
        return resolved;
    }

    private void deleteKbDirectorySafely(Long kbId) {
        Path kbRoot = getKbRoot();
        Path kbDir = kbRoot.resolve(String.valueOf(kbId)).toAbsolutePath().normalize();
        if (!kbDir.startsWith(kbRoot) || kbDir.equals(kbRoot)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "非法的知识库存储目录");
        }
        if (!Files.exists(kbDir)) {
            return;
        }
        try (Stream<Path> walk = Files.walk(kbDir)) {
            List<Path> paths = walk.sorted(Comparator.reverseOrder()).toList();
            for (Path p : paths) {
                Path normalized = p.toAbsolutePath().normalize();
                if (!normalized.startsWith(kbDir)) {
                    throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "检测到越界存储路径");
                }
                Files.deleteIfExists(normalized);
            }
        } catch (IOException ex) {
            throw new ResponseStatusException(HttpStatus.INTERNAL_SERVER_ERROR, "清理知识库本地目录失败");
        }
    }

    private ValidatedFilename validateAndSanitizeFilename(String originalFilename) {
        if (originalFilename == null || originalFilename.isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "文件名不能为空");
        }
        String trimmed = originalFilename.trim();
        if (trimmed.indexOf('\0') >= 0
                || trimmed.contains("..")
                || trimmed.contains("/")
                || trimmed.contains("\\")) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "文件名包含非法路径字符");
        }

        String pureName;
        try {
            pureName = Paths.get(trimmed).getFileName().toString().trim();
        } catch (Exception ex) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "文件名格式非法");
        }
        if (pureName.isEmpty() || pureName.contains("..") || pureName.contains("/") || pureName.contains("\\")) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "文件名包含非法路径字符");
        }

        int dotIdx = pureName.lastIndexOf('.');
        if (dotIdx <= 0 || dotIdx >= pureName.length() - 1) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "仅支持 txt、md、pdf、docx 格式文档");
        }

        String rawExt = pureName.substring(dotIdx + 1);
        String ext = rawExt.toLowerCase(Locale.ROOT);
        if (!ALLOWED_EXTENSIONS.contains(ext) || !rawExt.equals(ext)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "仅支持小写扩展名 txt、md、pdf、docx 文档");
        }

        String rawBase = pureName.substring(0, dotIdx);
        String sanitizedBase = rawBase.replaceAll("[^a-zA-Z0-9\\u4e00-\\u9fa5._-]", "_");
        while (sanitizedBase.contains("..")) {
            sanitizedBase = sanitizedBase.replace("..", "_");
        }
        sanitizedBase = sanitizedBase.replaceAll("^[._]+|[._]+$", "");
        if (sanitizedBase.isEmpty()) {
            sanitizedBase = "document";
        }
        if (sanitizedBase.length() > 100) {
            sanitizedBase = sanitizedBase.substring(0, 100);
        }

        String safeName = sanitizedBase + "." + ext;
        String displayFilename = pureName.length() > 180
                ? sanitizedBase.substring(0, Math.min(sanitizedBase.length(), 170)) + "." + ext
                : pureName;
        return new ValidatedFilename(displayFilename, safeName, ext);
    }

    private KnowledgeBaseView toKnowledgeBaseView(KnowledgeBaseEntity kb) {
        long documentCount = knowledgeDocumentRepository.countByKbId(kb.getId());
        long totalChunks = knowledgeDocumentRepository.sumIndexedChunksByKbId(kb.getId());
        return new KnowledgeBaseView(
                kb.getId(),
                kb.getScopeType(),
                kb.getName(),
                kb.getDescription(),
                kb.getEmbeddingProvider(),
                kb.getEmbeddingModel(),
                documentCount,
                totalChunks,
                kb.getCreatedAt(),
                kb.getUpdatedAt()
        );
    }

    private KnowledgeDocumentView toDocumentView(KnowledgeDocumentEntity doc) {
        return new KnowledgeDocumentView(
                doc.getId(),
                doc.getKbId(),
                doc.getFilename(),
                doc.getFileExt(),
                doc.getFileSize(),
                doc.getSha256(),
                doc.getStatus(),
                doc.getChunkCount(),
                doc.getErrorMessage(),
                doc.getCreatedAt(),
                doc.getUpdatedAt()
        );
    }

    @Transactional(readOnly = true)
    public Map<String, Object> previewDocument(UserPrincipal user, Long docId) {
        KnowledgeDocumentEntity doc = knowledgeDocumentRepository.findById(docId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "文档不存在"));
        loadOwnedKbOrThrow(user.userId(), doc.getKbId());
        List<KnowledgeChunkEntity> chunks = knowledgeChunkRepository.findByDocIdOrderByChunkIndexAsc(docId);
        List<Map<String, Object>> previewChunks = chunks.stream()
                .limit(20)
                .map(c -> Map.<String, Object>of(
                        "chunkIndex", c.getChunkIndex(),
                        "content", c.getContent(),
                        "charLen", c.getCharLen()
                ))
                .toList();
        Map<String, Object> res = new LinkedHashMap<>();
        res.put("docId", doc.getId());
        res.put("kbId", doc.getKbId());
        res.put("filename", doc.getFilename());
        res.put("fileExt", doc.getFileExt());
        res.put("category", doc.getCategory());
        res.put("tagsJson", doc.getTagsJson());
        res.put("chunkCount", doc.getChunkCount());
        res.put("previewChunks", previewChunks);
        return res;
    }

    @Transactional
    public Map<String, Object> updateDocumentMeta(
            UserPrincipal user,
            Long docId,
            String category,
            List<String> tags
    ) {
        KnowledgeDocumentEntity doc = knowledgeDocumentRepository.findById(docId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "文档不存在"));
        loadOwnedKbOrThrow(user.userId(), doc.getKbId());
        if (category != null && !category.isBlank()) {
            doc.setCategory(category.trim());
        }
        if (tags != null) {
            try {
                doc.setTagsJson(objectMapper.writeValueAsString(tags));
            } catch (JsonProcessingException ignored) {
                doc.setTagsJson("[]");
            }
        }
        doc = knowledgeDocumentRepository.save(doc);
        auditService.record(user.userId(), user.username(), "KB_DOC_META_UPDATE", "LOW",
                doc.getFilename() + " -> category=" + doc.getCategory());
        return Map.of(
                "docId", doc.getId(),
                "category", doc.getCategory(),
                "tagsJson", doc.getTagsJson()
        );
    }

    private ResponseStatusException toClientException(Exception ex, String fallbackPrefix) {
        if (ex instanceof ResponseStatusException rse) {
            String reason = (rse.getReason() != null && !rse.getReason().isBlank())
                    ? rse.getReason().trim()
                    : fallbackPrefix;
            return new ResponseStatusException(rse.getStatusCode(), sanitizeAndTruncateError(reason), rse);
        }
        HttpStatus resolvedStatus = AiErrorMessageResolver.resolveHttpStatus(ex);
        String resolvedMsg = AiErrorMessageResolver.resolveMessage(ex);
        String detail = ex.getMessage() != null ? ex.getMessage().trim() : "";
        String finalMsg;
        if (resolvedStatus == HttpStatus.SERVICE_UNAVAILABLE) {
            finalMsg = fallbackPrefix + "：" + resolvedMsg;
        } else if (!detail.isEmpty() && containsChinese(detail)) {
            finalMsg = detail;
        } else if (!detail.isEmpty()) {
            finalMsg = fallbackPrefix + "：" + detail;
        } else {
            finalMsg = fallbackPrefix + "：" + resolvedMsg;
        }
        return new ResponseStatusException(resolvedStatus, sanitizeAndTruncateError(finalMsg), ex);
    }

    private String sanitizeAndTruncateError(String raw) {
        if (raw == null || raw.isBlank()) {
            return "未知错误";
        }
        String sanitized = raw.trim().replaceAll("[\\r\\n]+", " ");
        String rootStr = getKbRoot().toString();
        if (!rootStr.isBlank() && sanitized.contains(rootStr)) {
            sanitized = sanitized.replace(rootStr, "[kb-storage]");
        }
        if (sanitized.length() > MAX_ERROR_MESSAGE_LEN) {
            return sanitized.substring(0, MAX_ERROR_MESSAGE_LEN);
        }
        return sanitized;
    }

    private static boolean containsChinese(String text) {
        return text.codePoints().anyMatch(cp -> Character.UnicodeScript.of(cp) == Character.UnicodeScript.HAN);
    }

    private static String sha256Hex(byte[] bytes) {
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            byte[] hash = digest.digest(bytes);
            StringBuilder hex = new StringBuilder(hash.length * 2);
            for (byte b : hash) {
                hex.append(Character.forDigit((b >> 4) & 0xF, 16));
                hex.append(Character.forDigit(b & 0xF, 16));
            }
            return hex.toString();
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("SHA-256 算法不可用", e);
        }
    }

    private static int parseInt(Object snakeVal, Object camelVal, int defaultValue) {
        Object val = snakeVal != null ? snakeVal : camelVal;
        if (val instanceof Number number) {
            return number.intValue();
        }
        if (val instanceof String str && !str.isBlank()) {
            try {
                return Integer.parseInt(str.trim());
            } catch (NumberFormatException ignored) {
                return defaultValue;
            }
        }
        return defaultValue;
    }

    private static Long parseLong(Object snakeVal, Object camelVal) {
        Object val = snakeVal != null ? snakeVal : camelVal;
        if (val instanceof Number number) {
            return number.longValue();
        }
        if (val instanceof String str && !str.isBlank()) {
            try {
                return Long.parseLong(str.trim());
            } catch (NumberFormatException ignored) {
                return null;
            }
        }
        return null;
    }

    private static double parseDouble(Object val, double defaultValue) {
        if (val instanceof Number number) {
            return number.doubleValue();
        }
        if (val instanceof String str && !str.isBlank()) {
            try {
                return Double.parseDouble(str.trim());
            } catch (NumberFormatException ignored) {
                return defaultValue;
            }
        }
        return defaultValue;
    }

    private static String parseString(Object first, Object second) {
        Object val = first != null ? first : second;
        return val != null ? String.valueOf(val) : null;
    }

    private record ValidatedFilename(String displayFilename, String safeName, String ext) {}

    private record ParsedChunk(
            int chunkIndex,
            String content,
            int charLen,
            Map<String, Object> metadataMap,
            String metadataJson
    ) {}
}
