package com.jarvis.core.service;

import com.jarvis.core.dto.ApiDtos.LayeredMemoryUpsertRequest;
import com.jarvis.core.dto.ApiDtos.LayeredMemoryView;
import com.jarvis.core.entity.LayeredMemoryEntity;
import com.jarvis.core.repository.LayeredMemoryRepository;
import com.jarvis.core.security.UserPrincipal;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.util.*;

@Service
public class LayeredMemoryService {

    public static final String LAYER_CONVERSATION_SUMMARY = "CONVERSATION_SUMMARY";
    public static final String LAYER_USER_FACT = "USER_FACT";
    public static final String LAYER_TASK_WORKING = "TASK_WORKING";
    public static final String LAYER_TASK_ARCHIVE = "TASK_ARCHIVE";

    public static final List<String> ORDERED_LAYERS = List.of(
            LAYER_CONVERSATION_SUMMARY,
            LAYER_USER_FACT,
            LAYER_TASK_WORKING,
            LAYER_TASK_ARCHIVE
    );

    public static final Set<String> ALLOWED_LAYERS = Set.of(
            LAYER_CONVERSATION_SUMMARY,
            LAYER_USER_FACT,
            LAYER_TASK_WORKING,
            LAYER_TASK_ARCHIVE
    );

    public static final Set<String> ALLOWED_SOURCE_TYPES = Set.of(
            "USER", "AGENT", "TOOL", "KNOWLEDGE"
    );

    private final LayeredMemoryRepository layeredMemoryRepository;
    private final AuditService auditService;

    public LayeredMemoryService(
            LayeredMemoryRepository layeredMemoryRepository,
            AuditService auditService
    ) {
        this.layeredMemoryRepository = layeredMemoryRepository;
        this.auditService = auditService;
    }

    @Transactional(readOnly = true)
    public List<LayeredMemoryView> listMemories(UserPrincipal user, String layer, String scopeRef) {
        String normalizedLayer = null;
        if (layer != null && !layer.isBlank()) {
            normalizedLayer = normalizeAndValidateLayer(layer);
        }
        String normalizedScope = normalizeNullable(scopeRef, 64);

        List<LayeredMemoryEntity> rows;
        if (normalizedLayer != null && normalizedScope != null) {
            rows = layeredMemoryRepository.findByUserIdAndMemoryLayerAndScopeRefAndActiveTrueOrderByUpdatedAtDescIdDesc(
                    user.userId(), normalizedLayer, normalizedScope
            );
        } else if (normalizedLayer != null) {
            rows = layeredMemoryRepository.findByUserIdAndMemoryLayerAndActiveTrueOrderByUpdatedAtDescIdDesc(
                    user.userId(), normalizedLayer
            );
        } else if (normalizedScope != null) {
            rows = layeredMemoryRepository.findByUserIdAndScopeRefAndActiveTrueOrderByUpdatedAtDescIdDesc(
                    user.userId(), normalizedScope
            );
        } else {
            rows = layeredMemoryRepository.findByUserIdAndActiveTrueOrderByUpdatedAtDescIdDesc(user.userId());
        }

        Instant now = Instant.now();
        return rows.stream()
                .filter(m -> isNotExpired(m, now))
                .map(this::toView)
                .toList();
    }

    @Transactional
    public LayeredMemoryView upsertMemory(UserPrincipal user, LayeredMemoryUpsertRequest req) {
        return upsertInternal(user.userId(), user.username(), req, "USER");
    }

    @Transactional
    public LayeredMemoryView upsertSystemMemory(
            Long userId,
            String username,
            LayeredMemoryUpsertRequest req
    ) {
        return upsertInternal(userId, username, req, "AGENT");
    }

    private LayeredMemoryView upsertInternal(
            Long userId,
            String username,
            LayeredMemoryUpsertRequest req,
            String defaultSourceType
    ) {
        if (userId == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "用户标识不能为空");
        }
        if (req == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "记忆请求体不能为空");
        }

        String layer = normalizeAndValidateLayer(req.memoryLayer());
        String content = req.content() != null ? req.content().trim() : "";
        if (content.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "记忆内容不能为空");
        }

        String scopeRef = normalizeNullable(req.scopeRef(), 64);
        String memoryKey = normalizeNullable(req.memoryKey(), 120);
        String sourceType = normalizeAndValidateSourceType(req.sourceType(), defaultSourceType);
        String sourceRef = normalizeNullable(req.sourceRef(), 120);

        double confidence = 1.0;
        if (req.confidence() != null) {
            if (Double.isNaN(req.confidence()) || Double.isInfinite(req.confidence())) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "记忆置信度数值非法");
            }
            confidence = Math.max(0.0, Math.min(1.0, req.confidence()));
        }

        Instant now = Instant.now();
        if (memoryKey != null) {
            deactivateExistingByKey(userId, layer, memoryKey, now);
        }

        LayeredMemoryEntity entity = new LayeredMemoryEntity();
        entity.setUserId(userId);
        entity.setMemoryLayer(layer);
        entity.setScopeRef(scopeRef);
        entity.setMemoryKey(memoryKey);
        entity.setContent(content);
        entity.setSourceType(sourceType);
        entity.setSourceRef(sourceRef);
        entity.setConfidence(confidence);
        entity.setExpiresAt(req.expiresAt());
        entity.setActive(true);
        entity.setCreatedAt(now);
        entity.setUpdatedAt(now);

        LayeredMemoryEntity saved = layeredMemoryRepository.save(entity);
        auditService.record(
                userId,
                username != null ? username : "system",
                "LAYERED_MEMORY_UPSERT",
                "LOW",
                "id=" + saved.getId()
                        + ", layer=" + saved.getMemoryLayer()
                        + (saved.getMemoryKey() != null ? ", key=" + saved.getMemoryKey() : "")
                        + ", sourceType=" + saved.getSourceType()
        );
        return toView(saved);
    }

    @Transactional
    public void deleteMemory(UserPrincipal user, Long id) {
        LayeredMemoryEntity entity = layeredMemoryRepository.findById(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "分层记忆不存在"));
        if (!Objects.equals(entity.getUserId(), user.userId())) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "无权删除其他用户的分层记忆");
        }
        layeredMemoryRepository.delete(entity);
        auditService.record(
                user.userId(),
                user.username(),
                "LAYERED_MEMORY_DELETE",
                "LOW",
                "id=" + id + ", layer=" + entity.getMemoryLayer()
        );
    }

    /**
     * 按四层严格隔离加载 Prompt 记忆上下文（仅查询 layered_memories，绝不混入知识库文档）。
     */
    @Transactional(readOnly = true)
    public Map<String, List<Map<String, Object>>> loadPromptLayeredMemories(
            Long userId,
            Long conversationId,
            Long taskId
    ) {
        Map<String, List<Map<String, Object>>> grouped = new LinkedHashMap<>();
        for (String layer : ORDERED_LAYERS) {
            grouped.put(layer, new ArrayList<>());
        }
        if (userId == null) {
            return grouped;
        }

        Instant now = Instant.now();
        List<LayeredMemoryEntity> activeRows = layeredMemoryRepository
                .findByUserIdAndActiveTrueOrderByUpdatedAtDescIdDesc(userId);

        String convScope = conversationId != null ? "conversation:" + conversationId : null;
        String taskScope = taskId != null ? "task:" + taskId : null;

        for (LayeredMemoryEntity row : activeRows) {
            if (!isNotExpired(row, now)) {
                continue;
            }
            String layer = row.getMemoryLayer();
            if (!ALLOWED_LAYERS.contains(layer)) {
                continue;
            }
            List<Map<String, Object>> bucket = grouped.get(layer);
            switch (layer) {
                case LAYER_CONVERSATION_SUMMARY -> {
                    if (bucket.size() >= 10) {
                        continue;
                    }
                    String rowScope = row.getScopeRef();
                    if (convScope != null) {
                        if (rowScope != null && !convScope.equals(rowScope)) {
                            continue;
                        }
                    } else if (rowScope != null) {
                        continue;
                    }
                    bucket.add(toPromptEntry(row));
                }
                case LAYER_USER_FACT -> {
                    if (bucket.size() >= 20) {
                        continue;
                    }
                    bucket.add(toPromptEntry(row));
                }
                case LAYER_TASK_WORKING -> {
                    if (bucket.size() >= 10) {
                        continue;
                    }
                    String rowScope = row.getScopeRef();
                    if (taskScope != null && rowScope != null && !taskScope.equals(rowScope)) {
                        continue;
                    }
                    bucket.add(toPromptEntry(row));
                }
                case LAYER_TASK_ARCHIVE -> {
                    if (bucket.size() >= 10) {
                        continue;
                    }
                    bucket.add(toPromptEntry(row));
                }
                default -> {
                    // ignore unknown
                }
            }
        }
        return grouped;
    }

    /**
     * 任务完成后将指定任务的工作记忆归档为 TASK_ARCHIVE（自动屏蔽过期项并处理同 key 覆盖）。
     */
    @Transactional
    public int archiveTaskWorkingMemories(Long userId, Long taskId) {
        if (userId == null || taskId == null) {
            return 0;
        }
        String taskScope = "task:" + taskId;
        List<LayeredMemoryEntity> workings = layeredMemoryRepository
                .findByUserIdAndMemoryLayerAndScopeRefAndActiveTrueOrderByUpdatedAtDescIdDesc(
                        userId, LAYER_TASK_WORKING, taskScope
                );
        if (workings.isEmpty()) {
            return 0;
        }

        Instant now = Instant.now();
        int archivedCount = 0;
        for (LayeredMemoryEntity working : workings) {
            if (!isNotExpired(working, now)) {
                working.setActive(false);
                working.setUpdatedAt(now);
                layeredMemoryRepository.save(working);
                continue;
            }
            String key = working.getMemoryKey();
            if (key != null && !key.isBlank()) {
                deactivateExistingByKey(userId, LAYER_TASK_ARCHIVE, key, now);
            }
            working.setMemoryLayer(LAYER_TASK_ARCHIVE);
            working.setUpdatedAt(now);
            layeredMemoryRepository.save(working);
            archivedCount++;
        }
        return archivedCount;
    }

    private void deactivateExistingByKey(Long userId, String layer, String memoryKey, Instant now) {
        List<LayeredMemoryEntity> existing = layeredMemoryRepository
                .findByUserIdAndMemoryLayerAndMemoryKeyAndActiveTrue(userId, layer, memoryKey);
        if (!existing.isEmpty()) {
            for (LayeredMemoryEntity old : existing) {
                old.setActive(false);
                old.setUpdatedAt(now);
            }
            layeredMemoryRepository.saveAll(existing);
        }
    }

    private Map<String, Object> toPromptEntry(LayeredMemoryEntity row) {
        Map<String, Object> item = new LinkedHashMap<>();
        item.put("id", row.getId());
        item.put("memory_layer", row.getMemoryLayer());
        if (row.getScopeRef() != null) {
            item.put("scope_ref", row.getScopeRef());
        }
        if (row.getMemoryKey() != null) {
            item.put("memory_key", row.getMemoryKey());
        }
        item.put("content", row.getContent());
        item.put("source_type", row.getSourceType());
        if (row.getSourceRef() != null) {
            item.put("source_ref", row.getSourceRef());
        }
        item.put("confidence", row.getConfidence());
        if (row.getExpiresAt() != null) {
            item.put("expires_at", row.getExpiresAt().toString());
        }
        return item;
    }

    private LayeredMemoryView toView(LayeredMemoryEntity entity) {
        return new LayeredMemoryView(
                entity.getId(),
                entity.getUserId(),
                entity.getMemoryLayer(),
                entity.getScopeRef(),
                entity.getMemoryKey(),
                entity.getContent(),
                entity.getSourceType(),
                entity.getSourceRef(),
                entity.getConfidence(),
                entity.getExpiresAt(),
                entity.isActive(),
                entity.getCreatedAt(),
                entity.getUpdatedAt()
        );
    }

    private static boolean isNotExpired(LayeredMemoryEntity entity, Instant now) {
        return entity.getExpiresAt() == null || entity.getExpiresAt().isAfter(now);
    }

    private static String normalizeAndValidateLayer(String rawLayer) {
        String normalized = rawLayer != null ? rawLayer.trim().toUpperCase(Locale.ROOT) : "";
        if (!ALLOWED_LAYERS.contains(normalized)) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "不支持的记忆层级，仅支持 CONVERSATION_SUMMARY、USER_FACT、TASK_WORKING 或 TASK_ARCHIVE"
            );
        }
        return normalized;
    }

    private static String normalizeAndValidateSourceType(String rawSourceType, String fallback) {
        if (rawSourceType == null || rawSourceType.isBlank()) {
            return fallback;
        }
        String normalized = rawSourceType.trim().toUpperCase(Locale.ROOT);
        if (!ALLOWED_SOURCE_TYPES.contains(normalized)) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "不支持的记忆来源类型，仅支持 USER、AGENT、TOOL 或 KNOWLEDGE"
            );
        }
        return normalized;
    }

    private static String normalizeNullable(String value, int maxLen) {
        if (value == null || value.isBlank()) {
            return null;
        }
        String trimmed = value.trim();
        return trimmed.length() > maxLen ? trimmed.substring(0, maxLen) : trimmed;
    }
}
