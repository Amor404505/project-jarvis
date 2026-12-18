package com.jarvis.core.service;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.jarvis.core.entity.JarvisPluginEntity;
import com.jarvis.core.repository.JarvisPluginRepository;
import com.jarvis.core.security.UserPrincipal;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Pattern;

@Service
public class PluginRegistryService {

    private static final Pattern KEY_PATTERN = Pattern.compile("^[a-z0-9][a-z0-9_-]{1,62}$");

    private final JarvisPluginRepository pluginRepository;
    private final ObjectMapper objectMapper;
    private final AuditService auditService;

    public PluginRegistryService(
            JarvisPluginRepository pluginRepository,
            ObjectMapper objectMapper,
            AuditService auditService
    ) {
        this.pluginRepository = pluginRepository;
        this.objectMapper = objectMapper;
        this.auditService = auditService;
    }

    public record PluginView(
            Long id,
            Long familyId,
            String pluginKey,
            String displayName,
            String category,
            String version,
            String description,
            boolean enabled,
            boolean builtin,
            List<String> permissions,
            List<String> tools,
            Map<String, Object> config,
            Instant updatedAt
    ) {}

    public record RegisterPluginRequest(
            String pluginKey,
            String displayName,
            String category,
            String version,
            String description,
            List<String> permissions,
            List<String> tools,
            Map<String, Object> config
    ) {}

    @Transactional
    public List<PluginView> listPlugins(UserPrincipal user) {
        Long fid = user.effectiveFamilyId();
        ensureBuiltinSeeded(fid);
        return pluginRepository.findByFamilyIdOrderByBuiltinDescPluginKeyAsc(fid).stream()
                .map(this::toView)
                .toList();
    }

    @Transactional
    public PluginView registerPlugin(UserPrincipal user, RegisterPluginRequest req) {
        requireAdmin(user);
        Long fid = user.effectiveFamilyId();
        ensureBuiltinSeeded(fid);
        String key = req.pluginKey() != null ? req.pluginKey().trim().toLowerCase(Locale.ROOT) : "";
        if (!KEY_PATTERN.matcher(key).matches()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "pluginKey 仅允许小写字母、数字、-、_，长度 2..63");
        }
        if (req.displayName() == null || req.displayName().isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "插件显示名称不能为空");
        }
        if (pluginRepository.findByFamilyIdAndPluginKey(fid, key).isPresent()) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "当前家庭已存在同名插件：" + key);
        }

        JarvisPluginEntity entity = new JarvisPluginEntity();
        entity.setFamilyId(fid);
        entity.setPluginKey(key);
        entity.setDisplayName(req.displayName().trim());
        entity.setCategory(req.category() != null && !req.category().isBlank() ? req.category().trim().toUpperCase(Locale.ROOT) : "EXTENSION");
        entity.setVersion(req.version() != null && !req.version().isBlank() ? req.version().trim() : "1.0.0");
        entity.setDescription(req.description() != null ? req.description().trim() : "");
        entity.setEnabled(true);
        entity.setBuiltin(false);
        entity.setPermissionsJson(writeJson(req.permissions() != null ? req.permissions() : List.of()));
        entity.setToolsJson(writeJson(req.tools() != null ? req.tools() : List.of()));
        entity.setConfigJson(writeJson(req.config() != null ? req.config() : Map.of()));
        entity.setUpdatedByUserId(user.userId());
        entity.setUpdatedAt(Instant.now());
        entity = pluginRepository.save(entity);

        auditService.record(user.userId(), user.username(), "PLUGIN_REGISTER", "MEDIUM", "注册扩展插件 key=" + key + " familyId=" + fid);
        return toView(entity);
    }

    @Transactional
    public PluginView togglePlugin(UserPrincipal user, String pluginKey, boolean enabled) {
        requireAdmin(user);
        Long fid = user.effectiveFamilyId();
        ensureBuiltinSeeded(fid);
        JarvisPluginEntity entity = pluginRepository.findByFamilyIdAndPluginKey(fid, pluginKey.trim().toLowerCase(Locale.ROOT))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "插件不存在：" + pluginKey));
        entity.setEnabled(enabled);
        entity.setUpdatedByUserId(user.userId());
        entity.setUpdatedAt(Instant.now());
        entity = pluginRepository.save(entity);
        auditService.record(user.userId(), user.username(), "PLUGIN_TOGGLE", "LOW",
                "插件状态切换 key=" + entity.getPluginKey() + " enabled=" + enabled);
        return toView(entity);
    }

    @Transactional
    public PluginView updateConfig(UserPrincipal user, String pluginKey, Map<String, Object> config) {
        requireAdmin(user);
        Long fid = user.effectiveFamilyId();
        ensureBuiltinSeeded(fid);
        JarvisPluginEntity entity = pluginRepository.findByFamilyIdAndPluginKey(fid, pluginKey.trim().toLowerCase(Locale.ROOT))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "插件不存在：" + pluginKey));
        entity.setConfigJson(writeJson(config != null ? config : Map.of()));
        entity.setUpdatedByUserId(user.userId());
        entity.setUpdatedAt(Instant.now());
        entity = pluginRepository.save(entity);
        auditService.record(user.userId(), user.username(), "PLUGIN_CONFIG", "LOW", "更新插件配置 key=" + entity.getPluginKey());
        return toView(entity);
    }

    @Transactional
    public void uninstallPlugin(UserPrincipal user, String pluginKey) {
        requireAdmin(user);
        Long fid = user.effectiveFamilyId();
        ensureBuiltinSeeded(fid);
        JarvisPluginEntity entity = pluginRepository.findByFamilyIdAndPluginKey(fid, pluginKey.trim().toLowerCase(Locale.ROOT))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "插件不存在：" + pluginKey));
        if (entity.isBuiltin()) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "核心内建模块不可卸载，仅支持停用（toggle）");
        }
        pluginRepository.delete(entity);
        auditService.record(user.userId(), user.username(), "PLUGIN_UNINSTALL", "MEDIUM", "卸载扩展插件 key=" + entity.getPluginKey());
    }

    private void ensureBuiltinSeeded(Long familyId) {
        if (!pluginRepository.findByFamilyIdOrderByBuiltinDescPluginKeyAsc(familyId).isEmpty()) {
            return;
        }
        record SeedSpec(String key, String name, String cat, String desc, List<String> perms, List<String> tools) {}
        List<SeedSpec> seeds = List.of(
                new SeedSpec("smart-home", "智能家居中枢", "IOT", "虚拟设备/Home Assistant/场景与能源管理模块", List.of("IOT_READ", "IOT_CONTROL", "APPROVAL_GATE"), List.of("list_smart_home_devices", "control_smart_home_device", "activate_smart_home_scene", "schedule_smart_home_action", "list_smart_home_schedules", "cancel_smart_home_schedule")),
                new SeedSpec("knowledge-base", "文档知识库", "RAG", "文档上传解析、分类预览与 Qdrant+BM25+Rerank 检索", List.of("KB_READ", "KB_WRITE"), List.of("search_knowledge")),
                new SeedSpec("voice-hub", "全双工语音中枢", "VOICE", "可替换双引擎语音输入、连续对话与播报打断", List.of("MIC_USER_CONSENT", "AUDIO_OUT"), List.of()),
                new SeedSpec("desktop-pet", "桌面宠物伴侣", "DESKTOP", "自然轮廓透明悬浮桌面小狗框架（8 态联动）", List.of("UI_OVERLAY"), List.of()),
                new SeedSpec("family-schedule", "家庭日程管家", "FAMILY", "家庭日程计划、自动提醒与多端通知", List.of("FAMILY_CALENDAR"), List.of()),
                new SeedSpec("children-education", "儿童教育沙盒", "EDUCATION", "分级题目练习、启发式引导与错题本", List.of("CHILD_SAFE_MODE"), List.of()),
                new SeedSpec("camera-vision", "摄像头宠物视觉", "VISION", "默认关闭，显式管理员授权的视觉理解预留模块", List.of("CAMERA_EXPLICIT_AUTH", "PRIVACY_MASK"), List.of())
        );
        Instant now = Instant.now();
        for (SeedSpec s : seeds) {
            JarvisPluginEntity e = new JarvisPluginEntity();
            e.setFamilyId(familyId);
            e.setPluginKey(s.key());
            e.setDisplayName(s.name());
            e.setCategory(s.cat());
            e.setVersion("1.0.0");
            e.setDescription(s.desc());
            e.setEnabled(!"camera-vision".equals(s.key()));
            e.setBuiltin(true);
            e.setPermissionsJson(writeJson(s.perms()));
            e.setToolsJson(writeJson(s.tools()));
            e.setConfigJson("{}");
            e.setUpdatedAt(now);
            pluginRepository.save(e);
        }
    }

    private void requireAdmin(UserPrincipal user) {
        if (user == null || !"ADMIN".equalsIgnoreCase(user.role())) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "仅管理员可管理插件与模块配置");
        }
    }

    private PluginView toView(JarvisPluginEntity e) {
        return new PluginView(
                e.getId(),
                e.getFamilyId(),
                e.getPluginKey(),
                e.getDisplayName(),
                e.getCategory(),
                e.getVersion(),
                e.getDescription(),
                e.isEnabled(),
                e.isBuiltin(),
                readStringList(e.getPermissionsJson()),
                readStringList(e.getToolsJson()),
                readMap(e.getConfigJson()),
                e.getUpdatedAt()
        );
    }

    private String writeJson(Object val) {
        try {
            return objectMapper.writeValueAsString(val);
        } catch (JsonProcessingException e) {
            return "{}";
        }
    }

    private List<String> readStringList(String raw) {
        try {
            return objectMapper.readValue(raw, new TypeReference<>() {});
        } catch (Exception e) {
            return List.of();
        }
    }

    private Map<String, Object> readMap(String raw) {
        try {
            return objectMapper.readValue(raw, new TypeReference<>() {});
        } catch (Exception e) {
            return Map.of();
        }
    }
}
