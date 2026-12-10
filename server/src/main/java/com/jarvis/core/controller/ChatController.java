package com.jarvis.core.controller;

import com.jarvis.core.dto.ApiDtos.ChatSendRequest;
import com.jarvis.core.dto.ApiDtos.ChatSendResponse;
import com.jarvis.core.entity.ChatMessage;
import com.jarvis.core.entity.Conversation;
import com.jarvis.core.security.UserPrincipal;
import com.jarvis.core.service.AiClientService;
import com.jarvis.core.service.ChatService;
import jakarta.validation.Valid;
import org.springframework.http.MediaType;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api")
public class ChatController {

    private final ChatService chatService;
    private final AiClientService aiClientService;

    public ChatController(ChatService chatService, AiClientService aiClientService) {
        this.chatService = chatService;
        this.aiClientService = aiClientService;
    }

    @GetMapping("/providers")
    public List<Map<String, Object>> providers() {
        return aiClientService.listProviders();
    }

    @GetMapping("/conversations")
    public List<Conversation> listConversations(@AuthenticationPrincipal UserPrincipal user) {
        return chatService.listConversations(user.userId());
    }

    @GetMapping("/conversations/{id}/messages")
    public List<ChatMessage> listMessages(
            @AuthenticationPrincipal UserPrincipal user,
            @PathVariable Long id
    ) {
        return chatService.listMessages(user.userId(), id);
    }

    @DeleteMapping("/conversations/{id}")
    public Map<String, String> deleteConversation(
            @AuthenticationPrincipal UserPrincipal user,
            @PathVariable Long id
    ) {
        chatService.deleteConversation(user.userId(), id);
        return Map.of("status", "deleted");
    }

    @PostMapping("/chat")
    public ChatSendResponse sendChat(
            @AuthenticationPrincipal UserPrincipal user,
            @Valid @RequestBody ChatSendRequest req
    ) throws Exception {
        return chatService.sendChat(user, req);
    }

    @PostMapping(value = "/chat/stream", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
    public SseEmitter streamChat(
            @AuthenticationPrincipal UserPrincipal user,
            @Valid @RequestBody ChatSendRequest req
    ) {
        return chatService.streamChat(user, req);
    }
}
