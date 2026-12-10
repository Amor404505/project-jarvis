package com.jarvis.core.controller;

import com.jarvis.core.dto.ApiDtos.LayeredMemoryUpsertRequest;
import com.jarvis.core.dto.ApiDtos.LayeredMemoryView;
import com.jarvis.core.security.UserPrincipal;
import com.jarvis.core.service.LayeredMemoryService;
import jakarta.validation.Valid;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/memories/layered")
public class LayeredMemoryController {

    private final LayeredMemoryService layeredMemoryService;

    public LayeredMemoryController(LayeredMemoryService layeredMemoryService) {
        this.layeredMemoryService = layeredMemoryService;
    }

    @GetMapping
    public List<LayeredMemoryView> listMemories(
            @AuthenticationPrincipal UserPrincipal user,
            @RequestParam(required = false) String layer,
            @RequestParam(required = false) String scopeRef
    ) {
        return layeredMemoryService.listMemories(user, layer, scopeRef);
    }

    @PostMapping
    public LayeredMemoryView upsertMemory(
            @AuthenticationPrincipal UserPrincipal user,
            @Valid @RequestBody LayeredMemoryUpsertRequest req
    ) {
        return layeredMemoryService.upsertMemory(user, req);
    }

    @DeleteMapping("/{id}")
    public Map<String, String> deleteMemory(
            @AuthenticationPrincipal UserPrincipal user,
            @PathVariable Long id
    ) {
        layeredMemoryService.deleteMemory(user, id);
        return Map.of("status", "deleted");
    }
}
