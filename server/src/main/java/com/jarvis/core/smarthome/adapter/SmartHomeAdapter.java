package com.jarvis.core.smarthome.adapter;

import com.jarvis.core.smarthome.entity.SmartHomeDeviceEntity;
import com.jarvis.core.smarthome.entity.SmartHomeHaConfigEntity;

import java.util.Map;

public interface SmartHomeAdapter {

    boolean supports(String adapterType);

    AdapterControlOutcome applyControl(
            SmartHomeDeviceEntity device,
            Map<String, Object> currentState,
            Map<String, Object> command,
            SmartHomeHaConfigEntity haConfig
    );

    record AdapterControlOutcome(
            Map<String, Object> nextState,
            double powerWatts,
            boolean online,
            String summary
    ) {}
}
