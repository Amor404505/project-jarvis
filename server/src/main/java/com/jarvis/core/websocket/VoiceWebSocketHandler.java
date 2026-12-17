package com.jarvis.core.websocket;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.jarvis.core.dto.ApiDtos.AiChatResponse;
import com.jarvis.core.entity.Conversation;
import com.jarvis.core.exception.AiErrorMessageResolver;
import com.jarvis.core.security.UserPrincipal;
import com.jarvis.core.service.ChatService;
import com.jarvis.core.service.ChatService.PreparedVoiceContext;
import com.jarvis.core.websocket.UpstreamVoiceConnector.UpstreamListener;
import com.jarvis.core.websocket.UpstreamVoiceConnector.UpstreamSession;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.web.socket.BinaryMessage;
import org.springframework.web.socket.CloseStatus;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketSession;
import org.springframework.web.socket.handler.AbstractWebSocketHandler;

import java.io.IOException;
import java.nio.ByteBuffer;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;

/**
 * 全双工语音 WebSocket 网关处理器：负责客户端鉴权会话管理、上下文注入、音频/事件桥接与数据库持久化。
 */
@Component
public class VoiceWebSocketHandler extends AbstractWebSocketHandler {

    private static final Logger log = LoggerFactory.getLogger(VoiceWebSocketHandler.class);
    private static final int MAX_TRACKED_TURNS = 1000;
    private static final Set<String> PASSTHROUGH_START_FIELDS = Set.of(
            "mode", "provider", "model", "asr_provider", "tts_provider", "voice"
    );

    private final UpstreamVoiceConnector upstreamVoiceConnector;
    private final ChatService chatService;
    private final ObjectMapper objectMapper;
    private final ConcurrentHashMap<String, VoiceClientSession> sessions = new ConcurrentHashMap<>();

    public VoiceWebSocketHandler(
            UpstreamVoiceConnector upstreamVoiceConnector,
            ChatService chatService,
            ObjectMapper objectMapper
    ) {
        this.upstreamVoiceConnector = upstreamVoiceConnector;
        this.chatService = chatService;
        this.objectMapper = objectMapper;
    }

    @Override
    public void afterConnectionEstablished(WebSocketSession session) {
        Object attr = session.getAttributes().get(VoiceHandshakeInterceptor.WS_USER_ATTR);
        if (!(attr instanceof UserPrincipal user)) {
            closeClientQuietly(session, CloseStatus.POLICY_VIOLATION);
            return;
        }

        VoiceClientSession clientSession = new VoiceClientSession(session, user);
        sessions.put(session.getId(), clientSession);

        try {
            UpstreamSession upstream = upstreamVoiceConnector.connect(new UpstreamBridgeListener(clientSession));
            clientSession.setUpstreamSession(upstream);
            if (!sessions.containsKey(session.getId()) || !session.isOpen()) {
                upstream.abort();
                sessions.remove(session.getId());
            }
        } catch (Exception ex) {
            log.warn("建立上游语音连接失败: sessionId={}, userId={}", session.getId(), user.userId(), ex);
            sessions.remove(session.getId());
            sendErrorToClient(clientSession, "", AiErrorMessageResolver.resolveStreamError(ex));
            closeClientQuietly(session, CloseStatus.SERVER_ERROR);
        }
    }

    @Override
    protected void handleTextMessage(WebSocketSession session, TextMessage message) {
        VoiceClientSession clientSession = sessions.get(session.getId());
        if (clientSession == null) {
            return;
        }

        JsonNode root;
        try {
            root = objectMapper.readTree(message.getPayload());
        } catch (Exception ex) {
            sendErrorToClient(clientSession, "", "消息格式错误，请发送合法的 JSON 对象");
            return;
        }

        if (root == null || !root.isObject()) {
            sendErrorToClient(clientSession, "", "消息格式错误，请发送 JSON 对象");
            return;
        }

        JsonNode typeNode = root.get("type");
        if (typeNode == null || !typeNode.isTextual() || typeNode.asText().trim().isEmpty()) {
            String turnId = root.path("turnId").asText("");
            sendErrorToClient(clientSession, turnId, "缺少消息类型 type 字段");
            return;
        }
        String type = typeNode.asText().trim();

        switch (type) {
            case "start_turn" -> handleStartTurn(clientSession, (ObjectNode) root);
            case "end_utterance", "barge_in", "cancel", "ping" -> forwardToUpstream(clientSession, root);
            default -> sendErrorToClient(clientSession, root.path("turnId").asText(""), "不支持的消息类型：" + type);
        }
    }

    @Override
    protected void handleBinaryMessage(WebSocketSession session, BinaryMessage message) {
        VoiceClientSession clientSession = sessions.get(session.getId());
        if (clientSession == null) {
            return;
        }
        UpstreamSession upstream = clientSession.getUpstreamSession();
        if (upstream == null || !upstream.isOpen()) {
            sendErrorToClient(clientSession, clientSession.getActiveTurnIdOrEmpty(), "语音服务连接已断开，请重新建立连接");
            return;
        }

        ByteBuffer buffer = message.getPayload();
        byte[] bytes = new byte[buffer.remaining()];
        buffer.get(bytes);
        try {
            upstream.sendBinary(bytes);
        } catch (Exception ex) {
            log.warn("转发音频帧至上游失败: sessionId={}", session.getId(), ex);
            sendErrorToClient(clientSession, clientSession.getActiveTurnIdOrEmpty(), "语音音频传输失败，请稍后重试");
        }
    }

    @Override
    public void handleTransportError(WebSocketSession session, Throwable exception) {
        log.warn("客户端语音 WebSocket 传输异常: sessionId={}", session.getId(), exception);
        cleanupSession(session.getId(), true);
    }

    @Override
    public void afterConnectionClosed(WebSocketSession session, CloseStatus status) {
        boolean abnormal = status == null || status.getCode() != CloseStatus.NORMAL.getCode();
        cleanupSession(session.getId(), abnormal);
    }

    private void handleStartTurn(VoiceClientSession clientSession, ObjectNode payload) {
        JsonNode turnIdNode = payload.get("turnId");
        if (turnIdNode == null || !turnIdNode.isTextual() || turnIdNode.asText().trim().isEmpty()) {
            sendErrorToClient(clientSession, "", "缺少有效的 turnId");
            return;
        }
        String turnId = turnIdNode.asText().trim();

        Long requestedConvId = null;
        JsonNode convNode = payload.get("conversationId");
        if (convNode != null && !convNode.isNull()) {
            if (!convNode.isIntegralNumber() || convNode.asLong() <= 0) {
                sendErrorToClient(clientSession, turnId, "conversationId 格式错误");
                return;
            }
            requestedConvId = convNode.asLong();
        }

        if (clientSession.isDuplicateTurnId(turnId)) {
            sendErrorToClient(clientSession, turnId, "重复的 turnId 请求，已忽略");
            return;
        }

        String requestedProvider = payload.hasNonNull("provider")
                ? payload.get("provider").asText(null)
                : null;
        PreparedVoiceContext context;
        try {
            context = chatService.loadVoiceContext(clientSession.user(), requestedConvId, requestedProvider);
        } catch (ResponseStatusException ex) {
            String reason = ex.getReason() != null && !ex.getReason().isBlank() ? ex.getReason() : "加载会话上下文失败";
            sendErrorToClient(clientSession, turnId, reason);
            return;
        } catch (Exception ex) {
            log.error("加载语音会话上下文失败: userId={}, conversationId={}",
                    clientSession.user().userId(), requestedConvId, ex);
            sendErrorToClient(clientSession, turnId, "加载会话上下文失败，请稍后重试");
            return;
        }

        if (!clientSession.registerTurn(turnId, requestedConvId, context.routeParams())) {
            sendErrorToClient(clientSession, turnId, "重复的 turnId 请求，已忽略");
            return;
        }

        ObjectNode forward = objectMapper.createObjectNode();
        forward.put("type", "start_turn");
        forward.put("turnId", turnId);
        if (requestedConvId != null) {
            forward.put("conversationId", requestedConvId);
        }
        for (String field : PASSTHROUGH_START_FIELDS) {
            JsonNode val = payload.get(field);
            if (val != null && !val.isNull()) {
                forward.set(field, val);
            }
        }

        // 强制由服务端注入可信用户身份、场景路由配置与上下文，覆盖/剥离任何客户端伪造字段
        Map<String, Object> routeParams = context.routeParams();
        if (routeParams != null && !routeParams.isEmpty()) {
            for (String routeField : List.of(
                    "scene_key",
                    "route_reason",
                    "max_retries",
                    "require_tools",
                    "provider_config",
                    "fallback_provider_config",
                    "entry_channel",
                    "tool_configs",
                    "layered_memories",
                    "project_tasks_summary",
                    "smart_home_summary",
                    "allowed_kb_ids",
                    "kb_names"
            )) {
                Object val = routeParams.get(routeField);
                if (val != null) {
                    forward.set(routeField, objectMapper.valueToTree(val));
                }
            }
            if ((!forward.hasNonNull("provider") || forward.get("provider").asText("").isBlank())
                    && routeParams.get("provider") != null) {
                forward.put("provider", String.valueOf(routeParams.get("provider")));
            }
            if ((!forward.hasNonNull("model") || forward.get("model").asText("").isBlank())
                    && routeParams.get("model") != null) {
                forward.put("model", String.valueOf(routeParams.get("model")));
            }
        }
        forward.put("user_id", clientSession.user().userId());
        forward.put("username", clientSession.user().username());
        forward.put("user_role", clientSession.user().role());
        forward.set("messages", objectMapper.valueToTree(context.messages()));
        forward.set("memories", objectMapper.valueToTree(context.memories()));
        forward.set("todos", objectMapper.valueToTree(context.todos()));

        forwardToUpstream(clientSession, forward);
    }

    private void forwardToUpstream(VoiceClientSession clientSession, JsonNode node) {
        UpstreamSession upstream = clientSession.getUpstreamSession();
        String turnId = node.path("turnId").asText("");
        if (upstream == null || !upstream.isOpen()) {
            sendErrorToClient(clientSession, turnId, "语音服务连接已断开，请重新建立连接");
            return;
        }
        try {
            upstream.sendText(objectMapper.writeValueAsString(node));
        } catch (Exception ex) {
            log.warn("转发控制帧至上游失败: sessionId={}, type={}",
                    clientSession.clientSession().getId(), node.path("type").asText(""), ex);
            sendErrorToClient(clientSession, turnId, "语音控制消息发送失败，请稍后重试");
        }
    }

    private void handleUpstreamText(VoiceClientSession clientSession, String text) {
        JsonNode root;
        try {
            root = objectMapper.readTree(text);
        } catch (Exception ex) {
            log.warn("上游语音服务返回非 JSON 文本: sessionId={}", clientSession.clientSession().getId(), ex);
            return;
        }

        if (root == null || !root.isObject()) {
            return;
        }

        String type = root.path("type").asText("");
        String turnId = root.path("turnId").asText("");

        if ("asr_final".equals(type)) {
            handleAsrFinal(clientSession, root, turnId);
            return;
        }
        if ("done".equals(type)) {
            handleUpstreamDone(clientSession, (ObjectNode) root, turnId);
            return;
        }
        if ("error".equals(type)) {
            handleUpstreamError(clientSession, root, turnId);
            return;
        }

        sendTextToClient(clientSession, text);
    }

    private void handleUpstreamError(VoiceClientSession clientSession, JsonNode root, String turnId) {
        String rawMsg = root.path("message").asText("语音处理失败，请稍后重试");
        Map<String, Object> routeParams = clientSession.getTurnRouteParams(turnId);
        String safeMsg = scrubMessageSecrets(rawMsg, routeParams);

        BoundConversation bound = clientSession.getBoundConversation(turnId);
        Long convId = bound != null ? bound.conversationId() : clientSession.getRequestedConversationId(turnId);
        if (routeParams != null && !routeParams.isEmpty()) {
            chatService.recordVoiceErrorUsage(clientSession.user(), convId, routeParams, safeMsg);
        }

        sendErrorToClient(clientSession, turnId, safeMsg);
    }

    private static String scrubMessageSecrets(String msg, Map<String, Object> routeParams) {
        if (msg == null || routeParams == null || routeParams.isEmpty()) {
            return msg;
        }
        String scrubbed = msg;
        for (String key : List.of("provider_config", "fallback_provider_config")) {
            Object cfgObj = routeParams.get(key);
            if (cfgObj instanceof Map<?, ?> cfg) {
                Object apiKeyObj = cfg.get("api_key");
                if (apiKeyObj != null) {
                    String apiKey = String.valueOf(apiKeyObj);
                    if (!apiKey.isBlank() && scrubbed.contains(apiKey)) {
                        scrubbed = scrubbed.replace(apiKey, "****");
                    }
                }
            }
        }
        return scrubbed;
    }

    private void handleAsrFinal(VoiceClientSession clientSession, JsonNode root, String turnId) {
        String transcript = root.path("text").asText("");
        Long requestedConvId = clientSession.getRequestedConversationId(turnId);

        Conversation conv;
        try {
            conv = chatService.persistVoiceUserTurn(clientSession.user(), requestedConvId, transcript);
        } catch (ResponseStatusException ex) {
            String reason = ex.getReason() != null && !ex.getReason().isBlank() ? ex.getReason() : "保存语音消息失败";
            sendErrorToClient(clientSession, turnId, reason);
            return;
        } catch (Exception ex) {
            log.error("落库语音用户消息失败: sessionId={}, turnId={}",
                    clientSession.clientSession().getId(), turnId, ex);
            sendErrorToClient(clientSession, turnId, "保存语音消息失败，请稍后重试");
            return;
        }

        clientSession.bindConversation(turnId, conv.getId(), conv.getTitle());

        ObjectNode convEvent = objectMapper.createObjectNode();
        convEvent.put("type", "conversation");
        convEvent.put("conversationId", conv.getId());
        convEvent.put("title", conv.getTitle());

        try {
            sendTextToClient(clientSession, objectMapper.writeValueAsString(convEvent));
            sendTextToClient(clientSession, objectMapper.writeValueAsString(root));
        } catch (Exception ex) {
            log.warn("序列化 conversation/asr_final 失败: sessionId={}", clientSession.clientSession().getId(), ex);
        }
    }

    private void handleUpstreamDone(VoiceClientSession clientSession, ObjectNode root, String turnId) {
        BoundConversation bound = clientSession.getBoundConversation(turnId);
        if (bound == null || bound.conversationId() == null) {
            sendErrorToClient(clientSession, turnId, "会话状态未初始化，无法保存助手回复");
            return;
        }

        JsonNode dataNode = root.get("data");
        AiChatResponse aiResp;
        try {
            if (dataNode != null && dataNode.isObject()) {
                aiResp = objectMapper.treeToValue(dataNode, AiChatResponse.class);
            } else {
                aiResp = new AiChatResponse("", null, null, List.of(), List.of(), List.of());
            }
        } catch (Exception ex) {
            log.error("解析上游 done.data 失败: sessionId={}, turnId={}",
                    clientSession.clientSession().getId(), turnId, ex);
            sendErrorToClient(clientSession, turnId, "语音结果解析失败，请稍后重试");
            return;
        }

        List<Map<String, Object>> pendingActions;
        try {
            pendingActions = chatService.finalizeVoiceTurn(clientSession.user(), bound.conversationId(), aiResp);
        } catch (ResponseStatusException ex) {
            String reason = ex.getReason() != null && !ex.getReason().isBlank() ? ex.getReason() : "保存语音回复失败";
            sendErrorToClient(clientSession, turnId, reason);
            return;
        } catch (Exception ex) {
            log.error("落库语音助手回复失败: sessionId={}, conversationId={}",
                    clientSession.clientSession().getId(), bound.conversationId(), ex);
            sendErrorToClient(clientSession, turnId, "保存语音回复失败，请稍后重试");
            return;
        }

        ObjectNode out = root.deepCopy();
        ObjectNode outData = (out.has("data") && out.get("data").isObject())
                ? (ObjectNode) out.get("data")
                : objectMapper.createObjectNode();
        outData.put("conversationId", bound.conversationId());
        outData.put("conversationTitle", bound.conversationTitle());
        outData.set("pendingActions", objectMapper.valueToTree(pendingActions));
        out.set("data", outData);

        try {
            sendTextToClient(clientSession, objectMapper.writeValueAsString(out));
        } catch (Exception ex) {
            log.warn("序列化 done 事件失败: sessionId={}", clientSession.clientSession().getId(), ex);
        }
    }

    private void cleanupSession(String sessionId, boolean abortUpstream) {
        VoiceClientSession clientSession = sessions.remove(sessionId);
        if (clientSession == null) {
            return;
        }
        UpstreamSession upstream = clientSession.getUpstreamSession();
        if (upstream != null) {
            if (abortUpstream) {
                upstream.abort();
            } else {
                upstream.close();
            }
        }
    }

    private void sendErrorToClient(VoiceClientSession clientSession, String turnId, String message) {
        ObjectNode err = objectMapper.createObjectNode();
        err.put("type", "error");
        err.put("turnId", turnId != null ? turnId : "");
        err.put("message", message != null && !message.isBlank() ? message : "语音处理失败，请稍后重试");
        try {
            sendTextToClient(clientSession, objectMapper.writeValueAsString(err));
        } catch (Exception ex) {
            log.debug("序列化客户端错误消息失败", ex);
        }
    }

    private void sendTextToClient(VoiceClientSession clientSession, String text) {
        WebSocketSession ws = clientSession.clientSession();
        if (!ws.isOpen()) {
            return;
        }
        synchronized (clientSession.sendLock()) {
            if (!ws.isOpen()) {
                return;
            }
            try {
                ws.sendMessage(new TextMessage(text));
            } catch (IOException ex) {
                log.debug("向客户端发送文本帧失败: sessionId={}", ws.getId(), ex);
            }
        }
    }

    private void sendBinaryToClient(VoiceClientSession clientSession, byte[] data) {
        WebSocketSession ws = clientSession.clientSession();
        if (!ws.isOpen()) {
            return;
        }
        synchronized (clientSession.sendLock()) {
            if (!ws.isOpen()) {
                return;
            }
            try {
                ws.sendMessage(new BinaryMessage(data));
            } catch (IOException ex) {
                log.debug("向客户端发送音频帧失败: sessionId={}", ws.getId(), ex);
            }
        }
    }

    private static void closeClientQuietly(WebSocketSession session, CloseStatus status) {
        if (session == null || !session.isOpen()) {
            return;
        }
        try {
            session.close(status);
        } catch (IOException ignored) {
        }
    }

    private final class UpstreamBridgeListener implements UpstreamListener {

        private final VoiceClientSession clientSession;

        private UpstreamBridgeListener(VoiceClientSession clientSession) {
            this.clientSession = clientSession;
        }

        @Override
        public void onTextMessage(String text) {
            handleUpstreamText(clientSession, text);
        }

        @Override
        public void onBinaryMessage(byte[] data) {
            sendBinaryToClient(clientSession, data);
        }

        @Override
        public void onClosed(int statusCode, String reason) {
            sessions.remove(clientSession.clientSession().getId());
            if (clientSession.clientSession().isOpen()) {
                CloseStatus status = statusCode == CloseStatus.NORMAL.getCode()
                        ? CloseStatus.NORMAL
                        : CloseStatus.SERVER_ERROR;
                closeClientQuietly(clientSession.clientSession(), status);
            }
        }

        @Override
        public void onError(Throwable error) {
            log.warn("上游语音 WebSocket 连接异常: sessionId={}", clientSession.clientSession().getId(), error);
            sendErrorToClient(clientSession, clientSession.getActiveTurnIdOrEmpty(),
                    AiErrorMessageResolver.resolveStreamError(error));
            cleanupSession(clientSession.clientSession().getId(), true);
            closeClientQuietly(clientSession.clientSession(), CloseStatus.SERVER_ERROR);
        }
    }

    private record BoundConversation(Long conversationId, String conversationTitle) {}

    private static final class VoiceClientSession {

        private final WebSocketSession clientSession;
        private final UserPrincipal user;
        private final Object sendLock = new Object();
        private final Object stateLock = new Object();
        private final Map<String, Boolean> seenTurnIds = boundedMap();
        private final Map<String, Long> turnRequestedConversationIds = boundedMap();
        private final Map<String, BoundConversation> turnBoundConversations = boundedMap();
        private final Map<String, Map<String, Object>> turnRouteParams = boundedMap();

        private volatile UpstreamSession upstreamSession;
        private volatile String activeTurnId;
        private volatile Long activeConversationId;
        private volatile String activeConversationTitle;

        private VoiceClientSession(WebSocketSession clientSession, UserPrincipal user) {
            this.clientSession = clientSession;
            this.user = user;
        }

        private static <V> Map<String, V> boundedMap() {
            return new LinkedHashMap<>(64, 0.75f, false) {
                @Override
                protected boolean removeEldestEntry(Map.Entry<String, V> eldest) {
                    return size() > MAX_TRACKED_TURNS;
                }
            };
        }

        private WebSocketSession clientSession() {
            return clientSession;
        }

        private UserPrincipal user() {
            return user;
        }

        private Object sendLock() {
            return sendLock;
        }

        private UpstreamSession getUpstreamSession() {
            return upstreamSession;
        }

        private void setUpstreamSession(UpstreamSession upstreamSession) {
            this.upstreamSession = upstreamSession;
        }

        private boolean isDuplicateTurnId(String turnId) {
            synchronized (stateLock) {
                return seenTurnIds.containsKey(turnId);
            }
        }

        private boolean registerTurn(
                String turnId,
                Long requestedConversationId,
                Map<String, Object> routeParams
        ) {
            synchronized (stateLock) {
                if (seenTurnIds.containsKey(turnId)) {
                    return false;
                }
                seenTurnIds.put(turnId, Boolean.TRUE);
                turnRequestedConversationIds.put(turnId, requestedConversationId);
                if (routeParams != null && !routeParams.isEmpty()) {
                    turnRouteParams.put(turnId, routeParams);
                }
                this.activeTurnId = turnId;
                return true;
            }
        }

        private Map<String, Object> getTurnRouteParams(String turnId) {
            synchronized (stateLock) {
                if (turnId != null && !turnId.isEmpty() && turnRouteParams.containsKey(turnId)) {
                    return turnRouteParams.get(turnId);
                }
                if (activeTurnId != null && turnRouteParams.containsKey(activeTurnId)) {
                    return turnRouteParams.get(activeTurnId);
                }
                return null;
            }
        }

        private Long getRequestedConversationId(String turnId) {
            synchronized (stateLock) {
                if (turnId != null && !turnId.isEmpty() && turnRequestedConversationIds.containsKey(turnId)) {
                    return turnRequestedConversationIds.get(turnId);
                }
                if (activeTurnId != null && turnRequestedConversationIds.containsKey(activeTurnId)) {
                    return turnRequestedConversationIds.get(activeTurnId);
                }
                return null;
            }
        }

        private void bindConversation(String turnId, Long conversationId, String title) {
            synchronized (stateLock) {
                this.activeConversationId = conversationId;
                this.activeConversationTitle = title;
                if (turnId != null && !turnId.isEmpty()) {
                    turnBoundConversations.put(turnId, new BoundConversation(conversationId, title));
                }
            }
        }

        private BoundConversation getBoundConversation(String turnId) {
            synchronized (stateLock) {
                if (turnId != null && !turnId.isEmpty() && turnBoundConversations.containsKey(turnId)) {
                    return turnBoundConversations.get(turnId);
                }
                if (activeConversationId != null) {
                    return new BoundConversation(activeConversationId, activeConversationTitle);
                }
                return null;
            }
        }

        private String getActiveTurnIdOrEmpty() {
            String turnId = this.activeTurnId;
            return turnId != null ? turnId : "";
        }
    }
}
