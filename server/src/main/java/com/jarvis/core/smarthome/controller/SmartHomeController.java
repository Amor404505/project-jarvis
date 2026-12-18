package com.jarvis.core.smarthome.controller;

import com.jarvis.core.security.UserPrincipal;
import com.jarvis.core.smarthome.dto.SmartHomeDtos.*;
import com.jarvis.core.smarthome.service.SmartHomeEventBroker;
import com.jarvis.core.smarthome.service.SmartHomeScheduleService;
import com.jarvis.core.smarthome.service.SmartHomeService;
import org.springframework.core.io.FileSystemResource;
import org.springframework.core.io.Resource;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/smart-home")
public class SmartHomeController {

    private final SmartHomeService smartHomeService;
    private final SmartHomeEventBroker eventBroker;
    private final SmartHomeScheduleService scheduleService;

    public SmartHomeController(
            SmartHomeService smartHomeService,
            SmartHomeEventBroker eventBroker,
            SmartHomeScheduleService scheduleService
    ) {
        this.smartHomeService = smartHomeService;
        this.eventBroker = eventBroker;
        this.scheduleService = scheduleService;
    }

    private static void forbidChild(UserPrincipal user) {
        if (user != null && "CHILD".equalsIgnoreCase(user.role())) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "儿童受限账号无权操控家庭智能设备或修改配置");
        }
    }

    @GetMapping("/overview")
    public SmartHomeOverviewView overview(@AuthenticationPrincipal UserPrincipal user) {
        return smartHomeService.getOverview(user);
    }

    @GetMapping("/rooms")
    public List<SmartHomeRoomView> rooms() {
        return smartHomeService.listRooms();
    }

    @GetMapping("/devices")
    public List<SmartHomeDeviceView> devices(@RequestParam(value = "roomCode", required = false) String roomCode) {
        return smartHomeService.listDevices(roomCode);
    }

    @PostMapping("/devices")
    public SmartHomeDeviceView createDevice(
            @AuthenticationPrincipal UserPrincipal user,
            @RequestBody DeviceCreateRequest req
    ) {
        return smartHomeService.createDevice(user, req);
    }

    @PutMapping("/devices/{deviceKey}")
    public SmartHomeDeviceView updateDevice(
            @AuthenticationPrincipal UserPrincipal user,
            @PathVariable("deviceKey") String deviceKey,
            @RequestBody DeviceUpdateRequest req
    ) {
        return smartHomeService.updateDevice(user, deviceKey, req);
    }

    @DeleteMapping("/devices/{deviceKey}")
    public Map<String, String> deleteDevice(
            @AuthenticationPrincipal UserPrincipal user,
            @PathVariable("deviceKey") String deviceKey
    ) {
        smartHomeService.deleteDevice(user, deviceKey);
        return Map.of("status", "deleted");
    }

    @PostMapping("/devices/{deviceKey}/control")
    public DeviceControlResult controlDevice(
            @AuthenticationPrincipal UserPrincipal user,
            @PathVariable("deviceKey") String deviceKey,
            @RequestBody(required = false) DeviceControlRequest req
    ) {
        forbidChild(user);
        Map<String, Object> cmd = req != null && req.command() != null ? req.command() : Map.of();
        String source = req != null ? req.source() : "WEB_UI";
        return smartHomeService.controlDevice(user, deviceKey, cmd, source, null);
    }

    @GetMapping("/scenes")
    public List<SmartHomeSceneView> scenes() {
        return smartHomeService.listScenes();
    }

    @PostMapping("/scenes")
    public SmartHomeSceneView saveScene(
            @AuthenticationPrincipal UserPrincipal user,
            @RequestBody SceneUpsertRequest req
    ) {
        return smartHomeService.upsertScene(user, req);
    }

    @PutMapping("/scenes/{sceneKey}")
    public SmartHomeSceneView updateScene(
            @AuthenticationPrincipal UserPrincipal user,
            @PathVariable("sceneKey") String sceneKey,
            @RequestBody SceneUpsertRequest req
    ) {
        SceneUpsertRequest merged = new SceneUpsertRequest(
                sceneKey, req.name(), req.description(), req.icon(), req.actions(), req.enabled()
        );
        return smartHomeService.upsertScene(user, merged);
    }

    @DeleteMapping("/scenes/{sceneKey}")
    public Map<String, String> deleteScene(
            @AuthenticationPrincipal UserPrincipal user,
            @PathVariable("sceneKey") String sceneKey
    ) {
        smartHomeService.deleteScene(user, sceneKey);
        return Map.of("status", "deleted");
    }

    @PostMapping("/scenes/{sceneKey}/reset")
    public SmartHomeSceneView resetPresetScene(
            @AuthenticationPrincipal UserPrincipal user,
            @PathVariable("sceneKey") String sceneKey
    ) {
        return smartHomeService.resetPresetScene(user, sceneKey);
    }

    @GetMapping("/schedules")
    public List<ScheduledActionView> listSchedules(
            @AuthenticationPrincipal UserPrincipal user,
            @RequestParam(value = "status", required = false) String status
    ) {
        return scheduleService.listSchedules(user, status);
    }

    @PostMapping("/schedules")
    public ScheduledActionView createSchedule(
            @AuthenticationPrincipal UserPrincipal user,
            @RequestBody ScheduledActionCreateRequest req
    ) {
        forbidChild(user);
        return scheduleService.scheduleAction(user, req);
    }

    @DeleteMapping("/schedules/{id}")
    public ScheduledActionView cancelSchedule(
            @AuthenticationPrincipal UserPrincipal user,
            @PathVariable("id") Long id
    ) {
        forbidChild(user);
        return scheduleService.cancelSchedule(user, id);
    }

    @PostMapping("/scenes/{sceneKey}/activate")
    public SceneActivationResult activateScene(
            @AuthenticationPrincipal UserPrincipal user,
            @PathVariable("sceneKey") String sceneKey,
            @RequestParam(value = "source", required = false) String source
    ) {
        forbidChild(user);
        return smartHomeService.activateScene(user, sceneKey, source);
    }

    @GetMapping("/energy")
    public EnergyOverviewView energy() {
        return smartHomeService.getEnergyOverview();
    }

    @GetMapping("/energy/history")
    public Map<String, Object> energyHistory(@AuthenticationPrincipal UserPrincipal user) {
        return smartHomeService.getEnergyHistory(user);
    }

    @GetMapping("/cameras")
    public List<CameraDeviceView> cameras() {
        return smartHomeService.listCameras();
    }

    @GetMapping("/ha-config")
    public HaConfigView haConfig(@AuthenticationPrincipal UserPrincipal user) {
        return smartHomeService.getHaConfig(user);
    }

    @PutMapping("/ha-config")
    public HaConfigView updateHaConfig(
            @AuthenticationPrincipal UserPrincipal user,
            @RequestBody HaConfigUpdateRequest req
    ) {
        return smartHomeService.updateHaConfig(user, req);
    }

    @PostMapping("/ha-config/test")
    public HaProbeResult testHa(@AuthenticationPrincipal UserPrincipal user) {
        return smartHomeService.testHaConnection(user);
    }

    @PostMapping("/ha-config/sync")
    public HaProbeResult syncHa(@AuthenticationPrincipal UserPrincipal user) {
        return smartHomeService.syncFromHa(user);
    }

    @GetMapping("/ha-config/entities")
    public List<HaDiscoveredEntityView> discoverHaEntities(@AuthenticationPrincipal UserPrincipal user) {
        return smartHomeService.listHaDiscoveredEntities(user);
    }

    @GetMapping("/floor-plans")
    public List<HomeFloorPlanView> floorPlans() {
        return smartHomeService.listFloorPlans();
    }

    @PostMapping("/floor-plans")
    public HomeFloorPlanView saveFloorPlan(
            @AuthenticationPrincipal UserPrincipal user,
            @RequestBody FloorPlanSaveRequest req
    ) {
        return smartHomeService.saveFloorPlan(user, req);
    }

    @PostMapping("/floor-plans/{id}/activate")
    public HomeFloorPlanView activateFloorPlan(
            @AuthenticationPrincipal UserPrincipal user,
            @PathVariable("id") Long id
    ) {
        return smartHomeService.activateFloorPlan(user, id);
    }

    @GetMapping("/floor-plans/{id}/versions")
    public List<HomeFloorPlanVersionSummaryView> listFloorPlanVersions(@PathVariable("id") Long id) {
        return smartHomeService.listFloorPlanVersions(id);
    }

    @GetMapping("/floor-plans/{id}/versions/{versionNo}")
    public HomeFloorPlanVersionDetailView getFloorPlanVersion(
            @PathVariable("id") Long id,
            @PathVariable("versionNo") int versionNo
    ) {
        return smartHomeService.getFloorPlanVersion(id, versionNo);
    }

    @PostMapping("/floor-plans/{id}/versions/{versionNo}/restore")
    public HomeFloorPlanView restoreFloorPlanVersion(
            @AuthenticationPrincipal UserPrincipal user,
            @PathVariable("id") Long id,
            @PathVariable("versionNo") int versionNo
    ) {
        return smartHomeService.restoreFloorPlanVersion(user, id, versionNo);
    }

    @PutMapping("/floor-plans/{id}/device-bindings")
    public List<SmartHomeDeviceView> updateFloorPlanDeviceBindings(
            @AuthenticationPrincipal UserPrincipal user,
            @PathVariable("id") Long id,
            @RequestBody FloorPlanDeviceBindingUpdateRequest req
    ) {
        return smartHomeService.updateFloorPlanDeviceBindings(user, id, req);
    }

    @PostMapping("/floor-plans/upload-image")
    public FloorPlanUploadResult uploadFloorPlanImage(
            @AuthenticationPrincipal UserPrincipal user,
            @RequestParam("file") MultipartFile file
    ) {
        return smartHomeService.uploadFloorPlanImage(user, file);
    }

    @GetMapping("/floor-plans/files/{filename}")
    public ResponseEntity<Resource> serveFloorPlanFile(@PathVariable("filename") String filename) throws Exception {
        Path path = smartHomeService.resolveUploadedFloorPlanFile(filename);
        String probe = Files.probeContentType(path);
        MediaType mediaType = probe != null ? MediaType.parseMediaType(probe) : MediaType.APPLICATION_OCTET_STREAM;
        return ResponseEntity.ok()
                .contentType(mediaType)
                .body(new FileSystemResource(path));
    }

    @GetMapping(value = "/events", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
    public SseEmitter events() {
        return eventBroker.subscribe();
    }
}
