package com.jarvis.core.service;

import com.jarvis.core.dto.ApiDtos.AgentToolConfigView;
import com.jarvis.core.dto.ApiDtos.AgentToolUpdateRequest;
import com.jarvis.core.entity.AgentToolConfigEntity;
import com.jarvis.core.repository.AgentToolConfigRepository;
import com.jarvis.core.security.UserPrincipal;
import jakarta.annotation.PostConstruct;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.util.*;

@Service
public class ToolConfigService {

    public static final Set<String> ALLOWED_RISK_LEVELS = Set.of("READ_ONLY", "SIDE_EFFECT", "SENSITIVE");
    private static final String SENSITIVE_TOOL_NAME = "request_sensitive_action";
    private static final int MIN_TIMEOUT_SECONDS = 1;
    private static final int MAX_TIMEOUT_SECONDS = 120;

    private record SeedTool(String toolName, String displayName, String description, String riskLevel, int timeoutSeconds) {}

    private static final List<SeedTool> BUILTIN_TOOLS = List.of(
            new SeedTool("get_current_time", "获取当前时间", "获取当前本地日期、时间和星期。", "READ_ONLY", 10),
            new SeedTool("get_weather", "天气预报查询", "查询指定城市当前天气和未来 1 至 7 天预报。", "READ_ONLY", 20),
            new SeedTool("web_search", "联网搜索", "联网搜索实时新闻、资料、产品信息或最新事实。", "READ_ONLY", 20),
            new SeedTool("fetch_webpage", "网页正文读取", "读取指定公开网页 URL 的正文文本摘要。", "READ_ONLY", 25),
            new SeedTool("calculate", "数学计算器", "精确计算数学表达式（加减乘除、幂、开方等）。", "READ_ONLY", 10),
            new SeedTool("list_todos", "查看个人待办", "查看当前用户已记录的待办事项列表。", "READ_ONLY", 15),
            new SeedTool("create_todo", "创建待办事项", "为用户创建一条个人待办事项。", "SIDE_EFFECT", 15),
            new SeedTool("save_memory", "保存长期记忆", "保存一条用户个人偏好、常驻城市或家庭长期记忆。", "SIDE_EFFECT", 15),
            new SeedTool(SENSITIVE_TOOL_NAME, "敏感操作审批请求", "当要求执行开锁、断电、关闭系统或清库等敏感操作时生成人工审批卡。", "SENSITIVE", 20),
            new SeedTool("search_knowledge", "知识库混合检索", "在当前用户授权的知识库范围内执行混合检索并返回引用片段。", "READ_ONLY", 25),
            new SeedTool("list_project_tasks", "Agent 任务进度查询", "只读查看当前用户的 Agent 多步任务与步骤执行进度。", "READ_ONLY", 15),
            new SeedTool("list_smart_home_devices", "查看智能家居设备", "只读查看全屋或指定房间的智能家居设备列表、状态及虚拟/HA标识。", "READ_ONLY", 10),
            new SeedTool("control_smart_home_device", "控制智能家居设备", "控制灯光、空调、窗帘、风扇、电视、电竞主机等设备；门锁/总闸等敏感设备将触发人工审批。", "SIDE_EFFECT", 15),
            new SeedTool("activate_smart_home_scene", "切换智能家居场景", "一键执行回家、离家、睡眠、起床、电竞房、观影等智能家居场景。", "SIDE_EFFECT", 15),
            new SeedTool("get_smart_home_energy", "查看家庭能源监测", "查看全屋实时用电功率、分设备功耗、异常耗电提醒与电费估算。", "READ_ONLY", 10),
            new SeedTool("schedule_smart_home_action", "预约智能家居延时控制", "预约指定秒数后延时打开/关闭灯光、空调、窗帘等电器或切换家居场景。", "SIDE_EFFECT", 15),
            new SeedTool("list_smart_home_schedules", "查看延时家居任务队列", "只读查看当前待执行的智能家居延时开关或延时场景任务。", "READ_ONLY", 10),
            new SeedTool("cancel_smart_home_schedule", "取消延时家居任务", "取消尚未执行的智能家居延时控制任务。", "SIDE_EFFECT", 10)
    );

    private final AgentToolConfigRepository toolConfigRepository;
    private final AuditService auditService;

    public ToolConfigService(AgentToolConfigRepository toolConfigRepository, AuditService auditService) {
        this.toolConfigRepository = toolConfigRepository;
        this.auditService = auditService;
    }

    @PostConstruct
    public void initSeedTools() {
        ensureSeeded();
    }

    @Transactional
    public void ensureSeeded() {
        List<AgentToolConfigEntity> existing = toolConfigRepository.findAllByOrderByIdAsc();
        Set<String> existingNames = new HashSet<>(existing.size());
        for (AgentToolConfigEntity item : existing) {
            if (item.getToolName() != null) {
                existingNames.add(item.getToolName());
            }
        }
        List<AgentToolConfigEntity> missing = new ArrayList<>();
        Instant now = Instant.now();
        for (SeedTool seed : BUILTIN_TOOLS) {
            if (!existingNames.contains(seed.toolName())) {
                AgentToolConfigEntity entity = new AgentToolConfigEntity();
                entity.setToolName(seed.toolName());
                entity.setDisplayName(seed.displayName());
                entity.setDescription(seed.description());
                entity.setRiskLevel(seed.riskLevel());
                entity.setEnabled(true);
                entity.setTimeoutSeconds(seed.timeoutSeconds());
                entity.setCreatedAt(now);
                entity.setUpdatedAt(now);
                missing.add(entity);
            }
        }
        if (!missing.isEmpty()) {
            toolConfigRepository.saveAll(missing);
        }
    }

    @Transactional
    public List<AgentToolConfigView> listTools() {
        ensureSeeded();
        return toolConfigRepository.findAllByOrderByIdAsc().stream()
                .map(this::toView)
                .toList();
    }

    @Transactional
    public AgentToolConfigView updateTool(UserPrincipal user, String toolName, AgentToolUpdateRequest req) {
        requireAdmin(user);
        ensureSeeded();
        String normalizedName = normalizeToolName(toolName);
        AgentToolConfigEntity entity = toolConfigRepository.findByToolName(normalizedName)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "工具配置不存在"));

        if (req.displayName() != null) {
            String trimmedDisplay = req.displayName().trim();
            if (trimmedDisplay.isEmpty()) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "工具显示名称不能为空");
            }
            entity.setDisplayName(truncate(trimmedDisplay, 80));
        }

        if (req.description() != null) {
            String trimmedDesc = req.description().trim();
            if (trimmedDesc.isEmpty()) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "工具描述不能为空");
            }
            entity.setDescription(truncate(trimmedDesc, 255));
        }

        if (req.riskLevel() != null && !req.riskLevel().isBlank()) {
            String normalizedRisk = req.riskLevel().trim().toUpperCase(Locale.ROOT);
            if (!ALLOWED_RISK_LEVELS.contains(normalizedRisk)) {
                throw new ResponseStatusException(
                        HttpStatus.BAD_REQUEST,
                        "不支持的风险等级，仅支持 READ_ONLY、SIDE_EFFECT 或 SENSITIVE"
                );
            }
            if (SENSITIVE_TOOL_NAME.equals(entity.getToolName()) && !"SENSITIVE".equals(normalizedRisk)) {
                throw new ResponseStatusException(
                        HttpStatus.BAD_REQUEST,
                        "不允许将敏感拦截工具 request_sensitive_action 降级为非 SENSITIVE"
                );
            }
            entity.setRiskLevel(normalizedRisk);
        }

        if (req.enabled() != null) {
            entity.setEnabled(req.enabled());
        }

        if (req.timeoutSeconds() != null) {
            entity.setTimeoutSeconds(clampTimeout(req.timeoutSeconds()));
        }

        entity.setUpdatedByUserId(user.userId());
        entity.setUpdatedAt(Instant.now());
        AgentToolConfigEntity saved = toolConfigRepository.save(entity);

        auditService.record(
                user.userId(),
                user.username(),
                "TOOL_CONFIG_UPDATE",
                "LOW",
                "tool=" + saved.getToolName()
                        + ", riskLevel=" + saved.getRiskLevel()
                        + ", enabled=" + saved.isEnabled()
                        + ", timeoutSeconds=" + saved.getTimeoutSeconds()
        );
        return toView(saved);
    }

    @Transactional
    public AgentToolConfigView toggleTool(UserPrincipal user, String toolName) {
        requireAdmin(user);
        ensureSeeded();
        String normalizedName = normalizeToolName(toolName);
        AgentToolConfigEntity entity = toolConfigRepository.findByToolName(normalizedName)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "工具配置不存在"));

        entity.setEnabled(!entity.isEnabled());
        entity.setUpdatedByUserId(user.userId());
        entity.setUpdatedAt(Instant.now());
        AgentToolConfigEntity saved = toolConfigRepository.save(entity);

        auditService.record(
                user.userId(),
                user.username(),
                "TOOL_CONFIG_TOGGLE",
                "LOW",
                "tool=" + saved.getToolName() + ", enabled=" + saved.isEnabled()
        );
        return toView(saved);
    }

    @Transactional
    public List<Map<String, Object>> buildRuntimeToolConfigs() {
        ensureSeeded();
        List<AgentToolConfigEntity> all = toolConfigRepository.findAllByOrderByIdAsc();
        List<Map<String, Object>> runtime = new ArrayList<>(all.size());
        for (AgentToolConfigEntity entity : all) {
            Map<String, Object> item = new LinkedHashMap<>();
            item.put("tool_name", entity.getToolName());
            item.put("display_name", entity.getDisplayName());
            item.put("description", entity.getDescription());
            item.put("risk_level", entity.getRiskLevel());
            item.put("enabled", entity.isEnabled());
            item.put("timeout_seconds", clampTimeout(entity.getTimeoutSeconds()));
            runtime.add(item);
        }
        return runtime;
    }

    private AgentToolConfigView toView(AgentToolConfigEntity entity) {
        return new AgentToolConfigView(
                entity.getId(),
                entity.getToolName(),
                entity.getDisplayName(),
                entity.getDescription(),
                entity.getRiskLevel(),
                entity.isEnabled(),
                entity.getTimeoutSeconds(),
                entity.getUpdatedByUserId(),
                entity.getCreatedAt(),
                entity.getUpdatedAt()
        );
    }

    private static void requireAdmin(UserPrincipal user) {
        if (user == null || !"ADMIN".equalsIgnoreCase(user.role())) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "仅管理员可修改工具配置");
        }
    }

    private static String normalizeToolName(String toolName) {
        if (toolName == null || toolName.isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "工具名称不能为空");
        }
        return toolName.trim();
    }

    private static int clampTimeout(int timeoutSeconds) {
        return Math.max(MIN_TIMEOUT_SECONDS, Math.min(MAX_TIMEOUT_SECONDS, timeoutSeconds));
    }

    private static String truncate(String value, int maxLen) {
        if (value == null) {
            return "";
        }
        return value.length() > maxLen ? value.substring(0, maxLen) : value;
    }
}
