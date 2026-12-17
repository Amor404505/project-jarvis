package com.jarvis.core;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.jarvis.core.config.JarvisProperties;
import com.jarvis.core.config.SecurityConfig;
import com.jarvis.core.controller.AuthController;
import com.jarvis.core.dto.ApiDtos.WsTicketResponse;
import com.jarvis.core.entity.AuditLog;
import com.jarvis.core.entity.ChatMessage;
import com.jarvis.core.entity.Conversation;
import com.jarvis.core.entity.PendingAction;
import com.jarvis.core.entity.TodoItem;
import com.jarvis.core.repository.AuditLogRepository;
import com.jarvis.core.repository.ChatMessageRepository;
import com.jarvis.core.repository.ConversationRepository;
import com.jarvis.core.repository.PendingActionRepository;
import com.jarvis.core.repository.TodoItemRepository;
import com.jarvis.core.security.UserPrincipal;
import com.jarvis.core.service.AuthService;
import com.jarvis.core.service.VoiceTicketService;
import com.jarvis.core.websocket.JdkUpstreamVoiceConnector;
import com.jarvis.core.websocket.UpstreamVoiceConnector;
import com.jarvis.core.websocket.UpstreamVoiceConnector.UpstreamListener;
import com.jarvis.core.websocket.UpstreamVoiceConnector.UpstreamSession;
import com.jarvis.core.websocket.VoiceHandshakeInterceptor;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.http.server.ServletServerHttpRequest;
import org.springframework.http.server.ServletServerHttpResponse;
import org.springframework.mock.env.MockEnvironment;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.web.socket.BinaryMessage;
import org.springframework.web.socket.CloseStatus;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketHttpHeaders;
import org.springframework.web.socket.WebSocketSession;
import org.springframework.web.socket.client.standard.StandardWebSocketClient;
import org.springframework.web.socket.handler.AbstractWebSocketHandler;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.URI;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.Base64;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@ActiveProfiles("test")
class VoiceGatewayTests {

    @LocalServerPort
    private int port;

    @Autowired
    private TestRestTemplate restTemplate;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private JarvisProperties jarvisProperties;

    @Autowired
    private AuthService authService;

    @Autowired
    private VoiceTicketService voiceTicketService;

    @Autowired
    private ConversationRepository conversationRepository;

    @Autowired
    private ChatMessageRepository chatMessageRepository;

    @Autowired
    private PendingActionRepository pendingActionRepository;

    @Autowired
    private TodoItemRepository todoItemRepository;

    @Autowired
    private AuditLogRepository auditLogRepository;

    @MockitoBean
    private UpstreamVoiceConnector upstreamVoiceConnector;

    private final AtomicInteger userSeq = new AtomicInteger(1);

    @BeforeEach
    void resetDefaultUpstreamMock() {
        when(upstreamVoiceConnector.connect(any())).thenAnswer(inv -> new StubUpstreamSession(inv.getArgument(0)));
    }

    private String baseHttpUrl() {
        return "http://127.0.0.1:" + port;
    }

    private String baseWsUrl() {
        return "ws://127.0.0.1:" + port + "/api/voice/ws";
    }

    private UserAuth registerNewUser(String prefix) throws Exception {
        String username = prefix + "_" + userSeq.getAndIncrement() + "_" + System.nanoTime();
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_JSON);
        String body = "{\"username\":\"" + username + "\",\"password\":\"secret123\",\"displayName\":\"" + username + "\"}";
        ResponseEntity<String> resp = restTemplate.postForEntity(
                baseHttpUrl() + "/api/auth/register",
                new HttpEntity<>(body, headers),
                String.class
        );
        assertEquals(HttpStatus.OK, resp.getStatusCode());
        JsonNode root = objectMapper.readTree(resp.getBody());
        return new UserAuth(
                root.get("user").get("id").asLong(),
                username,
                root.get("token").asText()
        );
    }

    private String issueWsTicket(String jwt) throws Exception {
        HttpHeaders headers = new HttpHeaders();
        headers.setBearerAuth(jwt);
        ResponseEntity<String> resp = restTemplate.postForEntity(
                baseHttpUrl() + "/api/auth/ws-ticket",
                new HttpEntity<>(null, headers),
                String.class
        );
        assertEquals(HttpStatus.OK, resp.getStatusCode());
        JsonNode json = objectMapper.readTree(resp.getBody());
        assertEquals(30L, json.get("expiresInSeconds").asLong());
        String ticket = json.get("ticket").asText();
        assertFalse(ticket.isBlank());

        // 校验 /api/voice/status 接口受 JWT 保护且返回语音引擎状态
        ResponseEntity<String> unauthStatus = restTemplate.getForEntity(
                baseHttpUrl() + "/api/voice/status",
                String.class
        );
        assertTrue(
                unauthStatus.getStatusCode() == HttpStatus.UNAUTHORIZED
                        || unauthStatus.getStatusCode() == HttpStatus.FORBIDDEN
        );

        ResponseEntity<String> authStatus = restTemplate.exchange(
                baseHttpUrl() + "/api/voice/status",
                HttpMethod.GET,
                new HttpEntity<>(headers),
                String.class
        );
        assertEquals(HttpStatus.OK, authStatus.getStatusCode());
        JsonNode statusJson = objectMapper.readTree(authStatus.getBody());
        assertTrue(statusJson.has("default_asr"));
        assertTrue(statusJson.has("privacy_policy"));
        return ticket;
    }

    @Test
    void corsAllowedOriginsFilterWildcardsTrimWhitespaceAndFallback() {
        JarvisProperties multiProps = new JarvisProperties(
                "secret", 1000L, "http://127.0.0.1:8001", "token",
                " https://jarvis.local , http://127.0.0.1:4173 , * "
        );
        assertEquals(
                List.of("https://jarvis.local", "http://127.0.0.1:4173"),
                SecurityConfig.resolveAllowedOrigins(multiProps)
        );

        JarvisProperties wildcardOnly = new JarvisProperties(
                "secret", 1000L, "http://127.0.0.1:8001", "token", " * , , "
        );
        assertEquals(
                List.of("http://localhost:5173", "http://127.0.0.1:5173"),
                SecurityConfig.resolveAllowedOrigins(wildcardOnly)
        );

        // application-test.yml 未显式配置 corsAllowedOrigins，验证默认回退
        assertEquals(
                List.of("http://localhost:5173", "http://127.0.0.1:5173"),
                SecurityConfig.resolveAllowedOrigins(jarvisProperties)
        );
    }

    @Test
    void corsPreflightAndWebSocketOriginCheckAllowWhitelistedAndRejectUnknownOrigins() throws Exception {
        // 允许的本地 Origin 预检放行
        HttpHeaders allowHeaders = new HttpHeaders();
        allowHeaders.set(HttpHeaders.ORIGIN, "http://localhost:5173");
        allowHeaders.set(HttpHeaders.ACCESS_CONTROL_REQUEST_METHOD, "POST");
        ResponseEntity<String> allowedResp = restTemplate.exchange(
                baseHttpUrl() + "/api/auth/ws-ticket",
                HttpMethod.OPTIONS,
                new HttpEntity<>(null, allowHeaders),
                String.class
        );
        assertEquals(HttpStatus.OK, allowedResp.getStatusCode());
        assertEquals("http://localhost:5173", allowedResp.getHeaders().getAccessControlAllowOrigin());

        // 非白名单 Origin 预检拒绝
        HttpHeaders denyHeaders = new HttpHeaders();
        denyHeaders.set(HttpHeaders.ORIGIN, "https://evil.example.com");
        denyHeaders.set(HttpHeaders.ACCESS_CONTROL_REQUEST_METHOD, "POST");
        ResponseEntity<String> deniedResp = restTemplate.exchange(
                baseHttpUrl() + "/api/auth/ws-ticket",
                HttpMethod.OPTIONS,
                new HttpEntity<>(null, denyHeaders),
                String.class
        );
        assertEquals(HttpStatus.FORBIDDEN, deniedResp.getStatusCode());

        // 非白名单 Origin 尝试升级 WebSocket 被拒绝
        UserAuth user = registerNewUser("ws_origin");
        String ticket = issueWsTicket(user.jwt());
        int wsDeniedStatus = rawWsUpgradeStatus(
                "/api/voice/ws?ticket=" + ticket,
                "https://evil.example.com"
        );
        assertEquals(403, wsDeniedStatus);
    }

    @Test
    void authAndTicketSecurityRejectUnauthenticatedInvalidReplayExpiredAndWeakInternalTokens() throws Exception {
        // 未登录调 /api/auth/ws-ticket 返回 403；其他受保护端点同样保持 403
        ResponseEntity<String> unauthTicketResp = restTemplate.postForEntity(
                baseHttpUrl() + "/api/auth/ws-ticket",
                null,
                String.class
        );
        assertEquals(HttpStatus.FORBIDDEN, unauthTicketResp.getStatusCode());

        ResponseEntity<String> unauthTodosResp = restTemplate.getForEntity(
                baseHttpUrl() + "/api/todos",
                String.class
        );
        assertEquals(HttpStatus.FORBIDDEN, unauthTodosResp.getStatusCode());

        // 空 / 无效 Ticket 连 /api/voice/ws 返回 401 拒绝升级
        assertEquals(401, rawWsUpgradeStatus("/api/voice/ws", "http://localhost:5173"));
        assertEquals(401, rawWsUpgradeStatus("/api/voice/ws?ticket=", "http://localhost:5173"));
        assertEquals(401, rawWsUpgradeStatus("/api/voice/ws?ticket=not-exist-ticket", "http://localhost:5173"));

        // 有效 Ticket 首次成功升级，重放同一 Ticket 被 401 拒绝
        UserAuth user = registerNewUser("ws_replay");
        String validTicket = issueWsTicket(user.jwt());
        RecordingClientHandler clientHandler = new RecordingClientHandler();
        WebSocketSession session = connectWebSocket(validTicket, "http://localhost:5173", clientHandler);
        assertTrue(session.isOpen());
        session.close(CloseStatus.NORMAL);

        assertEquals(401, rawWsUpgradeStatus(
                "/api/voice/ws?ticket=" + validTicket,
                "http://localhost:5173"
        ));

        // 过期与容量上限测试（可控 Clock）
        MutableClock clock = new MutableClock(Instant.parse("2026-12-10T10:00:00Z"));
        MockEnvironment testEnv = new MockEnvironment().withProperty("dummy", "1");
        testEnv.setActiveProfiles("test");
        JarvisProperties testTokenProps = new JarvisProperties("s", 1000L, "http://127.0.0.1:8001", "test-token");
        VoiceTicketService timedTicketService = new VoiceTicketService(
                testTokenProps, testEnv, clock, Duration.ofSeconds(30), 2
        );
        UserPrincipal principal = new UserPrincipal(1L, "u1", "ADMIN");
        WsTicketResponse t1 = timedTicketService.issueTicket(principal);
        WsTicketResponse t2 = timedTicketService.issueTicket(principal);
        assertThrows(ResponseStatusException.class, () -> timedTicketService.issueTicket(principal));

        // 推进 31 秒后 t1/t2 过期，consume 返回 empty，且再次签发能清理过期项
        clock.advance(Duration.ofSeconds(31));
        assertEquals(Optional.empty(), timedTicketService.consumeTicket(t1.ticket()));
        WsTicketResponse t3 = timedTicketService.issueTicket(principal);
        assertTrue(timedTicketService.consumeTicket(t3.ticket()).isPresent());
        assertEquals(Optional.empty(), timedTicketService.consumeTicket(t3.ticket()));
        assertEquals(Optional.empty(), timedTicketService.consumeTicket(t2.ticket()));

        // fail-closed：空令牌或非 test profile 下的占位符/短令牌一律拒绝签发、握手及上游建连
        MockEnvironment prodEnv = new MockEnvironment();
        prodEnv.setActiveProfiles("prod");
        for (String badToken : List.of("", "   ", VoiceTicketService.PLACEHOLDER_INTERNAL_TOKEN, "too-short-15chr")) {
            JarvisProperties badProps = new JarvisProperties("s", 1000L, "http://127.0.0.1:8001", badToken);
            VoiceTicketService badTicketService = new VoiceTicketService(badProps, prodEnv);
            assertFalse(badTicketService.validateInternalTokenConfigured());

            AuthController controller = new AuthController(authService, badTicketService);
            ResponseStatusException ex = assertThrows(ResponseStatusException.class, () -> controller.wsTicket(principal));
            assertEquals(HttpStatus.SERVICE_UNAVAILABLE, ex.getStatusCode());

            VoiceHandshakeInterceptor interceptor = new VoiceHandshakeInterceptor(badTicketService);
            MockHttpServletRequest req = new MockHttpServletRequest("GET", "/api/voice/ws");
            req.setQueryString("ticket=anything");
            MockHttpServletResponse resp = new MockHttpServletResponse();
            boolean allowed = interceptor.beforeHandshake(
                    new ServletServerHttpRequest(req),
                    new ServletServerHttpResponse(resp),
                    new AbstractWebSocketHandler() {},
                    new HashMap<>()
            );
            assertFalse(allowed);
            assertEquals(401, resp.getStatus());

            JdkUpstreamVoiceConnector connector = new JdkUpstreamVoiceConnector(badProps, prodEnv);
            assertThrows(IllegalStateException.class, () -> connector.connect(new StubUpstreamListener()));
        }

        // 非 test profile 下长度 >= 16 的真实令牌允许生效
        JarvisProperties strongProps = new JarvisProperties("s", 1000L, "http://127.0.0.1:8001", "prod-strong-token-0123456789");
        VoiceTicketService strongTicketService = new VoiceTicketService(strongProps, prodEnv);
        assertTrue(strongTicketService.validateInternalTokenConfigured());
    }

    @Test
    void fullVoiceGatewayFlowInjectsTrustedContextForwardsFramesAndPersistsAllEntities() throws Exception {
        UserAuth user = registerNewUser("voice_flow");

        // 预先插入记忆与待办，校验 start_turn 上下文注入
        HttpHeaders authHeaders = new HttpHeaders();
        authHeaders.setBearerAuth(user.jwt());
        authHeaders.setContentType(MediaType.APPLICATION_JSON);
        restTemplate.postForEntity(
                baseHttpUrl() + "/api/memories",
                new HttpEntity<>("{\"content\":\"偏好使用简体中文回复\",\"category\":\"preference\"}", authHeaders),
                String.class
        );
        restTemplate.postForEntity(
                baseHttpUrl() + "/api/todos",
                new HttpEntity<>("{\"title\":\"整理晚间日程\",\"priority\":\"MEDIUM\"}", authHeaders),
                String.class
        );

        StubUpstreamSession upstreamStub = new StubUpstreamSession();
        CountDownLatch startTurnLatch = new CountDownLatch(1);
        CountDownLatch binaryLatch = new CountDownLatch(1);
        CountDownLatch endUtteranceLatch = new CountDownLatch(1);
        when(upstreamVoiceConnector.connect(any())).thenAnswer(inv -> {
            upstreamStub.setListener(inv.getArgument(0));
            return upstreamStub;
        });

        upstreamStub.onTextReceivedCallback(text -> {
            try {
                JsonNode node = objectMapper.readTree(text);
                String type = node.path("type").asText();
                if ("start_turn".equals(type)) {
                    startTurnLatch.countDown();
                } else if ("end_utterance".equals(type)) {
                    endUtteranceLatch.countDown();
                }
            } catch (Exception ignored) {
            }
        });
        upstreamStub.onBinaryReceivedCallback(bytes -> binaryLatch.countDown());

        String ticket = issueWsTicket(user.jwt());
        RecordingClientHandler clientHandler = new RecordingClientHandler();
        WebSocketSession wsSession = connectWebSocket(ticket, "http://localhost:5173", clientHandler);

        // 客户端发 start_turn（故意携带伪造身份字段，校验服务端强制覆盖）
        String turnId = "turn-001";
        String startTurnJson = objectMapper.writeValueAsString(Map.of(
                "type", "start_turn",
                "turnId", turnId,
                "mode", "ptt",
                "provider", "mock",
                "user_id", 999999,
                "username", "forged_hacker",
                "user_role", "SUPERADMIN",
                "messages", List.of(Map.of("role", "user", "content", "伪造历史"))
        ));
        wsSession.sendMessage(new TextMessage(startTurnJson));
        assertTrue(startTurnLatch.await(3, TimeUnit.SECONDS));

        JsonNode forwardedStart = objectMapper.readTree(upstreamStub.sentTexts.get(0));
        assertEquals("start_turn", forwardedStart.get("type").asText());
        assertEquals(turnId, forwardedStart.get("turnId").asText());
        assertEquals(user.userId(), forwardedStart.get("user_id").asLong());
        assertEquals(user.username(), forwardedStart.get("username").asText());
        assertEquals("ADMIN", forwardedStart.get("user_role").asText());
        assertTrue(forwardedStart.get("messages").isArray());
        assertEquals(0, forwardedStart.get("messages").size());
        assertTrue(forwardedStart.get("memories").toString().contains("偏好使用简体中文回复"));
        assertTrue(forwardedStart.get("todos").toString().contains("整理晚间日程"));
        assertFalse(forwardedStart.has("X-Internal-Token"));

        // 发送二进制 PCM 音频分片
        byte[] pcmChunk = new byte[]{10, 20, 30, 40, 50, 60};
        wsSession.sendMessage(new BinaryMessage(pcmChunk));
        assertTrue(binaryLatch.await(3, TimeUnit.SECONDS));
        assertArrayEquals(pcmChunk, upstreamStub.sentBinaries.get(0));

        // 发送 end_utterance
        wsSession.sendMessage(new TextMessage("{\"type\":\"end_utterance\",\"turnId\":\"" + turnId + "\"}"));
        assertTrue(endUtteranceLatch.await(3, TimeUnit.SECONDS));

        // 模拟上游返回全链路消息
        UpstreamListener listener = upstreamStub.listener();
        listener.onTextMessage("{\"type\":\"asr_final\",\"turnId\":\"" + turnId + "\",\"text\":\"帮我打开客厅灯并记一条待办\"}");
        listener.onTextMessage("{\"type\":\"llm_token\",\"turnId\":\"" + turnId + "\",\"text\":\"好的，已处理。\"}");
        listener.onTextMessage("{\"type\":\"confirmation\",\"turnId\":\"" + turnId + "\",\"data\":{\"action_id\":\"act-v1\",\"action_type\":\"TURN_ON_LIGHT\",\"description\":\"确认打开客厅灯\",\"arguments\":{\"room\":\"living_room\"}}}");
        listener.onTextMessage("{\"type\":\"tts_start\",\"turnId\":\"" + turnId + "\",\"codec\":\"audio/pcm\",\"sampleRate\":24000}");
        byte[] ttsAudio = new byte[]{1, 2, 3, 4, 5};
        listener.onBinaryMessage(ttsAudio);
        listener.onTextMessage("{\"type\":\"tts_end\",\"turnId\":\"" + turnId + "\"}");
        listener.onTextMessage("""
                {
                  "type": "done",
                  "turnId": "turn-001",
                  "data": {
                    "reply": "已创建语音待办，开灯操作请确认。",
                    "provider": "mock",
                    "model": "jarvis-mock-v1",
                    "tool_calls": [
                      {
                        "tool_name": "control_device",
                        "risk_level": "SENSITIVE",
                        "arguments": {"room": "living_room"},
                        "status": "PENDING_CONFIRMATION",
                        "result_summary": "waiting approval"
                      }
                    ],
                    "side_effects": [
                      {
                        "action_type": "CREATE_TODO",
                        "payload": {"title": "语音创建的待办", "priority": "HIGH"}
                      }
                    ],
                    "pending_confirmations": [
                      {
                        "action_id": "act-v1",
                        "action_type": "TURN_ON_LIGHT",
                        "description": "确认打开客厅灯",
                        "arguments": {"room": "living_room"}
                      }
                    ]
                  }
                }
                """);

        // 校验客户端收到的消息顺序：conversation 必须在 asr_final 之前，最后收到 done
        List<String> receivedTexts = new ArrayList<>();
        for (int i = 0; i < 6; i++) {
            String frame = clientHandler.textMessages.poll(3, TimeUnit.SECONDS);
            assertNotNull(frame, "缺少第 " + (i + 1) + " 条服务端文本帧");
            assertFalse(frame.contains("test-token"));
            assertFalse(frame.contains("X-Internal-Token"));
            receivedTexts.add(frame);
        }

        JsonNode convMsg = objectMapper.readTree(receivedTexts.get(0));
        assertEquals("conversation", convMsg.get("type").asText());
        long convId = convMsg.get("conversationId").asLong();
        assertTrue(convId > 0);

        JsonNode asrFinalMsg = objectMapper.readTree(receivedTexts.get(1));
        assertEquals("asr_final", asrFinalMsg.get("type").asText());
        assertEquals("帮我打开客厅灯并记一条待办", asrFinalMsg.get("text").asText());

        assertEquals("llm_token", objectMapper.readTree(receivedTexts.get(2)).get("type").asText());
        assertEquals("confirmation", objectMapper.readTree(receivedTexts.get(3)).get("type").asText());
        assertEquals("tts_start", objectMapper.readTree(receivedTexts.get(4)).get("type").asText());
        assertEquals("tts_end", objectMapper.readTree(receivedTexts.get(5)).get("type").asText());

        String doneRaw = clientHandler.textMessages.poll(3, TimeUnit.SECONDS);
        assertNotNull(doneRaw);
        JsonNode doneMsg = objectMapper.readTree(doneRaw);
        assertEquals("done", doneMsg.get("type").asText());
        assertEquals(convId, doneMsg.get("data").get("conversationId").asLong());
        assertFalse(doneMsg.get("data").get("conversationTitle").asText().isBlank());
        assertEquals(1, doneMsg.get("data").get("pendingActions").size());
        assertEquals("TURN_ON_LIGHT", doneMsg.get("data").get("pendingActions").get(0).get("actionType").asText());

        byte[] receivedAudio = clientHandler.binaryMessages.poll(3, TimeUnit.SECONDS);
        assertArrayEquals(ttsAudio, receivedAudio);

        // 查库验证 Conversation、ChatMessage(user+assistant)、TodoItem、PendingAction 与 AuditLog
        Conversation savedConv = conversationRepository.findByIdAndUserId(convId, user.userId()).orElseThrow();
        assertNotNull(savedConv);

        List<ChatMessage> msgs = chatMessageRepository.findByConversationIdOrderByIdAsc(convId);
        assertEquals(2, msgs.size());
        assertEquals("user", msgs.get(0).getRole());
        assertEquals("帮我打开客厅灯并记一条待办", msgs.get(0).getContent());
        assertEquals("assistant", msgs.get(1).getRole());
        assertEquals("已创建语音待办，开灯操作请确认。", msgs.get(1).getContent());
        assertEquals("mock", msgs.get(1).getProvider());

        List<PendingAction> actions = pendingActionRepository.findByUserIdAndStatusOrderByCreatedAtDesc(user.userId(), "PENDING");
        assertEquals(1, actions.size());
        assertEquals("PENDING", actions.get(0).getStatus());
        assertEquals("TURN_ON_LIGHT", actions.get(0).getActionType());

        List<TodoItem> todos = todoItemRepository.findByUserIdOrderByCreatedAtDesc(user.userId());
        assertTrue(todos.stream().anyMatch(t -> "语音创建的待办".equals(t.getTitle()) && "HIGH".equals(t.getPriority())));

        List<AuditLog> logs = auditLogRepository.findTop50ByUserIdOrderByCreatedAtDesc(user.userId());
        assertTrue(logs.stream().anyMatch(l -> "SENSITIVE_ACTION_REQUESTED".equals(l.getAction())));
        assertTrue(logs.stream().anyMatch(l -> "TOOL_CONTROL_DEVICE".equals(l.getAction())));

        // 同一连接继续第二轮对话，验证加载到上一轮历史消息
        CountDownLatch turn2Latch = new CountDownLatch(1);
        upstreamStub.onTextReceivedCallback(text -> {
            if (text.contains("\"turn-002\"")) {
                turn2Latch.countDown();
            }
        });
        wsSession.sendMessage(new TextMessage(objectMapper.writeValueAsString(Map.of(
                "type", "start_turn",
                "turnId", "turn-002",
                "conversationId", convId
        ))));
        assertTrue(turn2Latch.await(3, TimeUnit.SECONDS));
        JsonNode forwardedTurn2 = objectMapper.readTree(upstreamStub.sentTexts.get(upstreamStub.sentTexts.size() - 1));
        assertEquals(2, forwardedTurn2.get("messages").size());
        assertEquals("帮我打开客厅灯并记一条待办", forwardedTurn2.get("messages").get(0).get("content").asText());
        assertEquals("已创建语音待办，开灯操作请确认。", forwardedTurn2.get("messages").get(1).get("content").asText());

        wsSession.close(CloseStatus.NORMAL);
    }

    @Test
    void bargeInInvalidMessagesDuplicateTurnIdAndDisconnectCleanupWorkCleanly() throws Exception {
        UserAuth user = registerNewUser("ws_bargein");
        StubUpstreamSession upstreamStub = new StubUpstreamSession();
        CountDownLatch bargeInLatch = new CountDownLatch(1);
        CountDownLatch cleanupLatch = new CountDownLatch(1);

        upstreamStub.onTextReceivedCallback(text -> {
            if (text.contains("\"barge_in\"")) {
                bargeInLatch.countDown();
            }
        });
        upstreamStub.onCloseOrAbortCallback(cleanupLatch::countDown);

        when(upstreamVoiceConnector.connect(any())).thenAnswer(inv -> {
            upstreamStub.setListener(inv.getArgument(0));
            return upstreamStub;
        });

        String ticket = issueWsTicket(user.jwt());
        RecordingClientHandler clientHandler = new RecordingClientHandler();
        WebSocketSession wsSession = connectWebSocket(ticket, "http://localhost:5173", clientHandler);

        // 非法 JSON 返回中文 error，不转发给上游
        wsSession.sendMessage(new TextMessage("{invalid-json"));
        JsonNode err1 = objectMapper.readTree(clientHandler.textMessages.poll(3, TimeUnit.SECONDS));
        assertEquals("error", err1.get("type").asText());
        assertTrue(err1.get("message").asText().contains("JSON"));

        // 不存在的会话返回中文 error
        wsSession.sendMessage(new TextMessage("{\"type\":\"start_turn\",\"turnId\":\"turn-bad-conv\",\"conversationId\":999999}"));
        JsonNode errConv = objectMapper.readTree(clientHandler.textMessages.poll(3, TimeUnit.SECONDS));
        assertEquals("error", errConv.get("type").asText());
        assertEquals("会话不存在", errConv.get("message").asText());

        // 正常 start_turn
        wsSession.sendMessage(new TextMessage("{\"type\":\"start_turn\",\"turnId\":\"turn-dup-1\"}"));
        // 重复 turnId 被拦截
        wsSession.sendMessage(new TextMessage("{\"type\":\"start_turn\",\"turnId\":\"turn-dup-1\"}"));
        JsonNode errDup = objectMapper.readTree(clientHandler.textMessages.poll(3, TimeUnit.SECONDS));
        assertEquals("error", errDup.get("type").asText());
        assertEquals("turn-dup-1", errDup.get("turnId").asText());
        assertTrue(errDup.get("message").asText().contains("重复"));

        // barge_in 透传到上游并回传 interrupted
        wsSession.sendMessage(new TextMessage("{\"type\":\"barge_in\",\"turnId\":\"turn-dup-1\",\"reason\":\"user_speech\"}"));
        assertTrue(bargeInLatch.await(3, TimeUnit.SECONDS));
        upstreamStub.listener().onTextMessage("{\"type\":\"interrupted\",\"turnId\":\"turn-dup-1\"}");
        JsonNode interrupted = objectMapper.readTree(clientHandler.textMessages.poll(3, TimeUnit.SECONDS));
        assertEquals("interrupted", interrupted.get("type").asText());
        assertEquals("turn-dup-1", interrupted.get("turnId").asText());

        // 异常断连立即触发上游 close/abort 清理资源
        wsSession.close(CloseStatus.GOING_AWAY);
        assertTrue(cleanupLatch.await(3, TimeUnit.SECONDS));
        assertTrue(upstreamStub.closed.get() || upstreamStub.aborted.get());
    }

    @Test
    void jdkUpstreamConnectorSendsInternalTokenHeaderAndReassemblesFragmentedFrames() throws Exception {
        AtomicReference<String> receivedTokenHeader = new AtomicReference<>();
        CountDownLatch serverHandledLatch = new CountDownLatch(1);
        String expectedLongJson = "{\"type\":\"llm_token\",\"turnId\":\"t1\",\"text\":\"" + "你好".repeat(400) + "\"}";
        byte[] expectedBinary = new byte[1200];
        for (int i = 0; i < expectedBinary.length; i++) {
            expectedBinary[i] = (byte) (i & 0x7F);
        }

        try (ServerSocket serverSocket = new ServerSocket(0)) {
            int wsPort = serverSocket.getLocalPort();
            Thread serverThread = new Thread(() -> {
                try (Socket socket = serverSocket.accept()) {
                    BufferedReader reader = new BufferedReader(new InputStreamReader(socket.getInputStream(), StandardCharsets.US_ASCII));
                    String secKey = null;
                    String line;
                    while ((line = reader.readLine()) != null && !line.isEmpty()) {
                        if (line.toLowerCase().startsWith("sec-websocket-key:")) {
                            secKey = line.substring("sec-websocket-key:".length()).trim();
                        } else if (line.toLowerCase().startsWith("x-internal-token:")) {
                            receivedTokenHeader.set(line.substring("x-internal-token:".length()).trim());
                        }
                    }
                    byte[] acceptBytes = MessageDigest.getInstance("SHA-1").digest(
                            (secKey + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").getBytes(StandardCharsets.US_ASCII)
                    );
                    String acceptKey = Base64.getEncoder().encodeToString(acceptBytes);
                    OutputStream out = socket.getOutputStream();
                    String handshakeResp = "HTTP/1.1 101 Switching Protocols\r\n"
                            + "Upgrade: websocket\r\n"
                            + "Connection: Upgrade\r\n"
                            + "Sec-WebSocket-Accept: " + acceptKey + "\r\n\r\n";
                    out.write(handshakeResp.getBytes(StandardCharsets.US_ASCII));

                    // 分片发送长文本帧（两片：FIN=0 opcode=1, FIN=1 opcode=0）
                    byte[] textBytes = expectedLongJson.getBytes(StandardCharsets.UTF_8);
                    int splitText = textBytes.length / 2;
                    writeServerWsFrame(out, false, 0x1, textBytes, 0, splitText);
                    writeServerWsFrame(out, true, 0x0, textBytes, splitText, textBytes.length - splitText);

                    // 分片发送二进制帧（两片：FIN=0 opcode=2, FIN=1 opcode=0）
                    int splitBin = expectedBinary.length / 2;
                    writeServerWsFrame(out, false, 0x2, expectedBinary, 0, splitBin);
                    writeServerWsFrame(out, true, 0x0, expectedBinary, splitBin, expectedBinary.length - splitBin);
                    out.flush();
                    serverHandledLatch.await(3, TimeUnit.SECONDS);
                } catch (Exception ignored) {
                }
            });
            serverThread.setDaemon(true);
            serverThread.start();

            MockEnvironment testEnv = new MockEnvironment();
            testEnv.setActiveProfiles("test");
            JarvisProperties props = new JarvisProperties(
                    "secret", 1000L, "http://127.0.0.1:" + wsPort, "test-token"
            );
            JdkUpstreamVoiceConnector connector = new JdkUpstreamVoiceConnector(props, testEnv);

            BlockingQueue<String> texts = new LinkedBlockingQueue<>();
            BlockingQueue<byte[]> binaries = new LinkedBlockingQueue<>();
            UpstreamSession session = connector.connect(new UpstreamListener() {
                @Override
                public void onTextMessage(String text) {
                    texts.add(text);
                }

                @Override
                public void onBinaryMessage(byte[] data) {
                    binaries.add(data);
                }

                @Override
                public void onClosed(int statusCode, String reason) {}

                @Override
                public void onError(Throwable error) {}
            });

            assertEquals("test-token", receivedTokenHeader.get());
            assertEquals(expectedLongJson, texts.poll(3, TimeUnit.SECONDS));
            assertArrayEquals(expectedBinary, binaries.poll(3, TimeUnit.SECONDS));
            session.close();
            serverHandledLatch.countDown();
        }
    }

    private static void writeServerWsFrame(OutputStream out, boolean fin, int opcode, byte[] data, int offset, int length)
            throws Exception {
        out.write((fin ? 0x80 : 0x00) | opcode);
        if (length <= 125) {
            out.write(length);
        } else {
            out.write(126);
            out.write((length >>> 8) & 0xFF);
            out.write(length & 0xFF);
        }
        out.write(data, offset, length);
    }

    private WebSocketSession connectWebSocket(String ticket, String origin, RecordingClientHandler handler) throws Exception {
        StandardWebSocketClient client = new StandardWebSocketClient();
        WebSocketHttpHeaders headers = new WebSocketHttpHeaders();
        headers.setOrigin(origin);
        return client.execute(handler, headers, URI.create(baseWsUrl() + "?ticket=" + ticket))
                .get(5, TimeUnit.SECONDS);
    }

    private int rawWsUpgradeStatus(String pathAndQuery, String origin) throws Exception {
        String wsKey = Base64.getEncoder().encodeToString("jarvis-test-key!".getBytes(StandardCharsets.UTF_8));
        try (Socket socket = new Socket("127.0.0.1", port)) {
            socket.setSoTimeout(3000);
            OutputStream out = socket.getOutputStream();
            String rawReq = "GET " + pathAndQuery + " HTTP/1.1\r\n"
                    + "Host: 127.0.0.1:" + port + "\r\n"
                    + "Origin: " + origin + "\r\n"
                    + "Connection: Upgrade\r\n"
                    + "Upgrade: websocket\r\n"
                    + "Sec-WebSocket-Version: 13\r\n"
                    + "Sec-WebSocket-Key: " + wsKey + "\r\n"
                    + "\r\n";
            out.write(rawReq.getBytes(StandardCharsets.US_ASCII));
            out.flush();

            BufferedReader reader = new BufferedReader(
                    new InputStreamReader(socket.getInputStream(), StandardCharsets.US_ASCII)
            );
            String statusLine = reader.readLine();
            assertNotNull(statusLine, "未收到 HTTP 握手响应状态行");
            String[] parts = statusLine.split(" ");
            assertTrue(parts.length >= 2, "非法 HTTP 状态行: " + statusLine);
            return Integer.parseInt(parts[1]);
        }
    }

    private record UserAuth(Long userId, String username, String jwt) {}

    private static final class RecordingClientHandler extends AbstractWebSocketHandler {
        private final BlockingQueue<String> textMessages = new LinkedBlockingQueue<>();
        private final BlockingQueue<byte[]> binaryMessages = new LinkedBlockingQueue<>();

        @Override
        protected void handleTextMessage(WebSocketSession session, TextMessage message) {
            textMessages.add(message.getPayload());
        }

        @Override
        protected void handleBinaryMessage(WebSocketSession session, BinaryMessage message) {
            ByteBuffer buf = message.getPayload();
            byte[] bytes = new byte[buf.remaining()];
            buf.get(bytes);
            binaryMessages.add(bytes);
        }
    }

    private static final class StubUpstreamListener implements UpstreamListener {
        @Override
        public void onTextMessage(String text) {}

        @Override
        public void onBinaryMessage(byte[] data) {}

        @Override
        public void onClosed(int statusCode, String reason) {}

        @Override
        public void onError(Throwable error) {}
    }

    private static final class StubUpstreamSession implements UpstreamSession {
        private final List<String> sentTexts = new CopyOnWriteArrayList<>();
        private final List<byte[]> sentBinaries = new CopyOnWriteArrayList<>();
        private final AtomicBoolean open = new AtomicBoolean(true);
        private final AtomicBoolean closed = new AtomicBoolean(false);
        private final AtomicBoolean aborted = new AtomicBoolean(false);
        private volatile UpstreamListener listener;
        private volatile java.util.function.Consumer<String> onTextCallback;
        private volatile java.util.function.Consumer<byte[]> onBinaryCallback;
        private volatile Runnable onCloseOrAbort;

        private StubUpstreamSession() {}

        private StubUpstreamSession(UpstreamListener listener) {
            this.listener = listener;
        }

        private void setListener(UpstreamListener listener) {
            this.listener = listener;
        }

        private UpstreamListener listener() {
            return listener;
        }

        private void onTextReceivedCallback(java.util.function.Consumer<String> callback) {
            this.onTextCallback = callback;
        }

        private void onBinaryReceivedCallback(java.util.function.Consumer<byte[]> callback) {
            this.onBinaryCallback = callback;
        }

        private void onCloseOrAbortCallback(Runnable callback) {
            this.onCloseOrAbort = callback;
        }

        @Override
        public void sendText(String text) {
            sentTexts.add(text);
            if (onTextCallback != null) {
                onTextCallback.accept(text);
            }
        }

        @Override
        public void sendBinary(byte[] data) {
            sentBinaries.add(data);
            if (onBinaryCallback != null) {
                onBinaryCallback.accept(data);
            }
        }

        @Override
        public void close() {
            open.set(false);
            closed.set(true);
            if (onCloseOrAbort != null) {
                onCloseOrAbort.run();
            }
        }

        @Override
        public void abort() {
            open.set(false);
            aborted.set(true);
            if (onCloseOrAbort != null) {
                onCloseOrAbort.run();
            }
        }

        @Override
        public boolean isOpen() {
            return open.get();
        }
    }

    private static final class MutableClock extends Clock {
        private Instant instant;

        private MutableClock(Instant initial) {
            this.instant = initial;
        }

        private void advance(Duration duration) {
            this.instant = this.instant.plus(duration);
        }

        @Override
        public java.time.ZoneId getZone() {
            return ZoneOffset.UTC;
        }

        @Override
        public Clock withZone(java.time.ZoneId zone) {
            return this;
        }

        @Override
        public Instant instant() {
            return instant;
        }
    }
}
