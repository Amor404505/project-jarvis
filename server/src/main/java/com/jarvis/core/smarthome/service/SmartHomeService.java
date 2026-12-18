package com.jarvis.core.smarthome.service;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.jarvis.core.entity.PendingAction;
import com.jarvis.core.repository.PendingActionRepository;
import com.jarvis.core.security.UserPrincipal;
import com.jarvis.core.service.ApiKeyCryptoService;
import com.jarvis.core.service.AuditService;
import com.jarvis.core.smarthome.adapter.HomeAssistantAdapter;
import com.jarvis.core.smarthome.adapter.InfraredDeviceAdapter;
import com.jarvis.core.smarthome.adapter.SmartHomeAdapter;
import com.jarvis.core.smarthome.adapter.VirtualIoTAdapter;
import com.jarvis.core.smarthome.dto.SmartHomeDtos.*;
import com.jarvis.core.smarthome.entity.*;
import com.jarvis.core.smarthome.repository.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Lazy;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.util.*;

@Service
public class SmartHomeService {

    private static final Set<String> ALLOWED_FLOORPLAN_EXTS = Set.of(".png", ".jpg", ".jpeg", ".pdf");

    private final SmartHomeRoomRepository roomRepository;
    private final SmartHomeDeviceRepository deviceRepository;
    private final SmartHomeSceneRepository sceneRepository;
    private final SmartHomeStateLogRepository stateLogRepository;
    private final HomeFloorPlanRepository floorPlanRepository;
    private final SmartHomeHaConfigRepository haConfigRepository;
    private final PendingActionRepository pendingActionRepository;
    private final AuditService auditService;
    private final ApiKeyCryptoService cryptoService;
    private final VirtualIoTAdapter virtualIoTAdapter;
    private final HomeAssistantAdapter homeAssistantAdapter;
    private final SmartHomeEventBroker eventBroker;
    private final ObjectMapper objectMapper;
    private final SmartHomeSeedService seedService;
    private final Path floorPlanStorageDir;
    private InfraredDeviceAdapter infraredDeviceAdapter;
    private SmartHomeEnergySnapshotRepository energySnapshotRepository;
    private SmartHomeScheduleService scheduleService;
    private HomeFloorPlanVersionRepository floorPlanVersionRepository;

    @Autowired(required = false)
    public void setInfraredDeviceAdapter(InfraredDeviceAdapter infraredDeviceAdapter) {
        this.infraredDeviceAdapter = infraredDeviceAdapter;
    }

    @Autowired(required = false)
    public void setEnergySnapshotRepository(SmartHomeEnergySnapshotRepository energySnapshotRepository) {
        this.energySnapshotRepository = energySnapshotRepository;
    }

    @Autowired(required = false)
    public void setScheduleService(@Lazy SmartHomeScheduleService scheduleService) {
        this.scheduleService = scheduleService;
    }

    @Autowired(required = false)
    public void setFloorPlanVersionRepository(HomeFloorPlanVersionRepository floorPlanVersionRepository) {
        this.floorPlanVersionRepository = floorPlanVersionRepository;
    }

    public SmartHomeService(
            SmartHomeRoomRepository roomRepository,
            SmartHomeDeviceRepository deviceRepository,
            SmartHomeSceneRepository sceneRepository,
            SmartHomeStateLogRepository stateLogRepository,
            HomeFloorPlanRepository floorPlanRepository,
            SmartHomeHaConfigRepository haConfigRepository,
            PendingActionRepository pendingActionRepository,
            AuditService auditService,
            ApiKeyCryptoService cryptoService,
            VirtualIoTAdapter virtualIoTAdapter,
            HomeAssistantAdapter homeAssistantAdapter,
            SmartHomeEventBroker eventBroker,
            ObjectMapper objectMapper,
            SmartHomeSeedService seedService,
            @Value("${jarvis.floorplan-storage-dir:data/floorplans}") String floorPlanDir
    ) {
        this.roomRepository = roomRepository;
        this.deviceRepository = deviceRepository;
        this.sceneRepository = sceneRepository;
        this.stateLogRepository = stateLogRepository;
        this.floorPlanRepository = floorPlanRepository;
        this.haConfigRepository = haConfigRepository;
        this.pendingActionRepository = pendingActionRepository;
        this.auditService = auditService;
        this.cryptoService = cryptoService;
        this.virtualIoTAdapter = virtualIoTAdapter;
        this.homeAssistantAdapter = homeAssistantAdapter;
        this.eventBroker = eventBroker;
        this.objectMapper = objectMapper;
        this.seedService = seedService;
        this.floorPlanStorageDir = Path.of(floorPlanDir).toAbsolutePath().normalize();
    }

    @Transactional(readOnly = true)
    public SmartHomeOverviewView getOverview(UserPrincipal user) {
        seedService.ensureSeeded();
        List<SmartHomeRoomView> rooms = listRooms();
        List<SmartHomeDeviceView> devices = listDevices(null);
        List<SmartHomeSceneView> scenes = listScenes();
        EnergyOverviewView energy = buildEnergyOverview(rooms, devices);
        HomeFloorPlanView activePlan = getActiveFloorPlan();
        HaConfigView haCfg = isAdmin(user) ? getHaConfig(user) : getHaSummaryForMember();
        return new SmartHomeOverviewView(rooms, devices, scenes, energy, activePlan, haCfg);
    }

    @Transactional(readOnly = true)
    public List<SmartHomeRoomView> listRooms() {
        return roomRepository.findAllByOrderBySortOrderAscIdAsc().stream()
                .map(r -> new SmartHomeRoomView(
                        r.getId(), r.getCode(), r.getName(), r.getRoomType(),
                        r.getFloorLevel(), r.getAreaSqm(), r.getSortOrder(),
                        parseMap(r.getLayoutJson())
                ))
                .toList();
    }

    @Transactional(readOnly = true)
    public List<SmartHomeDeviceView> listDevices(String roomCode) {
        List<SmartHomeDeviceEntity> entities = (roomCode != null && !roomCode.isBlank())
                ? deviceRepository.findByRoomCodeOrderByIdAsc(roomCode.trim())
                : deviceRepository.findAllByOrderByRoomCodeAscIdAsc();
        return entities.stream().map(this::toDeviceView).toList();
    }

    @Transactional
    public SmartHomeDeviceView createDevice(UserPrincipal user, DeviceCreateRequest req) {
        requireAdmin(user);
        String key = req.deviceKey() != null ? req.deviceKey().trim() : "";
        if (key.isEmpty() || !key.matches("[a-zA-Z0-9_\\-]{2,64}")) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "deviceKey 仅支持 2-64 位字母数字下划线或连字符");
        }
        if (deviceRepository.findByDeviceKey(key).isPresent()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "设备标识已存在：" + key);
        }
        roomRepository.findByCode(req.roomCode())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.BAD_REQUEST, "目标房间不存在：" + req.roomCode()));

        SmartHomeDeviceEntity entity = new SmartHomeDeviceEntity();
        entity.setDeviceKey(key);
        entity.setName(req.name() != null && !req.name().isBlank() ? req.name().trim() : key);
        entity.setDeviceType(req.deviceType() != null ? req.deviceType().trim().toUpperCase(Locale.ROOT) : "SWITCH");
        entity.setRoomCode(req.roomCode().trim());
        entity.setAdapterType("HOME_ASSISTANT".equalsIgnoreCase(req.adapterType()) ? "HOME_ASSISTANT" : "VIRTUAL");
        entity.setHaEntityId(req.haEntityId() != null ? req.haEntityId().trim() : null);
        entity.setSensitiveControl(Boolean.TRUE.equals(req.sensitiveControl()));
        entity.setStateJson(toJson(req.state() != null ? req.state() : Map.of("power", false)));
        entity.setCapabilitiesJson(toJson(req.capabilities() != null ? req.capabilities() : Map.of("power", true)));
        if (req.position3d() != null) {
            entity.setPosition3dJson(toJson(req.position3d()));
        }
        entity = deviceRepository.save(entity);
        auditService.record(user.userId(), user.username(), "SMART_HOME_DEVICE_CREATE", "LOW", key);
        SmartHomeDeviceView view = toDeviceView(entity);
        eventBroker.publish("device_updated", view);
        return view;
    }

    @Transactional
    public SmartHomeDeviceView updateDevice(UserPrincipal user, String deviceKey, DeviceUpdateRequest req) {
        requireAdmin(user);
        SmartHomeDeviceEntity entity = findDeviceOrThrow(deviceKey);
        if (req.name() != null && !req.name().isBlank()) entity.setName(req.name().trim());
        if (req.roomCode() != null && !req.roomCode().isBlank()) {
            roomRepository.findByCode(req.roomCode().trim())
                    .orElseThrow(() -> new ResponseStatusException(HttpStatus.BAD_REQUEST, "房间不存在"));
            entity.setRoomCode(req.roomCode().trim());
        }
        if (req.adapterType() != null && !req.adapterType().isBlank()) {
            entity.setAdapterType("HOME_ASSISTANT".equalsIgnoreCase(req.adapterType()) ? "HOME_ASSISTANT" : "VIRTUAL");
        }
        if (req.haEntityId() != null) entity.setHaEntityId(req.haEntityId().trim());
        if (req.online() != null) {
            entity.setOnline(req.online());
            entity.setDeviceStatus(req.online() ? "ONLINE" : "OFFLINE");
        }
        if (req.sensitiveControl() != null) entity.setSensitiveControl(req.sensitiveControl());
        if (req.enabled() != null) entity.setEnabled(req.enabled());
        if (req.position3d() != null) entity.setPosition3dJson(toJson(req.position3d()));
        entity = deviceRepository.save(entity);
        auditService.record(user.userId(), user.username(), "SMART_HOME_DEVICE_UPDATE", "LOW", deviceKey);
        SmartHomeDeviceView view = toDeviceView(entity);
        eventBroker.publish("device_updated", view);
        return view;
    }

    @Transactional
    public void deleteDevice(UserPrincipal user, String deviceKey) {
        requireAdmin(user);
        SmartHomeDeviceEntity entity = findDeviceOrThrow(deviceKey);
        deviceRepository.delete(entity);
        auditService.record(user.userId(), user.username(), "SMART_HOME_DEVICE_DELETE", "LOW", deviceKey);
        eventBroker.publish("device_deleted", Map.of("deviceKey", deviceKey));
    }

    @Transactional
    public DeviceControlResult controlDevice(
            UserPrincipal user,
            String deviceKey,
            Map<String, Object> command,
            String source,
            Long conversationId
    ) {
        SmartHomeDeviceEntity device = findDeviceOrThrow(deviceKey);
        if (!device.isEnabled()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "设备已停用：" + device.getName());
        }
        if (!device.isOnline() || "OFFLINE".equalsIgnoreCase(device.getDeviceStatus())) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "设备当前离线，拒绝执行控制：" + device.getName());
        }
        Map<String, Object> safeCommand = command != null ? command : Map.of();

        // 敏感设备（门锁、主电箱总闸等）强制走 PendingAction 审批闭环
        if (device.isSensitiveControl()) {
            PendingActionResolution pending = createOrReuseSensitivePendingAction(user, device, safeCommand, conversationId);
            String msg = pending.reused()
                    ? "设备「" + device.getName() + "」已有待审批单（#" + pending.action().getId() + "），已复用等待管理员批准。"
                    : "设备「" + device.getName() + "」属于敏感设备，已生成人工审批单（#" + pending.action().getId() + "），请批准后执行。";
            return new DeviceControlResult(
                    false,
                    true,
                    pending.action().getId(),
                    msg,
                    toDeviceView(device)
            );
        }

        SmartHomeDeviceView updated = applyAndPersistControl(user, device, safeCommand, source);
        return new DeviceControlResult(true, false, null, "已执行控制：" + device.getName(), updated);
    }

    @Transactional
    public SmartHomeDeviceView executeApprovedSensitiveControl(
            UserPrincipal user,
            String deviceKey,
            Map<String, Object> command
    ) {
        SmartHomeDeviceEntity device = findDeviceOrThrow(deviceKey);
        if (!device.isEnabled()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "设备已停用：" + device.getName());
        }
        if (!device.isOnline() || "OFFLINE".equalsIgnoreCase(device.getDeviceStatus())) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "设备当前离线，拒绝执行控制：" + device.getName());
        }
        return applyAndPersistControl(user, device, command != null ? command : Map.of(), "APPROVAL");
    }

    private SmartHomeDeviceView applyAndPersistControl(
            UserPrincipal user,
            SmartHomeDeviceEntity device,
            Map<String, Object> command,
            String source
    ) {
        Map<String, Object> prevState = parseMap(device.getStateJson());
        SmartHomeHaConfigEntity haConfig = haConfigRepository.findTopByOrderByIdAsc().orElse(null);
        SmartHomeAdapter adapter = resolveAdapter(device.getAdapterType());
        SmartHomeAdapter.AdapterControlOutcome outcome = adapter.applyControl(device, prevState, command, haConfig);

        String nextJson = toJson(outcome.nextState());
        device.setStateJson(nextJson);
        device.setPowerWatts(outcome.powerWatts());
        device.setOnline(outcome.online());
        device.setUpdatedAt(Instant.now());
        device = deviceRepository.save(device);

        if (!"POWER_METER".equalsIgnoreCase(device.getDeviceType())) {
            recomputeTotalPowerMeter();
        }

        SmartHomeStateLogEntity logEntry = new SmartHomeStateLogEntity();
        logEntry.setDeviceId(device.getId());
        logEntry.setDeviceKey(device.getDeviceKey());
        logEntry.setUserId(user != null ? user.userId() : null);
        logEntry.setUsername(user != null ? user.username() : "system");
        logEntry.setSource(source != null && !source.isBlank() ? source.trim().toUpperCase(Locale.ROOT) : "WEB_UI");
        logEntry.setCommand(truncate(toJson(command), 160));
        logEntry.setPrevStateJson(toJson(prevState));
        logEntry.setNextStateJson(nextJson);
        logEntry.setPowerWatts(device.getPowerWatts());
        stateLogRepository.save(logEntry);

        if (user != null) {
            auditService.record(
                    user.userId(),
                    user.username(),
                    "SMART_HOME_CONTROL",
                    device.isSensitiveControl() ? "SENSITIVE" : "LOW",
                    device.getDeviceKey() + " -> " + truncate(toJson(command), 120)
            );
        }

        SmartHomeDeviceView view = toDeviceView(device);
        eventBroker.publish("device_updated", view);
        return view;
    }

    private record PendingActionResolution(PendingAction action, boolean reused) {}

    private PendingActionResolution createOrReuseSensitivePendingAction(
            UserPrincipal user,
            SmartHomeDeviceEntity device,
            Map<String, Object> command,
            Long conversationId
    ) {
        Long familyId = user.effectiveFamilyId();
        Instant now = Instant.now();
        pendingActionRepository.markOverduePendingAsExpiredForFamily(
                familyId,
                now,
                "审批请求已超过有效期自动过期"
        );
        List<PendingAction> existingPending = pendingActionRepository
                .findByFamilyIdAndTargetDeviceKeyAndStatusOrderByCreatedAtDesc(
                        familyId,
                        device.getDeviceKey(),
                        "PENDING"
                );
        for (PendingAction existing : existingPending) {
            if (existing.getExpiresAt() == null || existing.getExpiresAt().isAfter(now)) {
                return new PendingActionResolution(existing, true);
            }
        }

        PendingAction action = new PendingAction();
        action.setActionKey("sh_" + UUID.randomUUID().toString().replace("-", "").substring(0, 16));
        action.setUserId(user.userId());
        action.setFamilyId(familyId);
        action.setTargetDeviceKey(device.getDeviceKey());
        action.setConversationId(conversationId != null ? conversationId : 0L);
        action.setActionType("SMART_HOME_SENSITIVE_CONTROL");
        action.setDescription("控制敏感智能家居设备「" + device.getName() + "」(" + device.getDeviceKey() + ")：" + toJson(command));
        action.setArgumentsJson(toJson(Map.of(
                "deviceKey", device.getDeviceKey(),
                "deviceName", device.getName(),
                "command", command
        )));
        action.setStatus("PENDING");
        action.setExpiresAt(now.plusSeconds(900L));
        action = pendingActionRepository.save(action);

        auditService.record(
                user.userId(),
                user.username(),
                "SENSITIVE_ACTION_REQUESTED",
                "SENSITIVE",
                action.getActionType() + ": " + action.getDescription()
        );
        eventBroker.publish("approval_required", Map.of(
                "pendingActionId", action.getId(),
                "deviceKey", device.getDeviceKey(),
                "description", action.getDescription()
        ));
        return new PendingActionResolution(action, false);
    }

    @Transactional(readOnly = true)
    public List<SmartHomeSceneView> listScenes() {
        return sceneRepository.findAllByOrderBySystemPresetDescIdAsc().stream()
                .map(this::toSceneView)
                .toList();
    }

    @Transactional
    public SmartHomeSceneView upsertScene(UserPrincipal user, SceneUpsertRequest req) {
        requireAdmin(user);
        String key = req.sceneKey() != null ? req.sceneKey().trim() : "";
        if (key.isEmpty() || !key.matches("[a-zA-Z0-9_\\-]{2,48}")) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "sceneKey 仅支持 2-48 位字母数字下划线或连字符");
        }
        SmartHomeSceneEntity entity = sceneRepository.findBySceneKey(key).orElseGet(SmartHomeSceneEntity::new);
        entity.setSceneKey(key);
        entity.setName(req.name() != null && !req.name().isBlank() ? req.name().trim() : key);
        entity.setDescription(req.description() != null ? req.description().trim() : "");
        entity.setIcon(req.icon() != null && !req.icon().isBlank() ? req.icon().trim() : "sparkles");
        entity.setActionsJson(toJson(req.actions() != null ? req.actions() : List.of()));
        if (req.enabled() != null) entity.setEnabled(req.enabled());
        entity = sceneRepository.save(entity);
        auditService.record(user.userId(), user.username(), "SMART_HOME_SCENE_SAVE", "LOW", key);
        SmartHomeSceneView view = toSceneView(entity);
        eventBroker.publish("scene_updated", view);
        return view;
    }

    @Transactional
    public SmartHomeSceneView resetPresetScene(UserPrincipal user, String sceneKey) {
        requireAdmin(user);
        String key = sceneKey != null ? sceneKey.trim() : "";
        SmartHomeSceneEntity presetDefault = seedService.buildDefaultPresetScenes().stream()
                .filter(s -> s.getSceneKey().equals(key))
                .findFirst()
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "不存在该系统预设场景：" + key));
        SmartHomeSceneEntity existing = sceneRepository.findBySceneKey(key).orElseGet(SmartHomeSceneEntity::new);
        existing.setSceneKey(presetDefault.getSceneKey());
        existing.setName(presetDefault.getName());
        existing.setDescription(presetDefault.getDescription());
        existing.setIcon(presetDefault.getIcon());
        existing.setActionsJson(presetDefault.getActionsJson());
        existing.setEnabled(true);
        existing.setSystemPreset(true);
        existing = sceneRepository.save(existing);
        auditService.record(user.userId(), user.username(), "SMART_HOME_SCENE_RESET", "LOW", key);
        SmartHomeSceneView view = toSceneView(existing);
        eventBroker.publish("scene_updated", view);
        return view;
    }

    @Transactional
    public void deleteScene(UserPrincipal user, String sceneKey) {
        requireAdmin(user);
        SmartHomeSceneEntity scene = sceneRepository.findBySceneKey(sceneKey)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "场景不存在"));
        if (scene.isSystemPreset()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "系统预设场景不允许删除，可停用或编辑");
        }
        sceneRepository.delete(scene);
        auditService.record(user.userId(), user.username(), "SMART_HOME_SCENE_DELETE", "LOW", sceneKey);
        eventBroker.publish("scene_updated", Map.of("sceneKey", sceneKey, "deleted", true));
    }

    @Transactional
    public SceneActivationResult activateScene(UserPrincipal user, String sceneKey, String source) {
        SmartHomeSceneEntity scene = sceneRepository.findBySceneKey(sceneKey)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "场景不存在：" + sceneKey));
        if (!scene.isEnabled()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "场景已停用：" + scene.getName());
        }
        List<SceneActionSpec> specs = parseSceneActions(scene.getActionsJson());
        List<SmartHomeDeviceView> updated = new ArrayList<>();
        List<String> notices = new ArrayList<>();
        int pendingCount = 0;

        for (SceneActionSpec spec : specs) {
            Optional<SmartHomeDeviceEntity> opt = deviceRepository.findByDeviceKey(spec.deviceKey());
            if (opt.isEmpty()) {
                notices.add("设备不存在已跳过：" + spec.deviceKey());
                continue;
            }
            SmartHomeDeviceEntity targetDevice = opt.get();
            if (!targetDevice.isEnabled() || !targetDevice.isOnline() || "OFFLINE".equalsIgnoreCase(targetDevice.getDeviceStatus())) {
                notices.add("设备「" + targetDevice.getName() + "」当前离线或停用，已跳过");
                continue;
            }
            if (spec.delaySeconds() != null && spec.delaySeconds() > 0 && scheduleService != null) {
                try {
                    scheduleService.scheduleAction(
                            user,
                            new ScheduledActionCreateRequest(
                                    "DEVICE",
                                    spec.deviceKey(),
                                    null,
                                    spec.command(),
                                    spec.delaySeconds(),
                                    null,
                                    "场景「" + scene.getName() + "」延时联动",
                                    source != null ? source : "SCENE"
                            )
                    );
                    notices.add("设备「" + targetDevice.getName() + "」将在 " + spec.delaySeconds() + " 秒后延时执行");
                } catch (Exception ex) {
                    notices.add("设备「" + targetDevice.getName() + "」延时预约未创建：" + ex.getMessage());
                }
                continue;
            }
            DeviceControlResult res = controlDevice(
                    user,
                    spec.deviceKey(),
                    spec.command(),
                    source != null ? source : "SCENE",
                    null
            );
            if (res.requiresApproval()) {
                pendingCount++;
                notices.add(res.message());
            } else if (res.device() != null) {
                updated.add(res.device());
            }
        }

        auditService.record(
                user.userId(),
                user.username(),
                "SMART_HOME_SCENE_ACTIVATE",
                "LOW",
                scene.getSceneKey() + " (executed=" + updated.size() + ", pending=" + pendingCount + ")"
        );

        SceneActivationResult result = new SceneActivationResult(
                scene.getSceneKey(),
                scene.getName(),
                specs.size(),
                updated.size(),
                pendingCount,
                notices,
                updated
        );
        eventBroker.publish("scene_activated", result);
        return result;
    }

    @Transactional(readOnly = true)
    public EnergyOverviewView getEnergyOverview() {
        seedService.ensureSeeded();
        return buildEnergyOverview(listRooms(), listDevices(null));
    }

    private EnergyOverviewView buildEnergyOverview(List<SmartHomeRoomView> rooms, List<SmartHomeDeviceView> devices) {
        Map<String, String> roomNameMap = new HashMap<>();
        for (SmartHomeRoomView r : rooms) {
            roomNameMap.put(r.code(), r.name());
        }

        double totalWatts = 0.0;
        int onlineCount = 0;
        int virtualCount = 0;
        int haCount = 0;
        Map<String, Double> roomWatts = new LinkedHashMap<>();
        Map<String, Integer> roomActiveCount = new LinkedHashMap<>();
        List<DeviceEnergyBreakdown> deviceBreakdowns = new ArrayList<>();
        List<EnergyAnomalyAlert> anomalies = new ArrayList<>();

        for (SmartHomeRoomView r : rooms) {
            roomWatts.put(r.code(), 0.0);
            roomActiveCount.put(r.code(), 0);
        }

        for (SmartHomeDeviceView d : devices) {
            if (d.online()) onlineCount++;
            if (d.isVirtual()) virtualCount++;
            else haCount++;
            if ("POWER_METER".equalsIgnoreCase(d.deviceType())) continue;

            double w = Math.max(0.0, d.powerWatts());
            totalWatts += w;
            roomWatts.merge(d.roomCode(), w, Double::sum);
            if (w >= 5.0) {
                roomActiveCount.merge(d.roomCode(), 1, Integer::sum);
            }
            deviceBreakdowns.add(new DeviceEnergyBreakdown(
                    d.deviceKey(), d.name(), d.roomCode(), d.deviceType(), w, d.isVirtual()
            ));
            if (w >= 900.0) {
                anomalies.add(new EnergyAnomalyAlert(
                        d.deviceKey(),
                        d.name(),
                        w,
                        w >= 1100.0 ? "HIGH" : "WARN",
                        "设备实时功率较高（" + w + "W），建议关注运行时长或切换节能模式"
                ));
            }
        }

        List<RoomEnergyBreakdown> byRoom = new ArrayList<>();
        for (SmartHomeRoomView r : rooms) {
            double w = round1(roomWatts.getOrDefault(r.code(), 0.0));
            byRoom.add(new RoomEnergyBreakdown(r.code(), r.name(), w, roomActiveCount.getOrDefault(r.code(), 0)));
        }
        byRoom.sort((a, b) -> Double.compare(b.powerWatts(), a.powerWatts()));

        deviceBreakdowns.sort((a, b) -> Double.compare(b.powerWatts(), a.powerWatts()));
        List<DeviceEnergyBreakdown> topDevices = deviceBreakdowns.stream().limit(8).toList();

        double roundedTotal = round1(totalWatts);
        double dailyKwh = round1((roundedTotal * 8.5) / 1000.0);
        double monthlyCost = round1(dailyKwh * 30.0 * 0.56);

        List<SmartHomeStateLogView> logs = stateLogRepository.findTop60ByOrderByCreatedAtDesc().stream()
                .limit(20)
                .map(l -> new SmartHomeStateLogView(
                        l.getId(), l.getDeviceKey(), l.getUsername(), l.getSource(),
                        l.getCommand(), l.getPowerWatts(), l.getCreatedAt()
                ))
                .toList();

        return new EnergyOverviewView(
                roundedTotal, dailyKwh, monthlyCost,
                onlineCount, virtualCount, haCount,
                byRoom, topDevices, anomalies, logs
        );
    }

    @Transactional(readOnly = true)
    public List<CameraDeviceView> listCameras() {
        return deviceRepository.findAllByOrderByRoomCodeAscIdAsc().stream()
                .filter(d -> "CAMERA".equalsIgnoreCase(d.getDeviceType()))
                .map(d -> {
                    Map<String, Object> st = parseMap(d.getStateJson());
                    boolean privacy = Boolean.TRUE.equals(st.get("privacyEnabled"));
                    String streamStatus = String.valueOf(st.getOrDefault("streamStatus", "PREVIEW_RESERVED"));
                    return new CameraDeviceView(
                            d.getDeviceKey(),
                            d.getName(),
                            d.getRoomCode(),
                            d.isOnline(),
                            !"HOME_ASSISTANT".equalsIgnoreCase(d.getAdapterType()),
                            streamStatus,
                            privacy,
                            "已预留 go2rtc / Frigate / RTSP 实时画面嵌入接口（本阶段无真实摄像头硬件与视频流）",
                            "真实摄像头接入需先经用户隐私授权；初期不提供 AI 监控分析与录像功能"
                    );
                })
                .toList();
    }

    @Transactional(readOnly = true)
    public HaConfigView getHaConfig(UserPrincipal user) {
        requireAdmin(user);
        seedService.ensureSeeded();
        SmartHomeHaConfigEntity cfg = haConfigRepository.findTopByOrderByIdAsc().orElseGet(SmartHomeHaConfigEntity::new);
        return toHaConfigView(cfg);
    }

    private HaConfigView getHaSummaryForMember() {
        SmartHomeHaConfigEntity cfg = haConfigRepository.findTopByOrderByIdAsc().orElseGet(SmartHomeHaConfigEntity::new);
        return new HaConfigView(
                "",
                cfg.getTokenEncrypted() != null && !cfg.getTokenEncrypted().isBlank(),
                null,
                cfg.isEnabled(),
                cfg.isVerifySsl(),
                cfg.getSyncIntervalSec(),
                cfg.getLastSyncStatus(),
                cfg.getLastSyncMessage(),
                cfg.getLastSyncedAt(),
                cfg.getUpdatedAt()
        );
    }

    @Transactional
    public HaConfigView updateHaConfig(UserPrincipal user, HaConfigUpdateRequest req) {
        requireAdmin(user);
        SmartHomeHaConfigEntity cfg = haConfigRepository.findTopByOrderByIdAsc().orElseGet(SmartHomeHaConfigEntity::new);
        if (req.baseUrl() != null) {
            String trimmed = req.baseUrl().trim();
            cfg.setBaseUrl(trimmed.isEmpty() ? "" : HomeAssistantAdapter.normalizeHttpUrl(trimmed));
        }
        if (Boolean.TRUE.equals(req.clearToken())) {
            cfg.setTokenEncrypted(null);
            cfg.setTokenMask(null);
        } else if (req.accessToken() != null && !req.accessToken().isBlank()) {
            String token = req.accessToken().trim();
            cfg.setTokenEncrypted(cryptoService.encrypt(token));
            cfg.setTokenMask(cryptoService.mask(token));
        }
        if (req.enabled() != null) cfg.setEnabled(req.enabled());
        if (req.verifySsl() != null) cfg.setVerifySsl(req.verifySsl());
        if (req.syncIntervalSec() != null) {
            cfg.setSyncIntervalSec(Math.max(5, Math.min(3600, req.syncIntervalSec())));
        }
        if (cfg.getBaseUrl().isBlank()) {
            cfg.setLastSyncStatus("NOT_CONFIGURED");
            cfg.setLastSyncMessage("尚未配置 Home Assistant 服务地址");
        } else if (cfg.isEnabled()) {
            cfg.setLastSyncStatus("CONFIGURED");
            cfg.setLastSyncMessage("已保存配置，请点击测试连接验证连通性");
        } else {
            cfg.setLastSyncStatus("DISABLED");
            cfg.setLastSyncMessage("Home Assistant 集成已保存但处于停用状态");
        }
        cfg.setUpdatedByUserId(user.userId());
        cfg = haConfigRepository.save(cfg);
        auditService.record(user.userId(), user.username(), "SMART_HOME_HA_CONFIG_UPDATE", "SENSITIVE",
                "baseUrl=" + cfg.getBaseUrl() + ", enabled=" + cfg.isEnabled());
        return toHaConfigView(cfg);
    }

    @Transactional
    public HaProbeResult testHaConnection(UserPrincipal user) {
        requireAdmin(user);
        SmartHomeHaConfigEntity cfg = haConfigRepository.findTopByOrderByIdAsc().orElseGet(SmartHomeHaConfigEntity::new);
        HomeAssistantAdapter.ProbeResult probe = homeAssistantAdapter.probeConnection(cfg);
        cfg.setLastSyncStatus(probe.status());
        cfg.setLastSyncMessage(truncate(probe.message(), 255));
        cfg.setLastSyncedAt(Instant.now());
        haConfigRepository.save(cfg);
        return new HaProbeResult(probe.ok(), probe.status(), probe.message(), 0);
    }

    @Transactional
    public HaProbeResult syncFromHa(UserPrincipal user) {
        requireAdmin(user);
        SmartHomeHaConfigEntity cfg = haConfigRepository.findTopByOrderByIdAsc().orElseGet(SmartHomeHaConfigEntity::new);
        if (!cfg.isEnabled() || cfg.getBaseUrl() == null || cfg.getBaseUrl().isBlank()) {
            return new HaProbeResult(false, "NOT_CONFIGURED", "Home Assistant 未启用或未配置", 0);
        }
        Map<String, Map<String, Object>> haStates = homeAssistantAdapter.fetchStatesByEntityId(cfg);
        int synced = 0;
        for (SmartHomeDeviceEntity dev : deviceRepository.findAllByOrderByRoomCodeAscIdAsc()) {
            if ("HOME_ASSISTANT".equalsIgnoreCase(dev.getAdapterType()) && dev.getHaEntityId() != null) {
                Map<String, Object> entityState = haStates.get(dev.getHaEntityId());
                if (entityState != null) {
                    Map<String, Object> next = new LinkedHashMap<>(parseMap(dev.getStateJson()));
                    Object rawState = entityState.get("state");
                    next.put("haState", rawState);
                    if ("on".equalsIgnoreCase(String.valueOf(rawState))) next.put("power", true);
                    else if ("off".equalsIgnoreCase(String.valueOf(rawState))) next.put("power", false);
                    Object attrs = entityState.get("attributes");
                    if (attrs instanceof Map<?, ?> attrMap) {
                        Double bVal = parseOptionalDouble(attrMap.get("brightness"));
                        if (bVal != null) {
                            int pct = (int) Math.max(0L, Math.min(100L, Math.round((bVal / 255.0) * 100.0)));
                            next.put("brightness", pct);
                        }
                        Double tVal = parseOptionalDouble(attrMap.get("temperature"));
                        if (tVal != null) {
                            next.put("targetTemp", (int) Math.round(tVal));
                        }
                    }
                    boolean isOnline = !"unavailable".equalsIgnoreCase(String.valueOf(rawState));
                    dev.setStateJson(toJson(next));
                    dev.setOnline(isOnline);
                    dev.setDeviceStatus(isOnline ? "ONLINE" : "OFFLINE");
                    deviceRepository.save(dev);
                    synced++;
                }
            }
        }
        cfg.setLastSyncStatus("CONNECTED");
        cfg.setLastSyncMessage("已从 Home Assistant 同步 " + synced + " 个绑定实体");
        cfg.setLastSyncedAt(Instant.now());
        haConfigRepository.save(cfg);
        eventBroker.publish("ha_synced", Map.of("syncedCount", synced));
        return new HaProbeResult(true, "CONNECTED", cfg.getLastSyncMessage(), synced);
    }

    @Transactional(readOnly = true)
    public List<HaDiscoveredEntityView> listHaDiscoveredEntities(UserPrincipal user) {
        requireAdmin(user);
        SmartHomeHaConfigEntity cfg = haConfigRepository.findTopByOrderByIdAsc().orElseGet(SmartHomeHaConfigEntity::new);
        if (!cfg.isEnabled() || cfg.getBaseUrl() == null || cfg.getBaseUrl().isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "请先保存并启用 Home Assistant 地址与访问令牌");
        }
        Map<String, Map<String, Object>> haStates = homeAssistantAdapter.fetchStatesByEntityId(cfg);
        Map<String, String> boundMap = new LinkedHashMap<>();
        for (SmartHomeDeviceEntity dev : deviceRepository.findAllByOrderByRoomCodeAscIdAsc()) {
            if (dev.getHaEntityId() != null && !dev.getHaEntityId().isBlank()) {
                boundMap.put(dev.getHaEntityId().trim(), dev.getDeviceKey());
            }
        }
        Set<String> supportedDomains = Set.of(
                "light", "switch", "climate", "cover", "fan", "media_player", "lock", "sensor", "binary_sensor", "camera"
        );
        List<HaDiscoveredEntityView> out = new ArrayList<>();
        for (Map.Entry<String, Map<String, Object>> entry : haStates.entrySet()) {
            String entityId = entry.getKey();
            int dotIdx = entityId.indexOf('.');
            if (dotIdx <= 0) continue;
            String domain = entityId.substring(0, dotIdx).toLowerCase(Locale.ROOT);
            if (!supportedDomains.contains(domain)) continue;
            Map<String, Object> body = entry.getValue();
            String state = String.valueOf(body.getOrDefault("state", "unknown"));
            String friendlyName = entityId;
            Object attrsObj = body.get("attributes");
            if (attrsObj instanceof Map<?, ?> attrs && attrs.get("friendly_name") != null) {
                friendlyName = String.valueOf(attrs.get("friendly_name"));
            }
            String boundKey = boundMap.get(entityId);
            out.add(new HaDiscoveredEntityView(
                    entityId,
                    domain,
                    friendlyName,
                    state,
                    boundKey != null,
                    boundKey
            ));
        }
        return out;
    }

    @Transactional
    public int applyHaWsStateChange(String entityId, String rawState, Map<String, Object> attrMap) {
        if (entityId == null || entityId.isBlank()) return 0;
        int updated = 0;
        for (SmartHomeDeviceEntity dev : deviceRepository.findAllByOrderByRoomCodeAscIdAsc()) {
            if ("HOME_ASSISTANT".equalsIgnoreCase(dev.getAdapterType()) && entityId.equals(dev.getHaEntityId())) {
                Map<String, Object> next = new LinkedHashMap<>(parseMap(dev.getStateJson()));
                next.put("haState", rawState);
                if ("on".equalsIgnoreCase(rawState)) next.put("power", true);
                else if ("off".equalsIgnoreCase(rawState)) next.put("power", false);
                if (attrMap != null) {
                    Double bVal = parseOptionalDouble(attrMap.get("brightness"));
                    if (bVal != null) {
                        next.put("brightness", (int) Math.max(0L, Math.min(100L, Math.round((bVal / 255.0) * 100.0))));
                    }
                    Double tVal = parseOptionalDouble(attrMap.get("temperature"));
                    if (tVal != null) {
                        next.put("targetTemp", (int) Math.round(tVal));
                    }
                }
                boolean isOnline = !"unavailable".equalsIgnoreCase(rawState);
                dev.setStateJson(toJson(next));
                dev.setOnline(isOnline);
                dev.setDeviceStatus(isOnline ? "ONLINE" : "OFFLINE");
                deviceRepository.save(dev);
                eventBroker.publish("device_updated", toDeviceView(dev));
                updated++;
            }
        }
        return updated;
    }

    @Transactional
    public Map<String, Object> getEnergyHistory(UserPrincipal user) {
        seedService.ensureSeeded();
        Long familyId = user.effectiveFamilyId();
        EnergyOverviewView overview = getEnergyOverview();
        double totalWatts = overview.totalPowerWatts();
        double voltage = 220.4;
        double currentAmps = round1(totalWatts / voltage);

        if (energySnapshotRepository != null) {
            SmartHomeEnergySnapshotEntity snap = new SmartHomeEnergySnapshotEntity();
            snap.setFamilyId(familyId);
            snap.setTotalWatts(totalWatts);
            snap.setVoltage(voltage);
            snap.setCurrentAmps(currentAmps);
            snap.setEstimatedKwh(overview.estimatedDailyKwh());
            snap.setSimulated(overview.haDeviceCount() == 0);
            snap.setRecordedAt(Instant.now());
            energySnapshotRepository.save(snap);
        }

        List<Map<String, Object>> history = energySnapshotRepository != null
                ? energySnapshotRepository.findTop48ByFamilyIdOrderByRecordedAtDescIdDesc(familyId).stream()
                        .map(s -> Map.<String, Object>of(
                                "id", s.getId(),
                                "totalWatts", s.getTotalWatts(),
                                "voltage", s.getVoltage(),
                                "currentAmps", s.getCurrentAmps(),
                                "estimatedKwh", s.getEstimatedKwh(),
                                "isSimulated", s.isSimulated(),
                                "recordedAt", s.getRecordedAt()
                        ))
                        .toList()
                : List.of();

        boolean isSimulated = overview.haDeviceCount() == 0;
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("totalPowerWatts", totalWatts);
        result.put("voltage", voltage);
        result.put("currentAmps", currentAmps);
        result.put("estimatedDailyKwh", overview.estimatedDailyKwh());
        result.put("estimatedMonthlyCostRmb", overview.estimatedMonthlyCostRmb());
        result.put("isSimulated", isSimulated);
        result.put("simulationNotice", isSimulated ? "当前无真实电力监测硬件，电压/电流/电量曲线为仿真模拟数据" : "已接入 Home Assistant 实体能耗数据");
        result.put("byRoom", overview.byRoom());
        result.put("anomalies", overview.anomalies());
        result.put("history", history);
        return result;
    }

    @Transactional(readOnly = true)
    public List<HomeFloorPlanView> listFloorPlans() {
        seedService.ensureSeeded();
        return floorPlanRepository.findAllByOrderByActiveDescVersionNoDescIdDesc().stream()
                .map(this::toFloorPlanView)
                .toList();
    }

    @Transactional(readOnly = true)
    public HomeFloorPlanView getActiveFloorPlan() {
        seedService.ensureSeeded();
        return floorPlanRepository.findFirstByActiveTrueOrderByUpdatedAtDesc()
                .map(this::toFloorPlanView)
                .orElseGet(() -> floorPlanRepository.findAllByOrderByActiveDescVersionNoDescIdDesc().stream()
                        .findFirst()
                        .map(this::toFloorPlanView)
                        .orElse(null));
    }

    @Transactional
    public HomeFloorPlanView saveFloorPlan(UserPrincipal user, FloorPlanSaveRequest req) {
        requireAdmin(user);
        String key = (req.planKey() != null && !req.planKey().isBlank())
                ? req.planKey().trim()
                : "plan_" + UUID.randomUUID().toString().replace("-", "").substring(0, 10);
        if (!key.matches("[a-zA-Z0-9_\\-]{2,64}")) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "planKey 仅支持 2-64 位字母数字下划线或连字符");
        }
        HomeFloorPlanEntity entity = floorPlanRepository.findByPlanKey(key).orElseGet(HomeFloorPlanEntity::new);
        boolean isNew = entity.getId() == null;
        if (!isNew && req.expectedVersion() != null && req.expectedVersion() != entity.getVersionNo()) {
            throw new ResponseStatusException(
                    HttpStatus.CONFLICT,
                    "该户型已被其他页面更新至 v" + entity.getVersionNo() + "，请先刷新最新版本避免覆盖"
            );
        }
        if (!isNew) {
            recordFloorPlanVersionSnapshotIfMissing(entity, "历史基准版本 v" + entity.getVersionNo());
        }
        entity.setPlanKey(key);
        entity.setName(req.name() != null && !req.name().isBlank() ? req.name().trim() : key);
        entity.setDescription(req.description() != null ? req.description().trim() : "");
        entity.setSourceType(req.sourceType() != null && !req.sourceType().isBlank() ? req.sourceType().trim().toUpperCase(Locale.ROOT) : "CUSTOM_JSON");
        if (req.imageRef() != null) entity.setImageRef(req.imageRef().trim());
        entity.setSample(Boolean.TRUE.equals(req.isSample()));
        entity.setVersionNo(isNew ? 1 : entity.getVersionNo() + 1);
        entity.setWidthMeters(req.widthMeters() != null ? Math.max(4.0, Math.min(80.0, req.widthMeters())) : 13.6);
        entity.setDepthMeters(req.depthMeters() != null ? Math.max(4.0, Math.min(80.0, req.depthMeters())) : 13.4);
        entity.setStylePreset(req.stylePreset() != null && !req.stylePreset().isBlank() ? req.stylePreset().trim() : "modern_warm");
        entity.setLayoutJson(toJson(req.layout() != null ? req.layout() : Map.of()));
        entity.setCreatedByUserId(user.userId());

        if (Boolean.TRUE.equals(req.activate())) {
            deactivateAllFloorPlans();
            entity.setActive(true);
        }
        entity = floorPlanRepository.save(entity);
        String summary = (req.changeSummary() != null && !req.changeSummary().isBlank())
                ? truncate(req.changeSummary().trim(), 240)
                : (isNew ? "初始化户型版本 v1" : "保存户型更新 v" + entity.getVersionNo());
        saveFloorPlanVersionSnapshot(entity, summary, user.userId());
        auditService.record(user.userId(), user.username(), "FLOOR_PLAN_SAVE", "LOW", key + " v" + entity.getVersionNo());
        HomeFloorPlanView view = toFloorPlanView(entity);
        if (entity.isActive()) {
            eventBroker.publish("floor_plan_activated", view);
        }
        return view;
    }

    @Transactional(readOnly = true)
    public List<HomeFloorPlanVersionSummaryView> listFloorPlanVersions(Long planId) {
        HomeFloorPlanEntity plan = floorPlanRepository.findById(planId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "户型不存在"));
        if (floorPlanVersionRepository != null) {
            List<HomeFloorPlanVersionEntity> versions = floorPlanVersionRepository.findByFloorPlanIdOrderByVersionNoDesc(planId);
            if (!versions.isEmpty()) {
                return versions.stream().map(this::toVersionSummaryView).toList();
            }
        }
        return List.of(new HomeFloorPlanVersionSummaryView(
                plan.getId(),
                plan.getId(),
                plan.getPlanKey(),
                plan.getVersionNo(),
                plan.getName(),
                "当前激活版本 v" + plan.getVersionNo(),
                plan.getSourceType(),
                plan.getWidthMeters(),
                plan.getDepthMeters(),
                plan.getStylePreset(),
                plan.getCreatedByUserId(),
                plan.getUpdatedAt()
        ));
    }

    @Transactional(readOnly = true)
    public HomeFloorPlanVersionDetailView getFloorPlanVersion(Long planId, int versionNo) {
        HomeFloorPlanEntity plan = floorPlanRepository.findById(planId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "户型不存在"));
        if (floorPlanVersionRepository != null) {
            Optional<HomeFloorPlanVersionEntity> opt = floorPlanVersionRepository.findByFloorPlanIdAndVersionNo(planId, versionNo);
            if (opt.isPresent()) {
                return toVersionDetailView(opt.get());
            }
        }
        if (plan.getVersionNo() == versionNo) {
            return new HomeFloorPlanVersionDetailView(
                    plan.getId(),
                    plan.getId(),
                    plan.getPlanKey(),
                    plan.getVersionNo(),
                    plan.getName(),
                    "当前版本 v" + plan.getVersionNo(),
                    plan.getSourceType(),
                    plan.getWidthMeters(),
                    plan.getDepthMeters(),
                    plan.getStylePreset(),
                    parseMap(plan.getLayoutJson()),
                    plan.getCreatedByUserId(),
                    plan.getUpdatedAt()
            );
        }
        throw new ResponseStatusException(HttpStatus.NOT_FOUND, "指定户型历史版本不存在：v" + versionNo);
    }

    @Transactional
    public HomeFloorPlanView restoreFloorPlanVersion(UserPrincipal user, Long planId, int versionNo) {
        requireAdmin(user);
        HomeFloorPlanEntity plan = floorPlanRepository.findById(planId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "户型不存在"));
        if (floorPlanVersionRepository == null) {
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "版本历史存储未启用");
        }
        HomeFloorPlanVersionEntity targetVer = floorPlanVersionRepository.findByFloorPlanIdAndVersionNo(planId, versionNo)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "指定户型历史版本不存在：v" + versionNo));

        recordFloorPlanVersionSnapshotIfMissing(plan, "恢复前快照 v" + plan.getVersionNo());
        deactivateAllFloorPlans();
        plan.setName(targetVer.getName());
        plan.setSourceType(targetVer.getSourceType());
        plan.setWidthMeters(targetVer.getWidthMeters());
        plan.setDepthMeters(targetVer.getDepthMeters());
        plan.setStylePreset(targetVer.getStylePreset());
        plan.setLayoutJson(targetVer.getLayoutJson());
        plan.setVersionNo(plan.getVersionNo() + 1);
        plan.setActive(true);
        plan.setCreatedByUserId(user.userId());
        plan = floorPlanRepository.save(plan);

        saveFloorPlanVersionSnapshot(plan, "从历史版本 v" + versionNo + " 恢复", user.userId());
        auditService.record(user.userId(), user.username(), "FLOOR_PLAN_RESTORE", "LOW",
                plan.getPlanKey() + " v" + versionNo + " -> v" + plan.getVersionNo());
        HomeFloorPlanView view = toFloorPlanView(plan);
        eventBroker.publish("floor_plan_activated", view);
        return view;
    }

    @Transactional
    public List<SmartHomeDeviceView> updateFloorPlanDeviceBindings(
            UserPrincipal user,
            Long planId,
            FloorPlanDeviceBindingUpdateRequest req
    ) {
        requireAdmin(user);
        HomeFloorPlanEntity plan = floorPlanRepository.findById(planId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "户型不存在"));
        List<DeviceBindingPositionItem> items = req != null && req.bindings() != null ? req.bindings() : List.of();
        List<SmartHomeDeviceView> updated = new ArrayList<>();
        for (DeviceBindingPositionItem item : items) {
            if (item.deviceKey() == null || item.deviceKey().isBlank()) continue;
            SmartHomeDeviceEntity dev = findDeviceOrThrow(item.deviceKey());
            if (item.roomCode() != null && !item.roomCode().isBlank()) {
                String rc = item.roomCode().trim();
                roomRepository.findByCode(rc)
                        .orElseThrow(() -> new ResponseStatusException(HttpStatus.BAD_REQUEST, "目标房间不存在：" + rc));
                dev.setRoomCode(rc);
            }
            if (item.position3d() != null) {
                dev.setPosition3dJson(toJson(item.position3d()));
            }
            dev.setUpdatedAt(Instant.now());
            dev = deviceRepository.save(dev);
            SmartHomeDeviceView dv = toDeviceView(dev);
            updated.add(dv);
            eventBroker.publish("device_updated", dv);
        }
        auditService.record(user.userId(), user.username(), "FLOOR_PLAN_BINDINGS", "LOW",
                plan.getPlanKey() + " updated=" + updated.size());
        return updated;
    }

    private void recordFloorPlanVersionSnapshotIfMissing(HomeFloorPlanEntity plan, String summary) {
        if (floorPlanVersionRepository == null || plan.getId() == null) return;
        if (floorPlanVersionRepository.findByFloorPlanIdAndVersionNo(plan.getId(), plan.getVersionNo()).isPresent()) {
            return;
        }
        saveFloorPlanVersionSnapshot(plan, summary, plan.getCreatedByUserId());
    }

    private void saveFloorPlanVersionSnapshot(HomeFloorPlanEntity plan, String summary, Long userId) {
        if (floorPlanVersionRepository == null || plan.getId() == null) return;
        if (floorPlanVersionRepository.findByFloorPlanIdAndVersionNo(plan.getId(), plan.getVersionNo()).isPresent()) {
            return;
        }
        HomeFloorPlanVersionEntity snap = new HomeFloorPlanVersionEntity();
        snap.setFloorPlanId(plan.getId());
        snap.setPlanKey(plan.getPlanKey());
        snap.setVersionNo(plan.getVersionNo());
        snap.setName(plan.getName());
        snap.setChangeSummary(summary != null ? summary : "");
        snap.setSourceType(plan.getSourceType());
        snap.setWidthMeters(plan.getWidthMeters());
        snap.setDepthMeters(plan.getDepthMeters());
        snap.setStylePreset(plan.getStylePreset());
        snap.setLayoutJson(plan.getLayoutJson());
        snap.setCreatedByUserId(userId);
        snap.setCreatedAt(Instant.now());
        floorPlanVersionRepository.save(snap);
    }

    private HomeFloorPlanVersionSummaryView toVersionSummaryView(HomeFloorPlanVersionEntity v) {
        return new HomeFloorPlanVersionSummaryView(
                v.getId(),
                v.getFloorPlanId(),
                v.getPlanKey(),
                v.getVersionNo(),
                v.getName(),
                v.getChangeSummary(),
                v.getSourceType(),
                v.getWidthMeters(),
                v.getDepthMeters(),
                v.getStylePreset(),
                v.getCreatedByUserId(),
                v.getCreatedAt()
        );
    }

    private HomeFloorPlanVersionDetailView toVersionDetailView(HomeFloorPlanVersionEntity v) {
        return new HomeFloorPlanVersionDetailView(
                v.getId(),
                v.getFloorPlanId(),
                v.getPlanKey(),
                v.getVersionNo(),
                v.getName(),
                v.getChangeSummary(),
                v.getSourceType(),
                v.getWidthMeters(),
                v.getDepthMeters(),
                v.getStylePreset(),
                parseMap(v.getLayoutJson()),
                v.getCreatedByUserId(),
                v.getCreatedAt()
        );
    }

    @Transactional
    public HomeFloorPlanView activateFloorPlan(UserPrincipal user, Long planId) {
        requireAdmin(user);
        HomeFloorPlanEntity target = floorPlanRepository.findById(planId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "户型版本不存在"));
        deactivateAllFloorPlans();
        target.setActive(true);
        target = floorPlanRepository.save(target);
        auditService.record(user.userId(), user.username(), "FLOOR_PLAN_ACTIVATE", "LOW", target.getPlanKey());
        HomeFloorPlanView view = toFloorPlanView(target);
        eventBroker.publish("floor_plan_activated", view);
        return view;
    }

    public FloorPlanUploadResult uploadFloorPlanImage(UserPrincipal user, MultipartFile file) {
        requireAdmin(user);
        if (file == null || file.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "请先选择要上传的户型图文件");
        }
        String rawName = file.getOriginalFilename() != null ? file.getOriginalFilename().trim() : "floorplan.png";
        String original = rawName.replace("\\", "/");
        int slashIdx = original.lastIndexOf('/');
        if (slashIdx >= 0) {
            original = original.substring(slashIdx + 1);
        }
        int dotIdx = original.lastIndexOf('.');
        String ext = dotIdx >= 0 ? original.substring(dotIdx).toLowerCase(Locale.ROOT) : "";
        if (!ALLOWED_FLOORPLAN_EXTS.contains(ext)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "仅支持 PNG、JPG、JPEG 或 PDF 格式户型图");
        }
        String safeBase = original.replace("..", "_").replaceAll("[^a-zA-Z0-9._\\-]", "_");
        String storedName = UUID.randomUUID().toString().replace("-", "").substring(0, 12) + "_" + safeBase;
        try {
            Files.createDirectories(floorPlanStorageDir);
            Path target = floorPlanStorageDir.resolve(storedName).normalize();
            if (!target.startsWith(floorPlanStorageDir)) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "非法文件路径");
            }
            file.transferTo(target);
            auditService.record(user.userId(), user.username(), "FLOOR_PLAN_UPLOAD", "LOW", storedName);
            return new FloorPlanUploadResult(
                    storedName,
                    "/api/smart-home/floor-plans/files/" + storedName,
                    file.getSize(),
                    "文件已安全保存，可用于 3D 场景底图叠加参考与人工尺寸校准（不构成全自动 CAD 识别）"
            );
        } catch (IOException ex) {
            throw new ResponseStatusException(HttpStatus.INTERNAL_SERVER_ERROR, "保存户型图失败：" + ex.getMessage());
        }
    }

    public Path resolveUploadedFloorPlanFile(String filename) {
        if (filename == null || filename.isBlank() || filename.contains("..") || filename.contains("/") || filename.contains("\\")) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "非法文件名");
        }
        Path target = floorPlanStorageDir.resolve(filename).normalize();
        if (!target.startsWith(floorPlanStorageDir) || !Files.exists(target) || !Files.isRegularFile(target)) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "户型底图文件不存在");
        }
        return target;
    }

    @Transactional(readOnly = true)
    public Map<String, Object> buildAiSummary() {
        seedService.ensureSeeded();
        List<SmartHomeRoomView> rooms = listRooms();
        List<SmartHomeDeviceView> devices = listDevices(null);
        List<SmartHomeSceneView> scenes = listScenes();
        EnergyOverviewView energy = buildEnergyOverview(rooms, devices);

        List<Map<String, Object>> devList = devices.stream().map(d -> {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("device_key", d.deviceKey());
            m.put("name", d.name());
            m.put("device_type", d.deviceType());
            m.put("room_code", d.roomCode());
            m.put("adapter_type", d.adapterType());
            m.put("is_virtual", d.isVirtual());
            m.put("online", d.online());
            m.put("power_watts", d.powerWatts());
            m.put("sensitive_control", d.sensitiveControl());
            m.put("state", d.state());
            return m;
        }).toList();

        List<Map<String, Object>> sceneList = scenes.stream().map(s -> Map.<String, Object>of(
                "scene_key", s.sceneKey(),
                "name", s.name(),
                "description", s.description(),
                "enabled", s.enabled()
        )).toList();

        Map<String, Object> summary = new LinkedHashMap<>();
        summary.put("rooms", rooms.stream().map(r -> Map.of("code", r.code(), "name", r.name())).toList());
        summary.put("devices", devList);
        summary.put("scenes", sceneList);
        summary.put("total_power_watts", energy.totalPowerWatts());
        summary.put("estimated_daily_kwh", energy.estimatedDailyKwh());
        summary.put("anomalies", energy.anomalies());
        summary.put("pending_schedules", scheduleService != null ? scheduleService.buildPendingSchedulesAiSummary(1L) : List.of());
        return summary;
    }

    private void deactivateAllFloorPlans() {
        for (HomeFloorPlanEntity p : floorPlanRepository.findAll()) {
            if (p.isActive()) {
                p.setActive(false);
                floorPlanRepository.save(p);
            }
        }
    }

    private void recomputeTotalPowerMeter() {
        Optional<SmartHomeDeviceEntity> meterOpt = deviceRepository.findByDeviceKey("main_breaker");
        if (meterOpt.isEmpty()) return;
        SmartHomeDeviceEntity meter = meterOpt.get();
        double sum = deviceRepository.findAllByOrderByRoomCodeAscIdAsc().stream()
                .filter(d -> !"POWER_METER".equalsIgnoreCase(d.getDeviceType()))
                .mapToDouble(SmartHomeDeviceEntity::getPowerWatts)
                .sum();
        Map<String, Object> st = new LinkedHashMap<>(parseMap(meter.getStateJson()));
        boolean closed = Boolean.TRUE.equals(st.getOrDefault("breakerClosed", true));
        double total = closed ? round1(sum) : 0.0;
        st.put("totalWatts", total);
        meter.setPowerWatts(total);
        meter.setStateJson(toJson(st));
        deviceRepository.save(meter);
    }

    private SmartHomeAdapter resolveAdapter(String adapterType) {
        if (homeAssistantAdapter.supports(adapterType)) {
            return homeAssistantAdapter;
        }
        if (infraredDeviceAdapter != null && infraredDeviceAdapter.supports(adapterType)) {
            return infraredDeviceAdapter;
        }
        return virtualIoTAdapter;
    }

    private SmartHomeDeviceEntity findDeviceOrThrow(String deviceKey) {
        return deviceRepository.findByDeviceKey(deviceKey != null ? deviceKey.trim() : "")
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "智能家居设备不存在：" + deviceKey));
    }

    private SmartHomeDeviceView toDeviceView(SmartHomeDeviceEntity e) {
        return new SmartHomeDeviceView(
                e.getId(),
                e.getDeviceKey(),
                e.getName(),
                e.getDeviceType(),
                e.getRoomCode(),
                e.getAdapterType(),
                !"HOME_ASSISTANT".equalsIgnoreCase(e.getAdapterType()),
                e.getHaEntityId(),
                e.isOnline(),
                e.getPowerWatts(),
                e.isSensitiveControl(),
                e.isEnabled(),
                parseMap(e.getStateJson()),
                parseMap(e.getCapabilitiesJson()),
                parseMap(e.getPosition3dJson()),
                e.getUpdatedAt()
        );
    }

    private SmartHomeSceneView toSceneView(SmartHomeSceneEntity s) {
        return new SmartHomeSceneView(
                s.getId(),
                s.getSceneKey(),
                s.getName(),
                s.getDescription(),
                s.getIcon(),
                parseSceneActions(s.getActionsJson()),
                s.isEnabled(),
                s.isSystemPreset(),
                s.getUpdatedAt()
        );
    }

    private HomeFloorPlanView toFloorPlanView(HomeFloorPlanEntity p) {
        return new HomeFloorPlanView(
                p.getId(),
                p.getPlanKey(),
                p.getName(),
                p.getDescription(),
                p.getSourceType(),
                p.getImageRef(),
                p.isSample(),
                p.isActive(),
                p.getVersionNo(),
                p.getWidthMeters(),
                p.getDepthMeters(),
                p.getStylePreset(),
                parseMap(p.getLayoutJson()),
                p.getCreatedAt(),
                p.getUpdatedAt()
        );
    }

    private HaConfigView toHaConfigView(SmartHomeHaConfigEntity cfg) {
        boolean hasToken = cfg.getTokenEncrypted() != null && !cfg.getTokenEncrypted().isBlank();
        return new HaConfigView(
                cfg.getBaseUrl(),
                hasToken,
                cfg.getTokenMask(),
                cfg.isEnabled(),
                cfg.isVerifySsl(),
                cfg.getSyncIntervalSec(),
                cfg.getLastSyncStatus(),
                cfg.getLastSyncMessage(),
                cfg.getLastSyncedAt(),
                cfg.getUpdatedAt()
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

    private static boolean isAdmin(UserPrincipal user) {
        return user != null && "ADMIN".equalsIgnoreCase(user.role());
    }

    private static void requireAdmin(UserPrincipal user) {
        if (!isAdmin(user)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "仅管理员可执行该智能家居配置操作");
        }
    }

    private static Double parseOptionalDouble(Object raw) {
        if (raw instanceof Number n) {
            return n.doubleValue();
        }
        if (raw != null) {
            try {
                return Double.parseDouble(String.valueOf(raw).trim());
            } catch (NumberFormatException ignored) {
                return null;
            }
        }
        return null;
    }

    private static double round1(double v) {
        return Math.round(v * 10.0) / 10.0;
    }

    private static String truncate(String s, int max) {
        if (s == null) return "";
        return s.length() > max ? s.substring(0, max) : s;
    }
}
