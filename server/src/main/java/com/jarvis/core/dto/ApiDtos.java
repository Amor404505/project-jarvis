package com.jarvis.core.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

import java.util.List;
import java.util.Map;

public final class ApiDtos {

    private ApiDtos() {}

    public record RegisterRequest(
            @NotBlank @Size(min = 2, max = 32) String username,
            @NotBlank @Size(min = 6, max = 64) String password,
            @Size(max = 64) String displayName
    ) {}

    public record LoginRequest(
            @NotBlank String username,
            @NotBlank String password
    ) {}

    public record UserInfo(Long id, String username, String displayName, String role) {}

    public record AuthResponse(String token, UserInfo user) {}

    public record ChatSendRequest(
            Long conversationId,
            @NotBlank String message,
            String provider,
            String model
    ) {}

    public record TodoCreateRequest(
            @NotBlank @Size(max = 255) String title,
            String priority
    ) {}

    public record MemoryCreateRequest(
            @NotBlank @Size(max = 1000) String content,
            String category
    ) {}

    public record ActionResolveRequest(boolean approve) {}

    public record AiToolCall(
            String tool_name,
            String risk_level,
            Map<String, Object> arguments,
            String status,
            String result_summary
    ) {}

    public record AiSideEffect(
            String action_type,
            Map<String, Object> payload
    ) {}

    public record AiPendingConfirmation(
            String action_id,
            String action_type,
            String description,
            Map<String, Object> arguments
    ) {}

    public record AiChatResponse(
            String reply,
            String provider,
            String model,
            List<AiToolCall> tool_calls,
            List<AiSideEffect> side_effects,
            List<AiPendingConfirmation> pending_confirmations
    ) {}

    public record ChatSendResponse(
            Long conversationId,
            String conversationTitle,
            String reply,
            String provider,
            String model,
            List<AiToolCall> toolCalls,
            List<Map<String, Object>> pendingActions
    ) {}
}
