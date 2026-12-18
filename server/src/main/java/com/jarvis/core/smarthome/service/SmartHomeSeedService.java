package com.jarvis.core.smarthome.service;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.jarvis.core.smarthome.entity.*;
import com.jarvis.core.smarthome.repository.*;
import jakarta.annotation.PostConstruct;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.*;

/**
 * 幂等初始化 M07 虚拟 IoT 房间、设备、场景与 M08 示例户型（基于 docs/test.jpg）。
 */
@Service
public class SmartHomeSeedService {

    private final SmartHomeRoomRepository roomRepository;
    private final SmartHomeDeviceRepository deviceRepository;
    private final SmartHomeSceneRepository sceneRepository;
    private final HomeFloorPlanRepository floorPlanRepository;
    private final SmartHomeHaConfigRepository haConfigRepository;
    private final ObjectMapper objectMapper;

    public SmartHomeSeedService(
            SmartHomeRoomRepository roomRepository,
            SmartHomeDeviceRepository deviceRepository,
            SmartHomeSceneRepository sceneRepository,
            HomeFloorPlanRepository floorPlanRepository,
            SmartHomeHaConfigRepository haConfigRepository,
            ObjectMapper objectMapper
    ) {
        this.roomRepository = roomRepository;
        this.deviceRepository = deviceRepository;
        this.sceneRepository = sceneRepository;
        this.floorPlanRepository = floorPlanRepository;
        this.haConfigRepository = haConfigRepository;
        this.objectMapper = objectMapper;
    }

    @PostConstruct
    @Transactional
    public void ensureSeeded() {
        seedRooms();
        seedDevices();
        seedScenes();
        seedFloorPlan();
        seedHaConfig();
    }

    private void seedRooms() {
        if (roomRepository.count() > 0) return;
        List<Map<String, Object>> defs = List.of(
                room("esports_study", "北次卧 · 电竞书房/衣帽间", "study", 14.5, 10, 0.0, 0.0, 3.0, 3.6),
                room("north_mid_bedroom", "北中卧", "bedroom", 11.2, 20, 3.0, 0.0, 3.0, 3.6),
                room("kitchen", "厨房", "kitchen", 11.5, 30, 6.0, 0.0, 3.2, 3.6),
                room("entryway", "玄关", "entryway", 7.8, 40, 9.2, 0.0, 2.2, 3.6),
                room("guest_bathroom", "公卫", "bathroom", 4.3, 50, 0.0, 3.6, 2.4, 1.8),
                room("master_bathroom", "主卫", "bathroom", 4.6, 60, 0.0, 5.4, 2.4, 1.9),
                room("dining_room", "餐厅", "dining", 22.0, 70, 2.4, 3.6, 9.0, 3.2),
                room("master_bedroom", "南主卧", "bedroom", 15.8, 80, 0.0, 7.3, 3.8, 3.9),
                room("south_bedroom", "南次卧", "bedroom", 13.2, 90, 3.8, 6.8, 3.0, 4.4),
                room("living_room", "客厅", "living", 21.5, 100, 6.8, 6.8, 4.6, 4.4),
                room("terrace", "南向露台", "terrace", 10.2, 110, 6.8, 11.2, 4.4, 2.2)
        );
        Instant now = Instant.now();
        List<SmartHomeRoomEntity> entities = new ArrayList<>();
        for (Map<String, Object> d : defs) {
            SmartHomeRoomEntity r = new SmartHomeRoomEntity();
            r.setCode((String) d.get("code"));
            r.setName((String) d.get("name"));
            r.setRoomType((String) d.get("roomType"));
            r.setFloorLevel(1);
            r.setAreaSqm((Double) d.get("areaSqm"));
            r.setSortOrder((Integer) d.get("sortOrder"));
            r.setLayoutJson(toJson(d.get("layout")));
            r.setCreatedAt(now);
            r.setUpdatedAt(now);
            entities.add(r);
        }
        roomRepository.saveAll(entities);
    }

    private void seedDevices() {
        if (deviceRepository.count() > 0) return;
        List<SmartHomeDeviceEntity> list = List.of(
                dev("living_main_light", "客厅主吸顶灯", "LIGHT", "living_room", false, 24.0,
                        Map.of("power", true, "brightness", 80, "colorTemp", 4200, "rgb", "#ffe8c2"),
                        Map.of("power", true, "brightness", List.of(1, 100), "colorTemp", List.of(2700, 6500), "rgb", true),
                        pos(9.1, 2.6, 9.0, 0, "ceiling", "device.light_ceiling")),
                dev("living_ac", "客厅立式空调", "AC", "living_room", false, 760.0,
                        Map.of("power", true, "mode", "cool", "targetTemp", 24, "currentTemp", 25.0, "fanSpeed", "auto", "swing", true),
                        Map.of("power", true, "modes", List.of("cool", "heat", "fan", "dry", "auto"), "tempRange", List.of(16, 30)),
                        pos(10.95, 0.9, 7.35, -0.6, "floor", "device.ac_tower")),
                dev("living_tv", "客厅 75 寸电视", "TV", "living_room", false, 1.0,
                        Map.of("power", false, "volume", 26, "inputSource", "HDMI1"),
                        Map.of("power", true, "volume", List.of(0, 100), "inputs", List.of("HDMI1", "HDMI2", "AppleTV")),
                        pos(11.18, 1.15, 9.1, -1.57, "wall", "device.tv")),
                dev("living_curtain", "客厅电动窗帘", "CURTAIN", "living_room", false, 1.2,
                        Map.of("position", 85, "state", "open"),
                        Map.of("position", List.of(0, 100)),
                        pos(9.1, 2.3, 11.02, 0, "window", "device.curtain")),
                dev("living_cam_reserved", "客厅摄像头（接口预留）", "CAMERA", "living_room", false, 5.8,
                        Map.of("privacyEnabled", false, "streamStatus", "PREVIEW_RESERVED"),
                        Map.of("privacyEnabled", true, "rtspReserved", true),
                        pos(11.05, 2.45, 7.1, -2.3, "ceiling", "device.camera")),
                dev("living_env_sensor", "客厅温湿度与人体传感器", "SENSOR", "living_room", false, 0.2,
                        Map.of("temperature", 24.8, "humidity", 49, "motion", true),
                        Map.of("readonly", true),
                        pos(7.0, 1.35, 7.2, 0, "wall", "device.sensor")),
                dev("dining_light", "餐厅吊灯", "LIGHT", "dining_room", false, 18.0,
                        Map.of("power", true, "brightness", 65, "colorTemp", 3600, "rgb", "#ffdca8"),
                        Map.of("power", true, "brightness", List.of(1, 100), "colorTemp", List.of(2700, 6500)),
                        pos(8.0, 2.4, 5.2, 0, "ceiling", "device.light_pendant")),
                dev("dining_fan", "餐厅循环空气扇", "FAN", "dining_room", false, 0.5,
                        Map.of("power", false, "speed", 2, "oscillate", true),
                        Map.of("power", true, "speed", List.of(1, 3), "oscillate", true),
                        pos(10.4, 0.55, 5.6, -1.57, "floor", "device.fan")),
                dev("kitchen_light", "厨房平板灯", "LIGHT", "kitchen", false, 0.4,
                        Map.of("power", false, "brightness", 90, "colorTemp", 5000),
                        Map.of("power", true, "brightness", List.of(1, 100), "colorTemp", List.of(2700, 6500)),
                        pos(7.6, 2.6, 1.8, 0, "ceiling", "device.light_ceiling")),
                dev("kitchen_plug", "厨房净饮一体插座", "PLUG", "kitchen", false, 45.0,
                        Map.of("power", true, "loadWatts", 45.0),
                        Map.of("power", true),
                        pos(8.8, 1.0, 0.45, 0, "wall", "device.plug")),
                dev("entry_light", "玄关感应筒灯", "LIGHT", "entryway", false, 12.0,
                        Map.of("power", true, "brightness", 70, "colorTemp", 3800),
                        Map.of("power", true, "brightness", List.of(1, 100)),
                        pos(10.3, 2.6, 1.8, 0, "ceiling", "device.light_ceiling")),
                dev("front_door_lock", "入户智能门锁", "DOOR_LOCK", "entryway", true, 0.2,
                        Map.of("locked", true, "batteryPct", 88, "lastEvent", "已反锁"),
                        Map.of("locked", true, "requiresApproval", true),
                        pos(10.3, 1.15, 0.16, 0, "door", "device.lock")),
                dev("main_breaker", "主电箱总闸与总电表", "POWER_METER", "entryway", true, 920.0,
                        Map.of("breakerClosed", true, "voltage", 220.4, "totalWatts", 920.0),
                        Map.of("breakerClosed", true, "requiresApproval", true),
                        pos(11.2, 1.45, 2.4, -1.57, "wall", "device.meter")),
                dev("entry_cam_reserved", "玄关门铃摄像头（接口预留）", "CAMERA", "entryway", false, 5.8,
                        Map.of("privacyEnabled", false, "streamStatus", "PREVIEW_RESERVED"),
                        Map.of("privacyEnabled", true, "rtspReserved", true),
                        pos(10.9, 2.35, 0.35, -2.5, "wall", "device.camera")),
                dev("master_bed_light", "南主卧主灯", "LIGHT", "master_bedroom", false, 0.4,
                        Map.of("power", false, "brightness", 75, "colorTemp", 3200),
                        Map.of("power", true, "brightness", List.of(1, 100), "colorTemp", List.of(2700, 6500)),
                        pos(1.9, 2.6, 9.2, 0, "ceiling", "device.light_ceiling")),
                dev("master_bed_ac", "南主卧壁挂空调", "AC", "master_bedroom", false, 1.5,
                        Map.of("power", false, "mode", "cool", "targetTemp", 25, "currentTemp", 25.8, "fanSpeed", "low", "swing", false),
                        Map.of("power", true, "modes", List.of("cool", "heat", "fan", "dry"), "tempRange", List.of(16, 30)),
                        pos(0.25, 2.2, 9.1, 1.57, "wall", "device.ac_wall")),
                dev("master_bed_curtain", "南主卧电动窗帘", "CURTAIN", "master_bedroom", false, 1.2,
                        Map.of("position", 60, "state", "partial"),
                        Map.of("position", List.of(0, 100)),
                        pos(1.9, 2.3, 11.02, 0, "window", "device.curtain")),
                dev("south_bed_light", "南次卧吸顶灯", "LIGHT", "south_bedroom", false, 0.4,
                        Map.of("power", false, "brightness", 70, "colorTemp", 3800),
                        Map.of("power", true, "brightness", List.of(1, 100)),
                        pos(5.3, 2.6, 9.0, 0, "ceiling", "device.light_ceiling")),
                dev("north_mid_light", "北中卧吸顶灯", "LIGHT", "north_mid_bedroom", false, 0.4,
                        Map.of("power", false, "brightness", 70, "colorTemp", 3800),
                        Map.of("power", true, "brightness", List.of(1, 100)),
                        pos(4.5, 2.6, 1.8, 0, "ceiling", "device.light_ceiling")),
                dev("study_esports_light", "电竞书房 RGB 氛围灯", "LIGHT", "esports_study", false, 16.0,
                        Map.of("power", true, "brightness", 70, "colorTemp", 4500, "rgb", "#38bdf8"),
                        Map.of("power", true, "brightness", List.of(1, 100), "rgb", true),
                        pos(1.5, 2.55, 1.8, 0, "ceiling", "device.light_rgb")),
                dev("study_esports_pc", "电竞主机与双屏工作站", "PC_STATION", "esports_study", false, 2.5,
                        Map.of("power", false, "monitorPower", false, "rgbMode", "cyber_blue"),
                        Map.of("power", true, "monitorPower", true, "rgbMode", List.of("cyber_blue", "amber_warm", "off")),
                        pos(1.3, 0.88, 0.58, 0, "desk", "device.pc_station")),
                dev("study_ac", "电竞书房变频空调", "AC", "esports_study", false, 1.5,
                        Map.of("power", false, "mode", "cool", "targetTemp", 23, "currentTemp", 24.5, "fanSpeed", "auto", "swing", false),
                        Map.of("power", true, "modes", List.of("cool", "heat", "fan"), "tempRange", List.of(16, 30)),
                        pos(2.75, 2.2, 1.8, -1.57, "wall", "device.ac_wall")),
                dev("study_curtain", "电竞书房遮光窗帘", "CURTAIN", "esports_study", false, 1.2,
                        Map.of("position", 50, "state", "partial"),
                        Map.of("position", List.of(0, 100)),
                        pos(1.45, 2.3, 0.18, 0, "window", "device.curtain")),
                dev("terrace_washer", "露台洗烘一体机", "WASHER", "terrace", false, 1.0,
                        Map.of("power", false, "program", "快洗15分", "remainingMin", 0),
                        Map.of("power", true, "programs", List.of("标准洗", "快洗15分", "羽绒洗")),
                        pos(7.35, 0.45, 11.75, 0, "floor", "device.washer")),
                dev("master_bath_switch", "主卫智能浴霸开关", "SWITCH", "master_bathroom", false, 0.3,
                        Map.of("power", false, "loadWatts", 65.0),
                        Map.of("power", true),
                        pos(1.2, 2.55, 6.35, 0, "ceiling", "device.switch")),
                dev("guest_bath_switch", "公卫照明排风开关", "SWITCH", "guest_bathroom", false, 0.3,
                        Map.of("power", false, "loadWatts", 35.0),
                        Map.of("power", true),
                        pos(1.2, 2.55, 4.5, 0, "ceiling", "device.switch"))
        );
        deviceRepository.saveAll(list);
    }

    private void seedScenes() {
        if (sceneRepository.count() > 0) return;
        sceneRepository.saveAll(buildDefaultPresetScenes());
    }

    public List<SmartHomeSceneEntity> buildDefaultPresetScenes() {
        return List.of(
                scene("home_arrive", "回家模式", "开启玄关、客厅与餐厅照明，打开客厅窗帘与舒适空调", "home",
                        List.of(
                                act("entry_light", Map.of("power", true, "brightness", 80)),
                                act("living_main_light", Map.of("power", true, "brightness", 85, "colorTemp", 4200)),
                                act("dining_light", Map.of("power", true, "brightness", 70)),
                                act("living_curtain", Map.of("position", 100)),
                                act("living_ac", Map.of("power", true, "mode", "cool", "targetTemp", 25))
                        )),
                scene("away_mode", "离家模式", "关闭全屋照明、空调、电视与电竞设备，拉合客厅窗帘并确认反锁", "log-out",
                        List.of(
                                act("living_main_light", Map.of("power", false)),
                                act("dining_light", Map.of("power", false)),
                                act("entry_light", Map.of("power", false)),
                                act("kitchen_light", Map.of("power", false)),
                                act("master_bed_light", Map.of("power", false)),
                                act("south_bed_light", Map.of("power", false)),
                                act("north_mid_light", Map.of("power", false)),
                                act("study_esports_light", Map.of("power", false)),
                                act("living_ac", Map.of("power", false)),
                                act("master_bed_ac", Map.of("power", false)),
                                act("study_ac", Map.of("power", false)),
                                act("living_tv", Map.of("power", false)),
                                act("study_esports_pc", Map.of("power", false, "monitorPower", false)),
                                act("living_curtain", Map.of("position", 0))
                        )),
                scene("sleep_mode", "睡眠模式", "关闭公共区域灯光与电视，拉合主卧窗帘，主卧空调设为 26°C 静音", "moon",
                        List.of(
                                act("living_main_light", Map.of("power", false)),
                                act("dining_light", Map.of("power", false)),
                                act("entry_light", Map.of("power", false)),
                                act("living_tv", Map.of("power", false)),
                                act("master_bed_light", Map.of("power", false)),
                                act("master_bed_curtain", Map.of("position", 0)),
                                act("master_bed_ac", Map.of("power", true, "mode", "cool", "targetTemp", 26, "fanSpeed", "low"))
                        )),
                scene("wake_up", "起床模式", "拉开主卧与客厅窗帘，开启主卧柔光与餐厅灯光", "sunrise",
                        List.of(
                                act("master_bed_curtain", Map.of("position", 100)),
                                act("living_curtain", Map.of("position", 100)),
                                act("master_bed_light", Map.of("power", true, "brightness", 45, "colorTemp", 3500)),
                                act("dining_light", Map.of("power", true, "brightness", 75))
                        )),
                scene("esports_mode", "电竞房模式", "启动北次卧电竞主机与双屏、赛博蓝 RGB 氛围灯、23°C 制冷并拉合遮光窗帘", "gamepad",
                        List.of(
                                act("study_esports_pc", Map.of("power", true, "monitorPower", true, "rgbMode", "cyber_blue")),
                                act("study_esports_light", Map.of("power", true, "brightness", 65, "rgb", "#38bdf8")),
                                act("study_ac", Map.of("power", true, "mode", "cool", "targetTemp", 23, "fanSpeed", "medium")),
                                act("study_curtain", Map.of("position", 0))
                        )),
                scene("cinema_mode", "观影模式", "客厅调暗暖光至 20%、关闭客厅窗帘并开启 75 寸大屏电视", "film",
                        List.of(
                                act("living_main_light", Map.of("power", true, "brightness", 20, "colorTemp", 2900)),
                                act("dining_light", Map.of("power", false)),
                                act("living_curtain", Map.of("position", 0)),
                                act("living_tv", Map.of("power", true, "volume", 35, "inputSource", "AppleTV"))
                        )),
                scene("all_off", "全屋关闭", "关闭全屋所有非关键受控照明、空调与娱乐设备（保留电箱供电）", "power",
                        List.of(
                                act("living_main_light", Map.of("power", false)),
                                act("dining_light", Map.of("power", false)),
                                act("kitchen_light", Map.of("power", false)),
                                act("entry_light", Map.of("power", false)),
                                act("master_bed_light", Map.of("power", false)),
                                act("south_bed_light", Map.of("power", false)),
                                act("north_mid_light", Map.of("power", false)),
                                act("study_esports_light", Map.of("power", false)),
                                act("living_ac", Map.of("power", false)),
                                act("master_bed_ac", Map.of("power", false)),
                                act("study_ac", Map.of("power", false)),
                                act("dining_fan", Map.of("power", false)),
                                act("living_tv", Map.of("power", false)),
                                act("study_esports_pc", Map.of("power", false, "monitorPower", false)),
                                act("master_bath_switch", Map.of("power", false)),
                                act("guest_bath_switch", Map.of("power", false))
                        )),
                scene("eco_mode", "节能模式", "调低照明亮度至 50%、空调设 26°C 并关闭待机大功率设备", "leaf",
                        List.of(
                                act("living_main_light", Map.of("power", true, "brightness", 50)),
                                act("living_ac", Map.of("power", true, "mode", "cool", "targetTemp", 26, "fanSpeed", "low")),
                                act("study_esports_pc", Map.of("power", false, "monitorPower", false)),
                                act("living_tv", Map.of("power", false))
                        ))
        );
    }

    private void seedFloorPlan() {
        if (floorPlanRepository.count() > 0) return;
        Instant now = Instant.now();
        HomeFloorPlanEntity plan = new HomeFloorPlanEntity();
        plan.setPlanKey("sample_test_jpg_v1");
        plan.setName("示例户型 v1（基于 docs/test.jpg · 非真实房屋）");
        plan.setDescription("对照 docs/test.jpg 空间比例生成的四室两卫带露台开发测试示例户型，真实户型可在二阶段上传校准替换。");
        plan.setSourceType("SAMPLE_TEMPLATE");
        plan.setImageRef("/floorplans/sample-test-floorplan.jpg");
        plan.setSample(true);
        plan.setActive(true);
        plan.setVersionNo(1);
        plan.setWidthMeters(13.6);
        plan.setDepthMeters(13.4);
        plan.setStylePreset("modern_warm");
        plan.setLayoutJson(toJson(Map.of(
                "note", "示例户型（基于 docs/test.jpg），非真实房屋",
                "widthMeters", 13.6,
                "depthMeters", 13.4
        )));
        plan.setCreatedAt(now);
        plan.setUpdatedAt(now);
        floorPlanRepository.save(plan);
    }

    private void seedHaConfig() {
        if (haConfigRepository.count() > 0) return;
        Instant now = Instant.now();
        SmartHomeHaConfigEntity cfg = new SmartHomeHaConfigEntity();
        cfg.setBaseUrl("");
        cfg.setEnabled(false);
        cfg.setVerifySsl(true);
        cfg.setSyncIntervalSec(30);
        cfg.setLastSyncStatus("NOT_CONFIGURED");
        cfg.setLastSyncMessage("尚未配置 Home Assistant，当前由虚拟 IoT 沙盒运行");
        cfg.setCreatedAt(now);
        cfg.setUpdatedAt(now);
        haConfigRepository.save(cfg);
    }

    private static Map<String, Object> room(
            String code, String name, String roomType, double areaSqm, int sortOrder,
            double x, double z, double w, double d
    ) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("code", code);
        m.put("name", name);
        m.put("roomType", roomType);
        m.put("areaSqm", areaSqm);
        m.put("sortOrder", sortOrder);
        m.put("layout", Map.of("x", x, "z", z, "w", w, "d", d));
        return m;
    }

    private SmartHomeDeviceEntity dev(
            String key, String name, String type, String roomCode, boolean sensitive, double watts,
            Map<String, Object> state, Map<String, Object> capabilities, Map<String, Object> position3d
    ) {
        Instant now = Instant.now();
        SmartHomeDeviceEntity e = new SmartHomeDeviceEntity();
        e.setDeviceKey(key);
        e.setName(name);
        e.setDeviceType(type);
        e.setRoomCode(roomCode);
        e.setAdapterType("VIRTUAL");
        e.setOnline(true);
        e.setSensitiveControl(sensitive);
        e.setEnabled(true);
        e.setPowerWatts(watts);
        e.setStateJson(toJson(state));
        e.setCapabilitiesJson(toJson(capabilities));
        e.setPosition3dJson(toJson(position3d));
        e.setCreatedAt(now);
        e.setUpdatedAt(now);
        return e;
    }

    private SmartHomeSceneEntity scene(String key, String name, String desc, String icon, List<Map<String, Object>> actions) {
        Instant now = Instant.now();
        SmartHomeSceneEntity s = new SmartHomeSceneEntity();
        s.setSceneKey(key);
        s.setName(name);
        s.setDescription(desc);
        s.setIcon(icon);
        s.setActionsJson(toJson(actions));
        s.setEnabled(true);
        s.setSystemPreset(true);
        s.setCreatedAt(now);
        s.setUpdatedAt(now);
        return s;
    }

    private static Map<String, Object> act(String deviceKey, Map<String, Object> command) {
        return Map.of("deviceKey", deviceKey, "command", command);
    }

    private static Map<String, Object> pos(double x, double y, double z, double rotY, String mountType, String assetKey) {
        return Map.of("x", x, "y", y, "z", z, "rotY", rotY, "mountType", mountType, "assetKey", assetKey);
    }

    private String toJson(Object val) {
        try {
            return objectMapper.writeValueAsString(val);
        } catch (JsonProcessingException ex) {
            return "{}";
        }
    }
}
