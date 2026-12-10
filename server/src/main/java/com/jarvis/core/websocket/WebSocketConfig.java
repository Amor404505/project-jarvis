package com.jarvis.core.websocket;

import com.jarvis.core.config.JarvisProperties;
import com.jarvis.core.config.SecurityConfig;
import jakarta.servlet.ServletContext;
import jakarta.websocket.server.ServerContainer;
import org.springframework.beans.factory.SmartInitializingSingleton;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.socket.config.annotation.EnableWebSocket;
import org.springframework.web.socket.config.annotation.WebSocketConfigurer;
import org.springframework.web.socket.config.annotation.WebSocketHandlerRegistry;

/**
 * 语音 WebSocket 网关端点与同源白名单注册配置。
 */
@Configuration
@EnableWebSocket
public class WebSocketConfig implements WebSocketConfigurer {

    private static final int MAX_WS_MESSAGE_BUFFER_BYTES = 256 * 1024;

    private final VoiceWebSocketHandler voiceWebSocketHandler;
    private final VoiceHandshakeInterceptor voiceHandshakeInterceptor;
    private final JarvisProperties jarvisProperties;

    public WebSocketConfig(
            VoiceWebSocketHandler voiceWebSocketHandler,
            VoiceHandshakeInterceptor voiceHandshakeInterceptor,
            JarvisProperties jarvisProperties
    ) {
        this.voiceWebSocketHandler = voiceWebSocketHandler;
        this.voiceHandshakeInterceptor = voiceHandshakeInterceptor;
        this.jarvisProperties = jarvisProperties;
    }

    @Override
    public void registerWebSocketHandlers(WebSocketHandlerRegistry registry) {
        String[] allowedOrigins = SecurityConfig.resolveAllowedOrigins(jarvisProperties)
                .toArray(String[]::new);
        registry.addHandler(voiceWebSocketHandler, "/api/voice/ws")
                .addInterceptors(voiceHandshakeInterceptor)
                .setAllowedOrigins(allowedOrigins);
    }

    @Bean
    public SmartInitializingSingleton voiceWebSocketContainerCustomizer(ServletContext servletContext) {
        return () -> {
            Object attr = servletContext.getAttribute("jakarta.websocket.server.ServerContainer");
            if (attr instanceof ServerContainer container) {
                container.setDefaultMaxTextMessageBufferSize(MAX_WS_MESSAGE_BUFFER_BYTES);
                container.setDefaultMaxBinaryMessageBufferSize(MAX_WS_MESSAGE_BUFFER_BYTES);
            }
        };
    }
}
