package com.jarvis.core.controller;

import com.jarvis.core.service.AiClientService;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

@RestController
@RequestMapping("/api/voice")
public class VoiceController {

    private final AiClientService aiClientService;

    public VoiceController(AiClientService aiClientService) {
        this.aiClientService = aiClientService;
    }

    @GetMapping("/status")
    public Map<String, Object> status() {
        return aiClientService.voiceStatus();
    }
}
