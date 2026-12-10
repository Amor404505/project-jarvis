package com.jarvis.core.controller;

import com.jarvis.core.dto.ApiDtos.ActionResolveRequest;
import com.jarvis.core.dto.ApiDtos.MemoryCreateRequest;
import com.jarvis.core.dto.ApiDtos.TodoCreateRequest;
import com.jarvis.core.entity.AuditLog;
import com.jarvis.core.entity.MemoryItem;
import com.jarvis.core.entity.PendingAction;
import com.jarvis.core.entity.TodoItem;
import com.jarvis.core.security.UserPrincipal;
import com.jarvis.core.service.WorkspaceService;
import jakarta.validation.Valid;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api")
public class WorkspaceController {

    private final WorkspaceService workspaceService;

    public WorkspaceController(WorkspaceService workspaceService) {
        this.workspaceService = workspaceService;
    }

    @GetMapping("/todos")
    public List<TodoItem> listTodos(@AuthenticationPrincipal UserPrincipal user) {
        return workspaceService.listTodos(user.userId());
    }

    @PostMapping("/todos")
    public TodoItem createTodo(
            @AuthenticationPrincipal UserPrincipal user,
            @Valid @RequestBody TodoCreateRequest req
    ) {
        return workspaceService.createTodo(user, req);
    }

    @PostMapping("/todos/{id}/toggle")
    public TodoItem toggleTodo(
            @AuthenticationPrincipal UserPrincipal user,
            @PathVariable Long id
    ) {
        return workspaceService.toggleTodo(user.userId(), id);
    }

    @DeleteMapping("/todos/{id}")
    public Map<String, String> deleteTodo(
            @AuthenticationPrincipal UserPrincipal user,
            @PathVariable Long id
    ) {
        workspaceService.deleteTodo(user.userId(), id);
        return Map.of("status", "deleted");
    }

    @GetMapping("/memories")
    public List<MemoryItem> listMemories(@AuthenticationPrincipal UserPrincipal user) {
        return workspaceService.listMemories(user.userId());
    }

    @PostMapping("/memories")
    public MemoryItem createMemory(
            @AuthenticationPrincipal UserPrincipal user,
            @Valid @RequestBody MemoryCreateRequest req
    ) {
        return workspaceService.createMemory(user, req);
    }

    @DeleteMapping("/memories/{id}")
    public Map<String, String> deleteMemory(
            @AuthenticationPrincipal UserPrincipal user,
            @PathVariable Long id
    ) {
        workspaceService.deleteMemory(user.userId(), id);
        return Map.of("status", "deleted");
    }

    @GetMapping({"/actions/pending", "/workspace/pending-actions"})
    public List<PendingAction> listPendingActions(@AuthenticationPrincipal UserPrincipal user) {
        return workspaceService.listPendingActions(user.userId());
    }

    @PostMapping({"/actions/{id}/resolve", "/workspace/pending-actions/{id}/resolve"})
    public PendingAction resolveAction(
            @AuthenticationPrincipal UserPrincipal user,
            @PathVariable Long id,
            @RequestBody ActionResolveRequest req
    ) {
        return workspaceService.resolveAction(user, id, req.approve());
    }

    @GetMapping("/audit-logs")
    public List<AuditLog> listAuditLogs(@AuthenticationPrincipal UserPrincipal user) {
        return workspaceService.listAuditLogs(user.userId());
    }
}
