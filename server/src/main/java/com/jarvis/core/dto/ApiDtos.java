package com.jarvis.core.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

import java.util.List;
import java.util.Map;

public final class ApiDtos {

    private ApiDtos() {}

    public record RegisterRequest(
            @NotBlank(message = "用户名不能为空")
            @Size(min = 2, max = 32, message = "用户名长度需在 2 到 32 个字符之间")
            String username,
            @NotBlank(message = "密码不能为空")
            @Size(min = 6, max = 64, message = "密码长度需在 6 到 64 个字符之间")
            String password,
            @Size(max = 64, message = "昵称长度不能超过 64 个字符")
            String displayName
    ) {}

    public record LoginRequest(
            @NotBlank(message = "用户名不能为空") String username,
            @NotBlank(message = "密码不能为空") String password
    ) {}

    public record UserInfo(Long id, String username, String displayName, String role) {}

    public record AuthResponse(String token, UserInfo user) {}

    public record ChatSendRequest(
            Long conversationId,
            @NotBlank(message = "消息内容不能为空") String message,
            String provider,
            String model
    ) {}

    public record TodoCreateRequest(
            @NotBlank(message = "待办标题不能为空")
            @Size(max = 255, message = "待办标题长度不能超过 255 个字符")
            String title,
            String priority
    ) {}

    public record MemoryCreateRequest(
            @NotBlank(message = "记忆内容不能为空")
            @Size(max = 1000, message = "记忆内容长度不能超过 1000 个字符")
            String content,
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

    public record WsTicketResponse(String ticket, long expiresInSeconds) {}
}
