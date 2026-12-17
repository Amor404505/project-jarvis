package com.jarvis.core.smarthome.adapter;

import com.jarvis.core.smarthome.entity.SmartHomeDeviceEntity;
import com.jarvis.core.smarthome.entity.SmartHomeHaConfigEntity;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ResponseStatusException;

import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

/**
 * 虚拟 IoT 设备物理与功率仿真适配器。
 * 在真实硬件采购到位前完整模拟灯具、空调、窗帘、风扇、电视、洗衣机、电竞主机、传感器、摄像头、门锁与总电表状态。
 */
@Component
public class VirtualIoTAdapter implements SmartHomeAdapter {

    private static final Set<String> VALID_AC_MODES = Set.of("cool", "heat", "fan", "dry", "auto");
    private static final Set<String> VALID_FAN_SPEEDS = Set.of("auto", "low", "medium", "high");

    @Override
    public boolean supports(String adapterType) {
        return adapterType == null || adapterType.isBlank() || "VIRTUAL".equalsIgnoreCase(adapterType.trim());
    }

    @Override
    public AdapterControlOutcome applyControl(
            SmartHomeDeviceEntity device,
            Map<String, Object> currentState,
            Map<String, Object> command,
            SmartHomeHaConfigEntity haConfig
    ) {
        if (!device.isOnline() || "OFFLINE".equalsIgnoreCase(device.getDeviceStatus())) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "虚拟设备当前离线，无法执行控制：" + device.getName());
        }
        Map<String, Object> next = new LinkedHashMap<>(currentState != null ? currentState : Map.of());
        Map<String, Object> cmd = command != null ? command : Map.of();
        String type = device.getDeviceType() != null ? device.getDeviceType().trim().toUpperCase(Locale.ROOT) : "SWITCH";

        boolean powerOn = readBoolean(next.get("power"), false);
        if (cmd.containsKey("toggle") && Boolean.TRUE.equals(readBooleanObj(cmd.get("toggle")))) {
            powerOn = !powerOn;
            next.put("power", powerOn);
        } else if (cmd.containsKey("power")) {
            powerOn = readBoolean(cmd.get("power"), powerOn);
            next.put("power", powerOn);
        }

        double watts = device.getPowerWatts();

        switch (type) {
            case "LIGHT" -> {
                int brightness = clampInt(cmd.getOrDefault("brightness", next.getOrDefault("brightness", 80)), 1, 100);
                int colorTemp = clampInt(cmd.getOrDefault("colorTemp", next.getOrDefault("colorTemp", 4000)), 2700, 6500);
                if (cmd.containsKey("brightness") && !cmd.containsKey("power") && !cmd.containsKey("toggle")) {
                    powerOn = brightness > 0;
                    next.put("power", powerOn);
                }
                next.put("brightness", brightness);
                next.put("colorTemp", colorTemp);
                if (cmd.containsKey("rgb")) {
                    next.put("rgb", String.valueOf(cmd.get("rgb")).trim());
                }
                watts = powerOn ? round1(6.0 + 28.0 * (brightness / 100.0)) : 0.4;
            }
            case "AC" -> {
                String mode = String.valueOf(cmd.getOrDefault("mode", next.getOrDefault("mode", "cool"))).toLowerCase(Locale.ROOT);
                if (!VALID_AC_MODES.contains(mode)) mode = "cool";
                int targetTemp = clampInt(cmd.getOrDefault("targetTemp", next.getOrDefault("targetTemp", 24)), 16, 30);
                String fanSpeed = String.valueOf(cmd.getOrDefault("fanSpeed", next.getOrDefault("fanSpeed", "auto"))).toLowerCase(Locale.ROOT);
                if (!VALID_FAN_SPEEDS.contains(fanSpeed)) fanSpeed = "auto";
                boolean swing = readBoolean(cmd.getOrDefault("swing", next.getOrDefault("swing", false)), false);
                next.put("mode", mode);
                next.put("targetTemp", targetTemp);
                next.put("fanSpeed", fanSpeed);
                next.put("swing", swing);
                if (!next.containsKey("currentTemp")) {
                    next.put("currentTemp", 25.5);
                }
                if (powerOn) {
                    watts = switch (mode) {
                        case "heat" -> 1150.0;
                        case "cool" -> targetTemp <= 22 ? 980.0 : 760.0;
                        case "dry" -> 520.0;
                        case "fan" -> 65.0;
                        default -> 680.0;
                    };
                } else {
                    watts = 1.5;
                }
            }
            case "CURTAIN" -> {
                int pos = clampInt(cmd.getOrDefault("position", next.getOrDefault("position", 100)), 0, 100);
                if (cmd.containsKey("action")) {
                    String act = String.valueOf(cmd.get("action")).toLowerCase(Locale.ROOT);
                    if ("open".equals(act)) pos = 100;
                    else if ("close".equals(act)) pos = 0;
                } else if (cmd.containsKey("power") && !cmd.containsKey("position")) {
                    pos = powerOn ? 100 : 0;
                }
                next.put("position", pos);
                next.put("state", pos >= 95 ? "open" : (pos <= 5 ? "closed" : "partial"));
                watts = 1.2;
            }
            case "FAN" -> {
                int speed = clampInt(cmd.getOrDefault("speed", next.getOrDefault("speed", 2)), 1, 3);
                boolean oscillate = readBoolean(cmd.getOrDefault("oscillate", next.getOrDefault("oscillate", true)), true);
                next.put("speed", speed);
                next.put("oscillate", oscillate);
                watts = powerOn ? (16.0 + speed * 12.0) : 0.5;
            }
            case "TV" -> {
                int volume = clampInt(cmd.getOrDefault("volume", next.getOrDefault("volume", 28)), 0, 100);
                String source = String.valueOf(cmd.getOrDefault("inputSource", next.getOrDefault("inputSource", "HDMI1")));
                next.put("volume", volume);
                next.put("inputSource", source);
                watts = powerOn ? 135.0 : 1.0;
            }
            case "WASHER" -> {
                String program = String.valueOf(cmd.getOrDefault("program", next.getOrDefault("program", "标准洗")));
                next.put("program", program);
                next.put("remainingMin", powerOn ? 38 : 0);
                watts = powerOn ? 460.0 : 1.0;
            }
            case "PC_STATION" -> {
                boolean monitorPower = readBoolean(cmd.getOrDefault("monitorPower", cmd.getOrDefault("power", next.getOrDefault("monitorPower", powerOn))), powerOn);
                String rgbMode = String.valueOf(cmd.getOrDefault("rgbMode", next.getOrDefault("rgbMode", "cyber_blue")));
                next.put("power", powerOn);
                next.put("monitorPower", monitorPower);
                next.put("rgbMode", rgbMode);
                watts = (powerOn ? 340.0 : 2.0) + (monitorPower ? 75.0 : 0.5);
            }
            case "SWITCH", "PLUG" -> {
                double load = readDouble(cmd.getOrDefault("loadWatts", next.getOrDefault("loadWatts", 85.0)), 85.0);
                next.put("loadWatts", load);
                watts = powerOn ? load : 0.3;
            }
            case "CAMERA" -> {
                boolean privacy = readBoolean(cmd.getOrDefault("privacyEnabled", next.getOrDefault("privacyEnabled", false)), false);
                next.put("privacyEnabled", privacy);
                next.put("streamStatus", privacy ? "PRIVACY_MASKED" : "PREVIEW_RESERVED");
                watts = privacy ? 2.5 : 5.8;
            }
            case "DOOR_LOCK" -> {
                boolean locked = readBoolean(cmd.getOrDefault("locked", next.getOrDefault("locked", true)), true);
                if (cmd.containsKey("action")) {
                    String act = String.valueOf(cmd.get("action")).toLowerCase(Locale.ROOT);
                    if ("unlock".equals(act)) locked = false;
                    else if ("lock".equals(act)) locked = true;
                }
                next.put("locked", locked);
                next.put("lastEvent", locked ? "已反锁" : "门锁已开启");
                watts = 0.2;
            }
            case "POWER_METER" -> {
                boolean breakerClosed = readBoolean(cmd.getOrDefault("breakerClosed", next.getOrDefault("breakerClosed", true)), true);
                if (cmd.containsKey("power")) {
                    breakerClosed = readBoolean(cmd.get("power"), breakerClosed);
                }
                next.put("breakerClosed", breakerClosed);
                next.put("voltage", 220.4);
                watts = breakerClosed ? Math.max(0.0, readDouble(next.get("totalWatts"), device.getPowerWatts())) : 0.0;
            }
            case "SENSOR" -> {
                if (cmd.containsKey("temperature")) next.put("temperature", readDouble(cmd.get("temperature"), 24.0));
                if (cmd.containsKey("humidity")) next.put("humidity", readDouble(cmd.get("humidity"), 48.0));
                if (cmd.containsKey("motion")) next.put("motion", readBoolean(cmd.get("motion"), false));
                watts = 0.2;
            }
            default -> {
                next.putAll(cmd);
                watts = powerOn ? 25.0 : 0.5;
            }
        }

        return new AdapterControlOutcome(next, round1(watts), true, "虚拟设备控制完成");
    }

    private static boolean readBoolean(Object val, boolean fallback) {
        Boolean parsed = readBooleanObj(val);
        return parsed != null ? parsed : fallback;
    }

    private static Boolean readBooleanObj(Object val) {
        if (val instanceof Boolean b) return b;
        if (val instanceof Number n) return n.intValue() != 0;
        if (val != null) {
            String s = String.valueOf(val).trim().toLowerCase(Locale.ROOT);
            if ("true".equals(s) || "on".equals(s) || "1".equals(s) || "yes".equals(s)) return true;
            if ("false".equals(s) || "off".equals(s) || "0".equals(s) || "no".equals(s)) return false;
        }
        return null;
    }

    private static int clampInt(Object val, int min, int max) {
        int parsed = min;
        if (val instanceof Number n) {
            parsed = n.intValue();
        } else if (val != null) {
            try {
                parsed = (int) Math.round(Double.parseDouble(String.valueOf(val).trim()));
            } catch (NumberFormatException ignored) {
                parsed = min;
            }
        }
        return Math.max(min, Math.min(max, parsed));
    }

    private static double readDouble(Object val, double fallback) {
        if (val instanceof Number n) return n.doubleValue();
        if (val != null) {
            try {
                return Double.parseDouble(String.valueOf(val).trim());
            } catch (NumberFormatException ignored) {
                return fallback;
            }
        }
        return fallback;
    }

    private static double round1(double v) {
        return Math.round(v * 10.0) / 10.0;
    }
}
