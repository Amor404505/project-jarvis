package com.jarvis.core.controller;

import com.jarvis.core.dto.ApiDtos.ModelProviderCreateRequest;
import com.jarvis.core.dto.ApiDtos.ModelProviderUpdateRequest;
import com.jarvis.core.dto.ApiDtos.ModelProviderView;
import com.jarvis.core.dto.ApiDtos.ModelTestResultView;
import com.jarvis.core.security.UserPrincipal;
import com.jarvis.core.service.ModelManagementService;
import jakarta.validation.Valid;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.Map;

@RestController
@RequestMapping("/api/models/providers")
public class ModelController {

    private final ModelManagementService modelManagementService;

    public ModelController(ModelManagementService modelManagementService) {
        this.modelManagementService = modelManagementService;
    }

    @GetMapping
    public Map<String, Object> listProviders(@AuthenticationPrincipal UserPrincipal user) {
        return modelManagementService.listProviders(user);
    }

    @PostMapping
    public ModelProviderView createProvider(
            @AuthenticationPrincipal UserPrincipal user,
            @Valid @RequestBody ModelProviderCreateRequest req
    ) {
        return modelManagementService.createProvider(user, req);
    }

    @PutMapping("/{id}")
    public ModelProviderView updateProvider(
            @AuthenticationPrincipal UserPrincipal user,
            @PathVariable Long id,
            @Valid @RequestBody ModelProviderUpdateRequest req
    ) {
        return modelManagementService.updateProvider(user, id, req);
    }

    @PatchMapping("/{id}/toggle")
    public ModelProviderView toggleProvider(
            @AuthenticationPrincipal UserPrincipal user,
            @PathVariable Long id
    ) {
        return modelManagementService.toggleProvider(user, id);
    }

    @PostMapping("/{id}/default")
    public ModelProviderView setDefaultProvider(
            @AuthenticationPrincipal UserPrincipal user,
            @PathVariable Long id
    ) {
        return modelManagementService.setDefaultProvider(user, id);
    }

    @DeleteMapping("/{id}")
    public Map<String, String> deleteProvider(
            @AuthenticationPrincipal UserPrincipal user,
            @PathVariable Long id
    ) {
        modelManagementService.deleteProvider(user, id);
        return Map.of("status", "deleted");
    }

    @PostMapping("/{id}/test")
    public ModelTestResultView testProvider(
            @AuthenticationPrincipal UserPrincipal user,
            @PathVariable Long id
    ) {
        return modelManagementService.testProvider(user, id);
    }
}
