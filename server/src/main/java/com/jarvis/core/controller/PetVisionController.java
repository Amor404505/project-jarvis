package com.jarvis.core.controller;

import com.jarvis.core.entity.CameraVisionPolicyEntity;
import com.jarvis.core.repository.CameraVisionPolicyRepository;
import com.jarvis.core.security.UserPrincipal;
import com.jarvis.core.service.AiClientService;
import com.jarvis.core.service.AuditService;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

/**
 * 独立摄像头宠物视觉策略与授权接口（与桌面小狗伙伴完全独立）。
 */
@RestController
@RequestMapping("/api/vision/pet")
public class PetVisionController {

    private static final Set<String> ALLOWED_PROTOCOLS = Set.of("RTSP", "ONVIF", "NVR", "FRIGATE");

    private final CameraVisionPolicyRepository policyRepository;
    private final AiClientService aiClientService;
    private final AuditService auditService;

    public PetVisionController(
            CameraVisionPolicyRepository policyRepository,
            AiClientService aiClientService,
            AuditService auditService
    ) {
        this.policyRepository = policyRepository;
        this.aiClientService = aiClientService;
        this.auditService = auditService;
    }

    public record PolicyUpdateRequest(
            String protocol,
            String streamEndpoint,
            Boolean authorized,
            Boolean privacyMode,
            Integer retentionDays,
            Boolean enabled
    ) {}

    @GetMapping("/policies")
    public List<CameraVisionPolicyEntity> listPolicies(@AuthenticationPrincipal UserPrincipal user) {
        return policyRepository.findByFamilyIdOrderByDeviceKeyAsc(user.effectiveFamilyId());
    }

    @GetMapping("/policies/{deviceKey}")
    public CameraVisionPolicyEntity getPolicy(
            @AuthenticationPrincipal UserPrincipal user,
            @PathVariable String deviceKey
    ) {
        return policyRepository.findFirstByFamilyIdAndDeviceKey(user.effectiveFamilyId(), deviceKey)
                .orElseGet(() -> {
                    CameraVisionPolicyEntity p = new CameraVisionPolicyEntity();
                    p.setFamilyId(user.effectiveFamilyId());
                    p.setDeviceKey(deviceKey);
                    p.setAuthorized(false);
                    p.setPrivacyMode(true);
                    p.setEnabled(false);
                    return p;
                });
    }

    @PutMapping("/policies/{deviceKey}")
    public CameraVisionPolicyEntity updatePolicy(
            @AuthenticationPrincipal UserPrincipal user,
            @PathVariable String deviceKey,
            @RequestBody PolicyUpdateRequest req
    ) {
        if (!"ADMIN".equalsIgnoreCase(user.role())) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "仅家庭管理员可修改摄像头视觉授权与隐私策略");
        }
        CameraVisionPolicyEntity p = policyRepository
                .findFirstByFamilyIdAndDeviceKey(user.effectiveFamilyId(), deviceKey)
                .orElseGet(() -> {
                    CameraVisionPolicyEntity created = new CameraVisionPolicyEntity();
                    created.setFamilyId(user.effectiveFamilyId());
                    created.setDeviceKey(deviceKey);
                    return created;
                });
        if (req.protocol() != null && !req.protocol().isBlank()) {
            String proto = req.protocol().trim().toUpperCase(Locale.ROOT);
            if (!ALLOWED_PROTOCOLS.contains(proto)) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "仅支持 RTSP、ONVIF、NVR 或 FRIGATE 协议");
            }
            p.setProtocol(proto);
        }
        if (req.streamEndpoint() != null) {
            p.setStreamEndpoint(req.streamEndpoint().trim());
        }
        if (req.authorized() != null) p.setAuthorized(req.authorized());
        if (req.privacyMode() != null) p.setPrivacyMode(req.privacyMode());
        if (req.retentionDays() != null) p.setRetentionDays(Math.max(0, Math.min(90, req.retentionDays())));
        if (req.enabled() != null) p.setEnabled(req.enabled());
        p.setUpdatedByUserId(user.userId());
        p = policyRepository.save(p);
        auditService.record(user.userId(), user.username(), "PET_VISION_POLICY_UPDATE", "SENSITIVE",
                deviceKey + ", authorized=" + p.isAuthorized() + ", privacyMode=" + p.isPrivacyMode());
        return p;
    }

    @PostMapping("/analyze/{deviceKey}")
    public Map<String, Object> analyze(
            @AuthenticationPrincipal UserPrincipal user,
            @PathVariable String deviceKey,
            @RequestBody(required = false) Map<String, Object> body
    ) {
        CameraVisionPolicyEntity policy = getPolicy(user, deviceKey);
        if (!policy.isAuthorized() || !policy.isEnabled()) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "摄像头视觉识别未获授权或未启用，禁止开启摄像头分析");
        }
        if (policy.isPrivacyMode()) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "摄像头当前处于隐私遮蔽模式，已拦截视觉分析");
        }
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("device_key", deviceKey);
        payload.put("authorized", policy.isAuthorized());
        payload.put("privacy_mode", policy.isPrivacyMode());
        if (body != null && body.get("frame_hint") != null) {
            payload.put("frame_hint", String.valueOf(body.get("frame_hint")));
        }
        return aiClientService.analyzePetVision(payload);
    }
}
