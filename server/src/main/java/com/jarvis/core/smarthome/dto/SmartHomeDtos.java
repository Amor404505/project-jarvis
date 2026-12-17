package com.jarvis.core.smarthome.dto;

import java.time.Instant;
import java.util.List;
import java.util.Map;

public final class SmartHomeDtos {

    private SmartHomeDtos() {}

    public record SmartHomeRoomView(
            Long id,
            String code,
            String name,
            String roomType,
            int floorLevel,
            double areaSqm,
            int sortOrder,
            Map<String, Object> layout
    ) {}

    public record SmartHomeDeviceView(
            Long id,
            String deviceKey,
            String name,
            String deviceType,
            String roomCode,
            String adapterType,
            boolean isVirtual,
            String haEntityId,
            boolean online,
            double powerWatts,
            boolean sensitiveControl,
            boolean enabled,
            Map<String, Object> state,
            Map<String, Object> capabilities,
            Map<String, Object> position3d,
            Instant updatedAt
    ) {}

    public record DeviceCreateRequest(
            String deviceKey,
            String name,
            String deviceType,
            String roomCode,
            String adapterType,
            String haEntityId,
            Boolean sensitiveControl,
            Map<String, Object> state,
            Map<String, Object> capabilities,
            Map<String, Object> position3d
    ) {}

    public record DeviceUpdateRequest(
            String name,
            String roomCode,
            String adapterType,
            String haEntityId,
            Boolean online,
            Boolean sensitiveControl,
            Boolean enabled,
            Map<String, Object> position3d
    ) {}

    public record DeviceControlRequest(
            Map<String, Object> command,
            String source
    ) {}

    public record DeviceControlResult(
            boolean executed,
            boolean requiresApproval,
            Long pendingActionId,
            String message,
            SmartHomeDeviceView device
    ) {}

    public record SceneActionSpec(
            String deviceKey,
            Map<String, Object> command
    ) {}

    public record SmartHomeSceneView(
            Long id,
            String sceneKey,
            String name,
            String description,
            String icon,
            List<SceneActionSpec> actions,
            boolean enabled,
            boolean systemPreset,
            Instant updatedAt
    ) {}

    public record SceneUpsertRequest(
            String sceneKey,
            String name,
            String description,
            String icon,
            List<SceneActionSpec> actions,
            Boolean enabled
    ) {}

    public record SceneActivationResult(
            String sceneKey,
            String sceneName,
            int totalActions,
            int executedCount,
            int pendingApprovalCount,
            List<String> notices,
            List<SmartHomeDeviceView> updatedDevices
    ) {}

    public record RoomEnergyBreakdown(
            String roomCode,
            String roomName,
            double powerWatts,
            int activeDevices
    ) {}

    public record DeviceEnergyBreakdown(
            String deviceKey,
            String name,
            String roomCode,
            String deviceType,
            double powerWatts,
            boolean isVirtual
    ) {}

    public record EnergyAnomalyAlert(
            String deviceKey,
            String deviceName,
            double powerWatts,
            String level,
            String reason
    ) {}

    public record SmartHomeStateLogView(
            Long id,
            String deviceKey,
            String username,
            String source,
            String command,
            double powerWatts,
            Instant createdAt
    ) {}

    public record EnergyOverviewView(
            double totalPowerWatts,
            double estimatedDailyKwh,
            double estimatedMonthlyCostRmb,
            int onlineDeviceCount,
            int virtualDeviceCount,
            int haDeviceCount,
            List<RoomEnergyBreakdown> byRoom,
            List<DeviceEnergyBreakdown> topDevices,
            List<EnergyAnomalyAlert> anomalies,
            List<SmartHomeStateLogView> recentLogs
    ) {}

    public record CameraDeviceView(
            String deviceKey,
            String name,
            String roomCode,
            boolean online,
            boolean isVirtual,
            String streamStatus,
            boolean privacyEnabled,
            String integrationHint,
            String rtspNote
    ) {}

    public record HaConfigView(
            String baseUrl,
            boolean hasToken,
            String tokenMask,
            boolean enabled,
            boolean verifySsl,
            int syncIntervalSec,
            String lastSyncStatus,
            String lastSyncMessage,
            Instant lastSyncedAt,
            Instant updatedAt
    ) {}

    public record HaConfigUpdateRequest(
            String baseUrl,
            String accessToken,
            Boolean clearToken,
            Boolean enabled,
            Boolean verifySsl,
            Integer syncIntervalSec
    ) {}

    public record HaProbeResult(
            boolean ok,
            String status,
            String message,
            int syncedCount
    ) {}

    public record HomeFloorPlanView(
            Long id,
            String planKey,
            String name,
            String description,
            String sourceType,
            String imageRef,
            boolean isSample,
            boolean isActive,
            int versionNo,
            double widthMeters,
            double depthMeters,
            String stylePreset,
            Map<String, Object> layout,
            Instant createdAt,
            Instant updatedAt
    ) {}

    public record FloorPlanSaveRequest(
            String planKey,
            String name,
            String description,
            String sourceType,
            String imageRef,
            Boolean isSample,
            Boolean activate,
            Double widthMeters,
            Double depthMeters,
            String stylePreset,
            Map<String, Object> layout
    ) {}

    public record FloorPlanUploadResult(
            String filename,
            String imageUrl,
            long sizeBytes,
            String note
    ) {}

    public record SmartHomeOverviewView(
            List<SmartHomeRoomView> rooms,
            List<SmartHomeDeviceView> devices,
            List<SmartHomeSceneView> scenes,
            EnergyOverviewView energy,
            HomeFloorPlanView activeFloorPlan,
            HaConfigView haConfig
    ) {}
}
