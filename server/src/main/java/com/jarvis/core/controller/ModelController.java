package com.jarvis.core.controller;

import com.jarvis.core.dto.ApiDtos.ModelProviderCreateRequest;
import com.jarvis.core.dto.ApiDtos.ModelProviderUpdateRequest;
import com.jarvis.core.dto.ApiDtos.ModelProviderView;
import com.jarvis.core.dto.ApiDtos.ModelRoutingOverview;
import com.jarvis.core.dto.ApiDtos.ModelRoutingPolicyUpdateRequest;
import com.jarvis.core.dto.ApiDtos.ModelRoutingPolicyView;
import com.jarvis.core.dto.ApiDtos.ModelTestResultView;
import com.jarvis.core.dto.ApiDtos.ModelUsageOverview;
import com.jarvis.core.security.UserPrincipal;
import com.jarvis.core.service.ModelManagementService;
import com.jarvis.core.service.ModelRoutingService;
import jakarta.validation.Valid;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.Map;

@RestController
@RequestMapping("/api/models")
public class ModelController {

    private final ModelManagementService modelManagementService;
    private final ModelRoutingService modelRoutingService;

    public ModelController(
            ModelManagementService modelManagementService,
            ModelRoutingService modelRoutingService
    ) {
        this.modelManagementService = modelManagementService;
        this.modelRoutingService = modelRoutingService;
    }

    @GetMapping("/providers")
    public Map<String, Object> listProviders(@AuthenticationPrincipal UserPrincipal user) {
        return modelManagementService.listProviders(user);
    }

    @PostMapping("/providers")
    public ModelProviderView createProvider(
            @AuthenticationPrincipal UserPrincipal user,
            @Valid @RequestBody ModelProviderCreateRequest req
    ) {
        return modelManagementService.createProvider(user, req);
    }

    @PutMapping("/providers/{id}")
    public ModelProviderView updateProvider(
            @AuthenticationPrincipal UserPrincipal user,
            @PathVariable Long id,
            @Valid @RequestBody ModelProviderUpdateRequest req
    ) {
        return modelManagementService.updateProvider(user, id, req);
    }

    @PatchMapping("/providers/{id}/toggle")
    public ModelProviderView toggleProvider(
            @AuthenticationPrincipal UserPrincipal user,
            @PathVariable Long id
    ) {
        return modelManagementService.toggleProvider(user, id);
    }

    @PostMapping("/providers/{id}/default")
    public ModelProviderView setDefaultProvider(
            @AuthenticationPrincipal UserPrincipal user,
            @PathVariable Long id
    ) {
        return modelManagementService.setDefaultProvider(user, id);
    }

    @DeleteMapping("/providers/{id}")
    public Map<String, String> deleteProvider(
            @AuthenticationPrincipal UserPrincipal user,
            @PathVariable Long id
    ) {
        modelManagementService.deleteProvider(user, id);
        return Map.of("status", "deleted");
    }

    @PostMapping("/providers/{id}/test")
    public ModelTestResultView testProvider(
            @AuthenticationPrincipal UserPrincipal user,
            @PathVariable Long id
    ) {
        return modelManagementService.testProvider(user, id);
    }

    @GetMapping("/routing")
    public ModelRoutingOverview getRoutingOverview() {
        return modelRoutingService.getRoutingOverview();
    }

    @PutMapping("/routing/{sceneKey}")
    public ModelRoutingPolicyView updateRoutingPolicy(
            @AuthenticationPrincipal UserPrincipal user,
            @PathVariable String sceneKey,
            @Valid @RequestBody ModelRoutingPolicyUpdateRequest req
    ) {
        return modelRoutingService.updateRoutingPolicy(user, sceneKey, req);
    }

    @GetMapping("/usage")
    public ModelUsageOverview getUsageOverview(@AuthenticationPrincipal UserPrincipal user) {
        return modelRoutingService.getUserUsageOverview(user.userId());
    }
}
