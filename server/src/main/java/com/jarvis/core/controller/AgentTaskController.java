package com.jarvis.core.controller;

import com.jarvis.core.dto.ApiDtos.AgentTaskCreateRequest;
import com.jarvis.core.dto.ApiDtos.AgentTaskExecuteRequest;
import com.jarvis.core.dto.ApiDtos.AgentTaskView;
import com.jarvis.core.security.UserPrincipal;
import com.jarvis.core.service.AgentTaskService;
import jakarta.validation.Valid;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/agent/tasks")
public class AgentTaskController {

    private final AgentTaskService agentTaskService;

    public AgentTaskController(AgentTaskService agentTaskService) {
        this.agentTaskService = agentTaskService;
    }

    @PostMapping
    public AgentTaskView createTask(
            @AuthenticationPrincipal UserPrincipal user,
            @Valid @RequestBody AgentTaskCreateRequest req
    ) {
        return agentTaskService.createTask(user, req);
    }

    @GetMapping
    public List<AgentTaskView> listTasks(@AuthenticationPrincipal UserPrincipal user) {
        return agentTaskService.listTasks(user);
    }

    @GetMapping("/{id}")
    public AgentTaskView getTask(
            @AuthenticationPrincipal UserPrincipal user,
            @PathVariable Long id
    ) {
        return agentTaskService.getTask(user, id);
    }

    @PostMapping("/{id}/pause")
    public AgentTaskView pauseTask(
            @AuthenticationPrincipal UserPrincipal user,
            @PathVariable Long id
    ) {
        return agentTaskService.pauseTask(user, id);
    }

    @PostMapping("/{id}/resume")
    public AgentTaskView resumeTask(
            @AuthenticationPrincipal UserPrincipal user,
            @PathVariable Long id
    ) {
        return agentTaskService.resumeTask(user, id);
    }

    @PostMapping("/{id}/cancel")
    public AgentTaskView cancelTask(
            @AuthenticationPrincipal UserPrincipal user,
            @PathVariable Long id
    ) {
        return agentTaskService.cancelTask(user, id);
    }

    @PostMapping("/{id}/steps/{stepKey}/retry")
    public AgentTaskView retryStep(
            @AuthenticationPrincipal UserPrincipal user,
            @PathVariable Long id,
            @PathVariable String stepKey
    ) {
        return agentTaskService.retryStep(user, id, stepKey);
    }

    @PostMapping("/{id}/execute")
    public AgentTaskView executeTask(
            @AuthenticationPrincipal UserPrincipal user,
            @PathVariable Long id,
            @RequestBody(required = false) AgentTaskExecuteRequest req
    ) {
        List<Long> kbIds = req != null ? req.kbIds() : null;
        return agentTaskService.executeTask(user, id, kbIds);
    }
}
