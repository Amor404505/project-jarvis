package com.jarvis.core.smarthome.adapter;

import com.jarvis.core.smarthome.entity.SmartHomeDeviceEntity;
import com.jarvis.core.smarthome.entity.SmartHomeHaConfigEntity;
import org.springframework.stereotype.Component;

import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;

/**
 * 红外遥控设备统一适配器（空调/电视/风扇/窗帘等 IR 网关模拟与协议抽象）。
 */
@Component
public class InfraredDeviceAdapter implements SmartHomeAdapter {

    @Override
    public boolean supports(String adapterType) {
        return "INFRARED".equalsIgnoreCase(adapterType != null ? adapterType.trim() : "")
                || "IR".equalsIgnoreCase(adapterType != null ? adapterType.trim() : "");
    }

    @Override
    public AdapterControlOutcome applyControl(
            SmartHomeDeviceEntity device,
            Map<String, Object> currentState,
            Map<String, Object> command,
            SmartHomeHaConfigEntity haConfig
    ) {
        Map<String, Object> next = new LinkedHashMap<>(currentState != null ? currentState : Map.of());
        Map<String, Object> cmd = command != null ? command : Map.of();
        next.putAll(cmd);
        next.put("irSignalSent", true);
        next.put("irProtocol", String.valueOf(next.getOrDefault("irProtocol", "NEC_38KHZ")));
        boolean powerOn = Boolean.TRUE.equals(next.get("power"))
                || "true".equalsIgnoreCase(String.valueOf(next.get("power")));
        String type = device.getDeviceType() != null ? device.getDeviceType().toUpperCase(Locale.ROOT) : "IR";
        double watts = powerOn ? ("AC".equals(type) ? 720.0 : 55.0) : 0.8;
        return new AdapterControlOutcome(next, watts, device.isOnline(), "红外控制码已下发（模拟/IR网关）");
    }
}
