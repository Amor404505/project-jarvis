package com.jarvis.core.smarthome.service;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.jarvis.core.security.UserPrincipal;
import com.jarvis.core.service.AuditService;
import com.jarvis.core.smarthome.dto.SmartHomeDtos.SceneActionSpec;
import com.jarvis.core.smarthome.dto.SmartHomeDtos.ScheduledActionCreateRequest;
import com.jarvis.core.smarthome.dto.SmartHomeDtos.ScheduledActionView;
import com.jarvis.core.smarthome.entity.SmartHomeDeviceEntity;
import com.jarvis.core.smarthome.entity.SmartHomeSceneEntity;
import com.jarvis.core.smarthome.entity.SmartHomeScheduledActionEntity;
import com.jarvis.core.smarthome.repository.SmartHomeDeviceRepository;
import com.jarvis.core.smarthome.repository.SmartHomeSceneRepository;
import com.jarvis.core.smarthome.repository.SmartHomeScheduledActionRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Lazy;
import org.springframework.http.HttpStatus;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.time.Duration;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

@Service
public class SmartHomeScheduleService {

    private static final Logger log = LoggerFactory.getLogger(SmartHomeScheduleService.class);
    private static final int MAX_DELAY_SECONDS = 86_400;

    private final SmartHomeScheduledActionRepository scheduledActionRepository;
    private final SmartHomeDeviceRepository deviceRepository;
    private final SmartHomeSceneRepository sceneRepository;
    private final SmartHomeEventBroker eventBroker;
    private final AuditService auditService;
    private final ObjectMapper objectMapper;
    private SmartHomeService smartHomeService;

    public SmartHomeScheduleService(
            SmartHomeScheduledActionRepository scheduledActionRepository,
            SmartHomeDeviceRepository deviceRepository,
            SmartHomeSceneRepository sceneRepository,
            SmartHomeEventBroker eventBroker,
            AuditService auditService,
            ObjectMapper objectMapper
    ) {
        this.scheduledActionRepository = scheduledActionRepository;
        this.deviceRepository = deviceRepository;
        this.sceneRepository = sceneRepository;
        this.eventBroker = eventBroker;
        this.auditService = auditService;
        this.objectMapper = objectMapper;
    }

    @Autowired(required = false)
    public void setSmartHomeService(@Lazy SmartHomeService smartHomeService) {
        this.smartHomeService = smartHomeService;
    }

    @Transactional
    public ScheduledActionView scheduleAction(UserPrincipal user, ScheduledActionCreateRequest req) {
        requireAdultUser(user);
        Instant now = Instant.now();
        int delaySeconds = resolveDelaySeconds(req, now);
        Instant executeAt = now.plusSeconds(delaySeconds);

        String targetType = (req.targetType() != null && "SCENE".equalsIgnoreCase(req.targetType().trim()))
                ? "SCENE"
                : "DEVICE";

        String deviceKey = null;
        String sceneKey = null;
        String targetName;
        Map<String, Object> cmd = req.command() != null ? req.command() : Map.of();

        if ("SCENE".equals(targetType)) {
            String key = req.sceneKey() != null ? req.sceneKey().trim() : "";
            SmartHomeSceneEntity scene = sceneRepository.findBySceneKey(key)
                    .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "场景不存在：" + key));
            if (!scene.isEnabled()) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "场景已停用：" + scene.getName());
            }
            for (SceneActionSpec spec : parseSceneActions(scene.getActionsJson())) {
                if (spec.deviceKey() == null) continue;
                deviceRepository.findByDeviceKey(spec.deviceKey()).ifPresent(d -> {
                    if (d.isSensitiveControl()) {
                        throw new ResponseStatusException(
                                HttpStatus.FORBIDDEN,
                                "场景「" + scene.getName() + "」包含高危敏感设备「" + d.getName() + "」，禁止跳过人工审批创建延时任务"
                        );
                    }
                });
            }
            sceneKey = scene.getSceneKey();
            targetName = scene.getName();
        } else {
            String key = req.deviceKey() != null ? req.deviceKey().trim() : "";
            SmartHomeDeviceEntity device = deviceRepository.findByDeviceKey(key)
                    .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "智能家居设备不存在：" + key));
            if (!device.isEnabled()) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "设备已停用：" + device.getName());
            }
            if (!device.isOnline() || "OFFLINE".equalsIgnoreCase(device.getDeviceStatus())) {
                throw new ResponseStatusException(HttpStatus.CONFLICT, "设备当前离线，无法预约延时控制：" + device.getName());
            }
            if (device.isSensitiveControl()) {
                throw new ResponseStatusException(
                        HttpStatus.FORBIDDEN,
                        "高危敏感设备「" + device.getName() + "」禁止跳过审批直接创建延时执行，请在立即控制中走管理员审批流"
                );
            }
            deviceKey = device.getDeviceKey();
            targetName = device.getName();
        }

        SmartHomeScheduledActionEntity entity = new SmartHomeScheduledActionEntity();
        entity.setFamilyId(user.effectiveFamilyId());
        entity.setUserId(user.userId());
        entity.setUsername(user.username());
        entity.setTargetType(targetType);
        entity.setDeviceKey(deviceKey);
        entity.setSceneKey(sceneKey);
        entity.setTargetName(targetName);
        entity.setCommandJson(toJson(cmd));
        entity.setDelaySeconds(delaySeconds);
        entity.setExecuteAt(executeAt);
        entity.setStatus("PENDING");
        entity.setReason(req.reason() != null && !req.reason().isBlank() ? req.reason().trim() : null);
        entity.setSource(req.source() != null && !req.source().isBlank()
                ? req.source().trim().toUpperCase(Locale.ROOT)
                : "WEB_UI");

        entity = scheduledActionRepository.save(entity);
        auditService.record(
                user.userId(),
                user.username(),
                "SMART_HOME_SCHEDULE_CREATE",
                "LOW",
                targetType + ":" + (deviceKey != null ? deviceKey : sceneKey) + " delay=" + delaySeconds + "s"
        );
        ScheduledActionView view = toView(entity);
        eventBroker.publish("schedule_updated", view);
        return view;
    }

    @Transactional(readOnly = true)
    public List<ScheduledActionView> listSchedules(UserPrincipal user, String status) {
        Long familyId = user.effectiveFamilyId();
        List<SmartHomeScheduledActionEntity> rows;
        if (status != null && !status.isBlank()) {
            rows = scheduledActionRepository.findByFamilyIdAndStatusOrderByExecuteAtAscIdAsc(
                    familyId,
                    status.trim().toUpperCase(Locale.ROOT)
            );
        } else {
            rows = scheduledActionRepository.findTop50ByFamilyIdOrderByCreatedAtDescIdDesc(familyId);
        }
        return rows.stream().map(this::toView).toList();
    }

    @Transactional
    public ScheduledActionView cancelSchedule(UserPrincipal user, Long scheduleId) {
        requireAdultUser(user);
        SmartHomeScheduledActionEntity entity = scheduledActionRepository.findById(scheduleId)
                .filter(item -> item.getFamilyId().equals(user.effectiveFamilyId()))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "延时控制任务不存在：" + scheduleId));
        if (!"PENDING".equalsIgnoreCase(entity.getStatus())) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "仅待执行状态的延时任务支持取消（当前：" + entity.getStatus() + "）");
        }
        entity.setStatus("CANCELLED");
        entity.setExecutedAt(Instant.now());
        entity.setResultMessage("已被 " + user.username() + " 取消");
        entity = scheduledActionRepository.save(entity);
        auditService.record(user.userId(), user.username(), "SMART_HOME_SCHEDULE_CANCEL", "LOW", "scheduleId=" + scheduleId);
        ScheduledActionView view = toView(entity);
        eventBroker.publish("schedule_updated", view);
        return view;
    }

    @Scheduled(fixedDelay = 3000)
    @Transactional
    public int dispatchDueActions() {
        Instant now = Instant.now();
        List<SmartHomeScheduledActionEntity> due = scheduledActionRepository
                .findByStatusAndExecuteAtLessThanEqualOrderByExecuteAtAscIdAsc("PENDING", now);
        if (due.isEmpty() || smartHomeService == null) {
            return 0;
        }
        int processed = 0;
        for (SmartHomeScheduledActionEntity item : due) {
            UserPrincipal actor = new UserPrincipal(
                    item.getUserId(),
                    item.getUsername(),
                    "MEMBER",
                    item.getFamilyId()
            );
            try {
                if ("SCENE".equalsIgnoreCase(item.getTargetType())) {
                    var res = smartHomeService.activateScene(actor, item.getSceneKey(), "DELAYED_TASK");
                    item.setStatus("EXECUTED");
                    item.setResultMessage("延时场景已执行：" + res.sceneName() + "（" + res.executedCount() + "/" + res.totalActions() + "）");
                } else {
                    Map<String, Object> cmd = parseMap(item.getCommandJson());
                    var res = smartHomeService.controlDevice(actor, item.getDeviceKey(), cmd, "DELAYED_TASK", null);
                    if (res.requiresApproval()) {
                        item.setStatus("FAILED");
                        item.setResultMessage("敏感设备需人工审批，已拦截延时自动执行");
                    } else {
                        item.setStatus("EXECUTED");
                        item.setResultMessage(res.message());
                    }
                }
            } catch (Exception ex) {
                log.warn("执行延时家居任务失败 id={}: {}", item.getId(), ex.getMessage());
                item.setStatus("FAILED");
                String msg = ex.getMessage() != null ? ex.getMessage() : ex.getClass().getSimpleName();
                item.setResultMessage(msg.length() > 450 ? msg.substring(0, 450) : msg);
            }
            item.setExecutedAt(Instant.now());
            item = scheduledActionRepository.save(item);
            eventBroker.publish("schedule_updated", toView(item));
            processed++;
        }
        return processed;
    }

    @Transactional(readOnly = true)
    public List<Map<String, Object>> buildPendingSchedulesAiSummary(Long familyId) {
        Long fid = (familyId != null && familyId > 0) ? familyId : 1L;
        return scheduledActionRepository.findByFamilyIdAndStatusOrderByExecuteAtAscIdAsc(fid, "PENDING")
                .stream()
                .map(item -> {
                    Map<String, Object> m = new LinkedHashMap<>();
                    m.put("id", item.getId());
                    m.put("target_type", item.getTargetType());
                    m.put("device_key", item.getDeviceKey());
                    m.put("scene_key", item.getSceneKey());
                    m.put("target_name", item.getTargetName());
                    m.put("command", parseMap(item.getCommandJson()));
                    m.put("delay_seconds", item.getDelaySeconds());
                    m.put("execute_at", item.getExecuteAt() != null ? item.getExecuteAt().toString() : null);
                    return m;
                })
                .toList();
    }

    private static int resolveDelaySeconds(ScheduledActionCreateRequest req, Instant now) {
        Integer sec = req.delaySeconds();
        if (sec == null && req.executeAt() != null) {
            sec = (int) Math.max(1L, Duration.between(now, req.executeAt()).getSeconds());
        }
        if (sec == null || sec < 1 || sec > MAX_DELAY_SECONDS) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "延时时间须在 1 秒至 86400 秒（24小时）之间");
        }
        return sec;
    }

    private static void requireAdultUser(UserPrincipal user) {
        if (user == null) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "未登录");
        }
        if ("CHILD".equalsIgnoreCase(user.role())) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "儿童受限账号无权创建或取消智能家居延时控制");
        }
    }

    private ScheduledActionView toView(SmartHomeScheduledActionEntity e) {
        return new ScheduledActionView(
                e.getId(),
                e.getTargetType(),
                e.getDeviceKey(),
                e.getSceneKey(),
                e.getTargetName(),
                parseMap(e.getCommandJson()),
                e.getDelaySeconds(),
                e.getExecuteAt(),
                e.getStatus(),
                e.getReason(),
                e.getResultMessage(),
                e.getSource(),
                e.getUsername(),
                e.getCreatedAt(),
                e.getExecutedAt()
        );
    }

    private Map<String, Object> parseMap(String json) {
        if (json == null || json.isBlank()) return Map.of();
        try {
            return objectMapper.readValue(json, new TypeReference<>() {});
        } catch (Exception ex) {
            return Map.of();
        }
    }

    private List<SceneActionSpec> parseSceneActions(String json) {
        if (json == null || json.isBlank()) return List.of();
        try {
            return objectMapper.readValue(json, new TypeReference<>() {});
        } catch (Exception ex) {
            return List.of();
        }
    }

    private String toJson(Object val) {
        try {
            return objectMapper.writeValueAsString(val);
        } catch (Exception ex) {
            return "{}";
        }
    }
}
