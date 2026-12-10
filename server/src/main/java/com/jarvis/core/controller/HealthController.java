package com.jarvis.core.controller;

import com.jarvis.core.service.AiClientService;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

@RestController
@RequestMapping("/api")
public class HealthController {

    private final AiClientService aiClientService;

    public HealthController(AiClientService aiClientService) {
        this.aiClientService = aiClientService;
    }

    @GetMapping("/health")
    public Map<String, Object> health() {
        return Map.of(
                "status", "ok",
                "service", "jarvis-server",
                "aiService", aiClientService.health()
        );
    }
}
