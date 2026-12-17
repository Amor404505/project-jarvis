package com.jarvis.core.controller;

import com.jarvis.core.security.UserPrincipal;
import com.jarvis.core.service.PluginRegistryService;
import com.jarvis.core.service.PluginRegistryService.PluginView;
import com.jarvis.core.service.PluginRegistryService.RegisterPluginRequest;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/plugins")
public class PluginRegistryController {

    private final PluginRegistryService pluginService;

    public PluginRegistryController(PluginRegistryService pluginService) {
        this.pluginService = pluginService;
    }

    public record TogglePluginRequest(boolean enabled) {}
    public record UpdatePluginConfigRequest(Map<String, Object> config) {}

    @GetMapping
    public List<PluginView> list(@AuthenticationPrincipal UserPrincipal user) {
        return pluginService.listPlugins(user);
    }

    @PostMapping("/register")
    public PluginView register(
            @AuthenticationPrincipal UserPrincipal user,
            @RequestBody RegisterPluginRequest req
    ) {
        return pluginService.registerPlugin(user, req);
    }

    @PatchMapping("/{pluginKey}/toggle")
    public PluginView toggle(
            @AuthenticationPrincipal UserPrincipal user,
            @PathVariable String pluginKey,
            @RequestBody TogglePluginRequest req
    ) {
        return pluginService.togglePlugin(user, pluginKey, req.enabled());
    }

    @PatchMapping("/{pluginKey}/config")
    public PluginView config(
            @AuthenticationPrincipal UserPrincipal user,
            @PathVariable String pluginKey,
            @RequestBody UpdatePluginConfigRequest req
    ) {
        return pluginService.updateConfig(user, pluginKey, req.config());
    }

    @DeleteMapping("/{pluginKey}")
    public Map<String, String> uninstall(
            @AuthenticationPrincipal UserPrincipal user,
            @PathVariable String pluginKey
    ) {
        pluginService.uninstallPlugin(user, pluginKey);
        return Map.of("status", "uninstalled", "pluginKey", pluginKey);
    }
}
