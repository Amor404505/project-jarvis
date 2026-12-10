package com.jarvis.core.websocket;

import com.jarvis.core.security.UserPrincipal;
import com.jarvis.core.service.VoiceTicketService;
import org.springframework.http.HttpStatus;
import org.springframework.http.server.ServerHttpRequest;
import org.springframework.http.server.ServerHttpResponse;
import org.springframework.stereotype.Component;
import org.springframework.web.socket.WebSocketHandler;
import org.springframework.web.socket.server.HandshakeInterceptor;

import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.util.Map;
import java.util.Optional;

/**
 * 语音 WebSocket 握手拦截器：强制核验内部令牌配置及一次性短效 Ticket。
 */
@Component
public class VoiceHandshakeInterceptor implements HandshakeInterceptor {

    public static final String WS_USER_ATTR = "JARVIS_WS_USER";

    private final VoiceTicketService voiceTicketService;

    public VoiceHandshakeInterceptor(VoiceTicketService voiceTicketService) {
        this.voiceTicketService = voiceTicketService;
    }

    @Override
    public boolean beforeHandshake(
            ServerHttpRequest request,
            ServerHttpResponse response,
            WebSocketHandler wsHandler,
            Map<String, Object> attributes
    ) {
        if (!voiceTicketService.validateInternalTokenConfigured()) {
            response.setStatusCode(HttpStatus.UNAUTHORIZED);
            return false;
        }

        String ticket = extractTicket(request.getURI().getRawQuery());
        Optional<UserPrincipal> principalOpt = voiceTicketService.consumeTicket(ticket);
        if (principalOpt.isEmpty()) {
            response.setStatusCode(HttpStatus.UNAUTHORIZED);
            return false;
        }

        attributes.put(WS_USER_ATTR, principalOpt.get());
        return true;
    }

    @Override
    public void afterHandshake(
            ServerHttpRequest request,
            ServerHttpResponse response,
            WebSocketHandler wsHandler,
            Exception exception
    ) {
        // No-op
    }

    private static String extractTicket(String rawQuery) {
        if (rawQuery == null || rawQuery.isBlank()) {
            return null;
        }
        String[] pairs = rawQuery.split("&");
        for (String pair : pairs) {
            if (pair.isEmpty()) {
                continue;
            }
            int eqIndex = pair.indexOf('=');
            String rawKey = eqIndex >= 0 ? pair.substring(0, eqIndex) : pair;
            String rawValue = eqIndex >= 0 ? pair.substring(eqIndex + 1) : "";
            try {
                String decodedKey = URLDecoder.decode(rawKey, StandardCharsets.UTF_8);
                if ("ticket".equals(decodedKey)) {
                    return URLDecoder.decode(rawValue, StandardCharsets.UTF_8);
                }
            } catch (IllegalArgumentException ignored) {
                return null;
            }
        }
        return null;
    }
}
