package com.jarvis.core.smarthome.adapter;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.jarvis.core.service.ApiKeyCryptoService;
import com.jarvis.core.service.AuditService;
import com.jarvis.core.smarthome.entity.SmartHomeHaConfigEntity;
import com.jarvis.core.smarthome.repository.SmartHomeHaConfigRepository;
import com.jarvis.core.smarthome.service.SmartHomeService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;

import java.net.URI;
import java.net.http.WebSocket;
import java.nio.ByteBuffer;
import java.time.Duration;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CompletionStage;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.function.Consumer;

/**
 * Home Assistant WebSocket 实时事件订阅客户端。
 * 遵循 auth_required -> auth -> auth_ok -> subscribe_events(state_changed) 标准协议，
 * 复用 HomeAssistantAdapter.resolveHttpClient 严格遵循 verifySsl，并支持指数退避重连。
 */
@Component
public class HomeAssistantWebSocketClient {

    private static final Logger log = LoggerFactory.getLogger(HomeAssistantWebSocketClient.class);

    private final HomeAssistantAdapter homeAssistantAdapter;
    private final ApiKeyCryptoService cryptoService;
    private final ObjectMapper objectMapper;
    private final SmartHomeHaConfigRepository haConfigRepository;
    private final AuditService auditService;
    private SmartHomeService smartHomeService;

    private final AtomicInteger msgIdSeq = new AtomicInteger(1);
    private volatile WebSocket activeSocket;
    private volatile boolean connected = false;
    private volatile int reconnectAttempt = 0;

    public HomeAssistantWebSocketClient(
            HomeAssistantAdapter homeAssistantAdapter,
            ApiKeyCryptoService cryptoService,
            ObjectMapper objectMapper,
            SmartHomeHaConfigRepository haConfigRepository,
            AuditService auditService
    ) {
        this.homeAssistantAdapter = homeAssistantAdapter;
        this.cryptoService = cryptoService;
        this.objectMapper = objectMapper;
        this.haConfigRepository = haConfigRepository;
        this.auditService = auditService;
    }

    @Autowired(required = false)
    public void setSmartHomeService(SmartHomeService smartHomeService) {
        this.smartHomeService = smartHomeService;
    }

    public boolean isConnected() {
        return connected;
    }

    public long nextBackoffMillis(int attempt) {
        int clamped = Math.max(0, Math.min(6, attempt));
        return Math.min(60_000L, 1_000L * (1L << clamped));
    }

    public static URI toWebSocketUri(String httpBaseUrl) {
        String normalized = HomeAssistantAdapter.normalizeHttpUrl(httpBaseUrl);
        String wsUrl = normalized.startsWith("https://")
                ? "wss://" + normalized.substring("https://".length()) + "/api/websocket"
                : "ws://" + normalized.substring("http://".length()) + "/api/websocket";
        return URI.create(wsUrl);
    }

    public CompletableFuture<WebSocket> connect(SmartHomeHaConfigEntity cfg, Consumer<String> onAuthenticated) {
        if (cfg == null || !cfg.isEnabled() || cfg.getBaseUrl() == null || cfg.getBaseUrl().isBlank()) {
            return CompletableFuture.failedFuture(new IllegalStateException("Home Assistant 未启用或未配置"));
        }
        String token = cfg.getTokenEncrypted() != null && !cfg.getTokenEncrypted().isBlank()
                ? cryptoService.decrypt(cfg.getTokenEncrypted())
                : "";
        if (token == null || token.isBlank()) {
            return CompletableFuture.failedFuture(new IllegalStateException("Home Assistant Token 为空"));
        }
        URI wsUri = toWebSocketUri(cfg.getBaseUrl());
        return connectToUri(wsUri, cfg, token, onAuthenticated);
    }

    public CompletableFuture<WebSocket> connectToUri(
            URI wsUri,
            SmartHomeHaConfigEntity cfg,
            String plainToken,
            Consumer<String> onAuthenticated
    ) {
        CompletableFuture<WebSocket> readyFuture = new CompletableFuture<>();
        homeAssistantAdapter.resolveHttpClient(cfg)
                .newWebSocketBuilder()
                .connectTimeout(Duration.ofSeconds(8))
                .buildAsync(wsUri, new WebSocket.Listener() {
                    private final StringBuilder textBuf = new StringBuilder();

                    @Override
                    public void onOpen(WebSocket webSocket) {
                        activeSocket = webSocket;
                        webSocket.request(1);
                    }

                    @Override
                    public CompletionStage<?> onText(WebSocket webSocket, CharSequence data, boolean last) {
                        textBuf.append(data);
                        if (last) {
                            String raw = textBuf.toString();
                            textBuf.setLength(0);
                            handleFrame(webSocket, raw, plainToken, readyFuture, onAuthenticated);
                        }
                        webSocket.request(1);
                        return null;
                    }

                    @Override
                    public CompletionStage<?> onBinary(WebSocket webSocket, ByteBuffer data, boolean last) {
                        webSocket.request(1);
                        return null;
                    }

                    @Override
                    public CompletionStage<?> onClose(WebSocket webSocket, int statusCode, String reason) {
                        connected = false;
                        activeSocket = null;
                        reconnectAttempt++;
                        return null;
                    }

                    @Override
                    public void onError(WebSocket webSocket, Throwable error) {
                        connected = false;
                        activeSocket = null;
                        reconnectAttempt++;
                        if (!readyFuture.isDone()) {
                            readyFuture.completeExceptionally(error);
                        }
                        log.warn("Home Assistant WS 连接异常: {}", error.getMessage());
                    }
                });
        return readyFuture;
    }

    @SuppressWarnings("unchecked")
    void handleFrame(
            WebSocket ws,
            String rawJson,
            String token,
            CompletableFuture<WebSocket> readyFuture,
            Consumer<String> onAuthenticated
    ) {
        try {
            Map<String, Object> msg = objectMapper.readValue(rawJson, new TypeReference<>() {});
            String type = String.valueOf(msg.getOrDefault("type", ""));
            switch (type) {
                case "auth_required" -> {
                    String authJson = objectMapper.writeValueAsString(Map.of(
                            "type", "auth",
                            "access_token", token
                    ));
                    ws.sendText(authJson, true);
                }
                case "auth_ok" -> {
                    connected = true;
                    reconnectAttempt = 0;
                    int subId = msgIdSeq.getAndIncrement();
                    String subJson = objectMapper.writeValueAsString(Map.of(
                            "id", subId,
                            "type", "subscribe_events",
                            "event_type", "state_changed"
                    ));
                    ws.sendText(subJson, true);
                    if (!readyFuture.isDone()) {
                        readyFuture.complete(ws);
                    }
                    if (onAuthenticated != null) {
                        onAuthenticated.accept("auth_ok");
                    }
                    auditService.record(0L, "system", "HA_WS_CONNECTED", "LOW", "Home Assistant WebSocket 已认证并订阅 state_changed");
                }
                case "auth_invalid" -> {
                    connected = false;
                    auditService.record(0L, "system", "HA_WS_AUTH_FAILED", "SENSITIVE", "Home Assistant WebSocket Token 鉴权失败");
                    if (!readyFuture.isDone()) {
                        readyFuture.completeExceptionally(new IllegalStateException("Home Assistant WebSocket 鉴权失败"));
                    }
                }
                case "event" -> {
                    Object eventObj = msg.get("event");
                    if (eventObj instanceof Map<?, ?> eventMap) {
                        Object dataObj = eventMap.get("data");
                        if (dataObj instanceof Map<?, ?> dataMap) {
                            String entityId = dataMap.get("entity_id") != null ? String.valueOf(dataMap.get("entity_id")) : "";
                            Object newStateObj = dataMap.get("new_state");
                            if (!entityId.isBlank() && newStateObj instanceof Map<?, ?> newStateMap && smartHomeService != null) {
                                String stateVal = newStateMap.get("state") != null ? String.valueOf(newStateMap.get("state")) : "";
                                Map<String, Object> attrs = newStateMap.get("attributes") instanceof Map<?, ?> am
                                        ? new LinkedHashMap<>((Map<String, Object>) am)
                                        : Map.of();
                                smartHomeService.applyHaWsStateChange(entityId, stateVal, attrs);
                            }
                        }
                    }
                }
                default -> {
                    // ignore ping/pong/result frames
                }
            }
        } catch (Exception ex) {
            log.debug("处理 HA WS 帧异常: {}", ex.getMessage());
        }
    }

    public void disconnect() {
        connected = false;
        WebSocket ws = activeSocket;
        activeSocket = null;
        if (ws != null) {
            try {
                ws.sendClose(WebSocket.NORMAL_CLOSURE, "shutdown");
            } catch (Exception ignored) {
            }
        }
    }

    public Map<String, Object> statusSnapshot() {
        SmartHomeHaConfigEntity cfg = haConfigRepository.findTopByOrderByIdAsc().orElse(null);
        return Map.of(
                "wsConnected", connected,
                "reconnectAttempt", reconnectAttempt,
                "nextBackoffMs", nextBackoffMillis(reconnectAttempt),
                "haEnabled", cfg != null && cfg.isEnabled()
        );
    }
}
