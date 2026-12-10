package com.jarvis.core.controller;

import com.jarvis.core.dto.ApiDtos.AgentToolConfigView;
import com.jarvis.core.dto.ApiDtos.AgentToolUpdateRequest;
import com.jarvis.core.security.UserPrincipal;
import com.jarvis.core.service.ToolConfigService;
import jakarta.validation.Valid;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/tools")
public class ToolConfigController {

    private final ToolConfigService toolConfigService;

    public ToolConfigController(ToolConfigService toolConfigService) {
        this.toolConfigService = toolConfigService;
    }

    @GetMapping
    public List<AgentToolConfigView> listTools() {
        return toolConfigService.listTools();
    }

    @PutMapping("/{toolName}")
    public AgentToolConfigView updateTool(
            @AuthenticationPrincipal UserPrincipal user,
            @PathVariable String toolName,
            @Valid @RequestBody AgentToolUpdateRequest req
    ) {
        return toolConfigService.updateTool(user, toolName, req);
    }

    @PatchMapping("/{toolName}/toggle")
    public AgentToolConfigView toggleTool(
            @AuthenticationPrincipal UserPrincipal user,
            @PathVariable String toolName
    ) {
        return toolConfigService.toggleTool(user, toolName);
    }
}
