package com.jarvis.core;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.jarvis.core.config.JarvisProperties;
import com.jarvis.core.dto.ApiDtos.AiChatResponse;
import com.jarvis.core.dto.ApiDtos.AiPendingConfirmation;
import com.jarvis.core.dto.ApiDtos.AiSideEffect;
import com.jarvis.core.dto.ApiDtos.AiToolCall;
import com.jarvis.core.exception.AiErrorMessageResolver;
import com.jarvis.core.service.AiClientService;
import org.junit.jupiter.api.MethodOrderer;
import org.junit.jupiter.api.Order;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestMethodOrder;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

import java.net.ConnectException;
import java.net.ServerSocket;
import java.net.UnknownHostException;
import java.net.http.HttpConnectTimeoutException;
import java.net.http.HttpTimeoutException;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import java.util.function.BiConsumer;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.asyncDispatch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.request;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@TestMethodOrder(MethodOrderer.OrderAnnotation.class)
class JarvisApplicationTests {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @MockitoBean
    private AiClientService aiClientService;

    private String registerUserAndGetToken(String username, String displayName) throws Exception {
        String regBody = mockMvc.perform(post("/api/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"username\":\"" + username + "\",\"password\":\"secret123\",\"displayName\":\"" + displayName + "\"}"))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
        return objectMapper.readTree(regBody).get("token").asText();
    }

    @Test
    @Order(1)
    void registerChatTodoAndConfirmSensitiveActionFlow() throws Exception {
        when(aiClientService.health()).thenReturn(Map.of("status", "ok", "active_provider", "mock"));
        when(aiClientService.chat(any())).thenReturn(new AiChatResponse(
                "已帮你登记待办，敏感操作等待确认。",
                "mock",
                "jarvis-mock-v1",
                List.of(new AiToolCall("create_todo", "LOW", Map.of("title", "买牛奶"), "EXECUTED", "created")),
                List.of(new AiSideEffect("CREATE_TODO", Map.of("title", "买牛奶", "priority", "HIGH"))),
                List.of(new AiPendingConfirmation("act1", "UNLOCK_DOOR", "确认打开大门", Map.of()))
        ));

        String regBody = mockMvc.perform(post("/api/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"username\":\"alice\",\"password\":\"secret123\",\"displayName\":\"Alice\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.user.role").value("ADMIN"))
                .andReturn().getResponse().getContentAsString();

        String token = objectMapper.readTree(regBody).get("token").asText();

        mockMvc.perform(post("/api/chat")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"message\":\"帮我记待办买牛奶并开门\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.provider").value("mock"))
                .andExpect(jsonPath("$.pendingActions[0].actionType").value("UNLOCK_DOOR"));

        mockMvc.perform(get("/api/todos").header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].title").value("买牛奶"))
                .andExpect(jsonPath("$[0].priority").value("HIGH"));

        String pendingJson = mockMvc.perform(get("/api/actions/pending").header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].status").value("PENDING"))
                .andReturn().getResponse().getContentAsString();

        long actionId = objectMapper.readTree(pendingJson).get(0).get("id").asLong();

        mockMvc.perform(post("/api/actions/" + actionId + "/resolve")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"approve\":true}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("APPROVED"));

        mockMvc.perform(get("/api/audit-logs").header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].action").value("SENSITIVE_ACTION_APPROVED"));
    }

    @Test
    @Order(2)
    void streamChatSucceedsWithAuthenticatedAsyncDispatchAndPersistsMessages() throws Exception {
        String token = registerUserAndGetToken("bob", "Bob");

        when(aiClientService.streamChat(any(), any())).thenAnswer(invocation -> {
            @SuppressWarnings("unchecked")
            BiConsumer<String, String> onSseEvent = invocation.getArgument(1);
            onSseEvent.accept("token", "{\"content\":\"你好\"}");
            return new AiChatResponse(
                    "你好，我是 JARVIS。",
                    "mock",
                    "jarvis-mock-v1",
                    List.of(),
                    List.of(),
                    List.of()
            );
        });

        MvcResult mvcResult = mockMvc.perform(post("/api/chat/stream")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"message\":\"你好 JARVIS\"}"))
                .andExpect(request().asyncStarted())
                .andReturn();

        mvcResult.getAsyncResult(5000);

        MvcResult asyncResult = mockMvc.perform(asyncDispatch(mvcResult))
                .andExpect(status().isOk())
                .andReturn();

        String sseBody = asyncResult.getResponse().getContentAsString(StandardCharsets.UTF_8);
        assertTrue(sseBody.contains("event:conversation"), "SSE 应包含 conversation 事件: " + sseBody);
        assertTrue(sseBody.contains("event:token"), "SSE 应包含 token 事件: " + sseBody);
        assertTrue(sseBody.contains("event:done"), "SSE 应包含 done 事件: " + sseBody);

        String convsJson = mockMvc.perform(get("/api/conversations")
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
        JsonNode convs = objectMapper.readTree(convsJson);
        assertTrue(convs.isArray() && !convs.isEmpty());
        long conversationId = convs.get(0).get("id").asLong();

        mockMvc.perform(get("/api/conversations/" + conversationId + "/messages")
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].role").value("user"))
                .andExpect(jsonPath("$[0].content").value("你好 JARVIS"))
                .andExpect(jsonPath("$[1].role").value("assistant"))
                .andExpect(jsonPath("$[1].content").value("你好，我是 JARVIS。"));
    }

    @Test
    @Order(3)
    void streamChatRejectsUnauthenticatedAndInvalidTokenRequests() throws Exception {
        MvcResult noTokenResult = mockMvc.perform(post("/api/chat/stream")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"message\":\"未授权请求\"}"))
                .andExpect(status().isForbidden())
                .andReturn();
        assertFalse(noTokenResult.getRequest().isAsyncStarted());

        MvcResult invalidTokenResult = mockMvc.perform(post("/api/chat/stream")
                        .header("Authorization", "Bearer invalid.jwt.token")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"message\":\"伪造令牌请求\"}"))
                .andExpect(status().isForbidden())
                .andReturn();
        assertFalse(invalidTokenResult.getRequest().isAsyncStarted());

        verify(aiClientService, never()).streamChat(any(), any());
    }

    @Test
    @Order(4)
    void protectedEndpointsAndDirectErrorDispatchRejectUnauthenticatedRequests() throws Exception {
        mockMvc.perform(get("/api/todos"))
                .andExpect(status().isForbidden());

        mockMvc.perform(post("/api/chat")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"message\":\"未登录对话\"}"))
                .andExpect(status().isForbidden());

        mockMvc.perform(get("/error"))
                .andExpect(status().isForbidden());
    }

    @Test
    @Order(5)
    void streamChatEmitsErrorEventWithoutSecurityOrServletExceptionWhenAiFails() throws Exception {
        String token = registerUserAndGetToken("bob_err", "Bob Error");

        when(aiClientService.streamChat(any(), any()))
                .thenThrow(new IllegalStateException("AI stream error"));

        MvcResult mvcResult = mockMvc.perform(post("/api/chat/stream")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"message\":\"触发流异常\"}"))
                .andExpect(request().asyncStarted())
                .andReturn();

        mvcResult.getAsyncResult(5000);

        MvcResult asyncResult = mockMvc.perform(asyncDispatch(mvcResult))
                .andExpect(status().isOk())
                .andReturn();

        String sseBody = asyncResult.getResponse().getContentAsString(StandardCharsets.UTF_8);
        assertTrue(sseBody.contains("event:error"), "SSE 应包含 event:error: " + sseBody);
        assertTrue(sseBody.contains("AI 服务调用失败，请稍后重试"), "SSE 应包含脱敏中文错误文案: " + sseBody);
        assertFalse(sseBody.contains("AI stream error"), "SSE 不应泄漏原始英文异常信息: " + sseBody);
    }

    @Test
    @Order(6)
    void duplicateRegisterAndInvalidLoginReturnCleanChineseJsonErrors() throws Exception {
        registerUserAndGetToken("dup_user", "Dup User");

        mockMvc.perform(post("/api/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"username\":\"dup_user\",\"password\":\"secret123\",\"displayName\":\"Dup User\"}"))
                .andExpect(status().isConflict())
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_JSON))
                .andExpect(jsonPath("$.timestamp").exists())
                .andExpect(jsonPath("$.status").value(409))
                .andExpect(jsonPath("$.error").value("Conflict"))
                .andExpect(jsonPath("$.message").value("用户名已存在"))
                .andExpect(jsonPath("$.path").value("/api/auth/register"));

        mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"username\":\"dup_user\",\"password\":\"wrongpass\"}"))
                .andExpect(status().isUnauthorized())
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_JSON))
                .andExpect(jsonPath("$.timestamp").exists())
                .andExpect(jsonPath("$.status").value(401))
                .andExpect(jsonPath("$.error").value("Unauthorized"))
                .andExpect(jsonPath("$.message").value("用户名或密码错误"))
                .andExpect(jsonPath("$.path").value("/api/auth/login"));

        mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"username\":\"non_existent_user\",\"password\":\"secret123\"}"))
                .andExpect(status().isUnauthorized())
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_JSON))
                .andExpect(jsonPath("$.status").value(401))
                .andExpect(jsonPath("$.message").value("用户名或密码错误"));
    }

    @Test
    @Order(7)
    void validationMalformedJsonAndStreamPreconditionErrorsReturnJsonWithout406() throws Exception {
        String token = registerUserAndGetToken("val_user", "Validation User");

        // 空参数/超短密码返回 400 中文 JSON
        MvcResult invalidReg = mockMvc.perform(post("/api/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"username\":\"\",\"password\":\"123\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_JSON))
                .andExpect(jsonPath("$.status").value(400))
                .andExpect(jsonPath("$.path").value("/api/auth/register"))
                .andReturn();
        String regErrMsg = objectMapper.readTree(invalidReg.getResponse().getContentAsString(StandardCharsets.UTF_8))
                .get("message").asText();
        assertTrue(regErrMsg.contains("用户名不能为空"), "应包含用户名不能为空: " + regErrMsg);
        assertTrue(regErrMsg.contains("密码长度需在 6 到 64 个字符之间"), "应包含密码长度中文提示: " + regErrMsg);

        // 坏 JSON 返回 400
        mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"username\":"))
                .andExpect(status().isBadRequest())
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_JSON))
                .andExpect(jsonPath("$.status").value(400))
                .andExpect(jsonPath("$.message").value("请求体 JSON 格式错误"))
                .andExpect(jsonPath("$.path").value("/api/auth/login"));

        // /api/chat/stream 空消息返回 400 JSON（而非 406）
        mockMvc.perform(post("/api/chat/stream")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"message\":\"   \"}"))
                .andExpect(status().isBadRequest())
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_JSON))
                .andExpect(jsonPath("$.status").value(400))
                .andExpect(jsonPath("$.message").value("消息内容不能为空"))
                .andExpect(jsonPath("$.path").value("/api/chat/stream"));

        // /api/chat/stream 不存在会话返回 404 JSON（而非 406）
        mockMvc.perform(post("/api/chat/stream")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"conversationId\":999999,\"message\":\"hello\"}"))
                .andExpect(status().isNotFound())
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_JSON))
                .andExpect(jsonPath("$.status").value(404))
                .andExpect(jsonPath("$.message").value("会话不存在"))
                .andExpect(jsonPath("$.path").value("/api/chat/stream"));

        // 路由/方法/媒体类型/参数类型异常覆盖，防止落入 500
        mockMvc.perform(get("/api/not-found-endpoint")
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isNotFound())
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_JSON))
                .andExpect(jsonPath("$.status").value(404))
                .andExpect(jsonPath("$.message").value("请求的接口不存在"));

        mockMvc.perform(get("/api/chat")
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isMethodNotAllowed())
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_JSON))
                .andExpect(jsonPath("$.status").value(405))
                .andExpect(jsonPath("$.message").value("不支持的请求方法"));

        mockMvc.perform(post("/api/chat")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.TEXT_PLAIN)
                        .content("plain text"))
                .andExpect(status().isUnsupportedMediaType())
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_JSON))
                .andExpect(jsonPath("$.status").value(415))
                .andExpect(jsonPath("$.message").value("不支持的请求内容类型"));

        mockMvc.perform(get("/api/conversations/not-a-number/messages")
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isBadRequest())
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_JSON))
                .andExpect(jsonPath("$.status").value(400))
                .andExpect(jsonPath("$.message").value("请求参数格式错误"));
    }

    @Test
    @Order(8)
    void healthEndpointReturns200AndRealAiClientServiceDoesNotThrowNpeOnConnectFailure() throws Exception {
        when(aiClientService.health()).thenReturn(Map.of("status", "ok", "active_provider", "mock"));
        mockMvc.perform(get("/api/health"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("ok"))
                .andExpect(jsonPath("$.aiService.status").value("ok"));

        when(aiClientService.health()).thenReturn(Map.of("status", "unreachable", "error", "ConnectException"));
        mockMvc.perform(get("/api/health"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("ok"))
                .andExpect(jsonPath("$.aiService.status").value("unreachable"))
                .andExpect(jsonPath("$.aiService.error").value("ConnectException"));

        // 直接构造真实 AiClientService 实例指向本地未监听端口，验证 ConnectException.getMessage()==null 时不抛 NPE
        int unusedPort;
        try (ServerSocket socket = new ServerSocket(0)) {
            unusedPort = socket.getLocalPort();
        }
        JarvisProperties realProps = new JarvisProperties(
                "test-secret-key-with-more-than-32-characters-123456",
                3600000L,
                "http://127.0.0.1:" + unusedPort,
                "test-token"
        );
        AiClientService realAiClient = new AiClientService(realProps, objectMapper);
        Map<String, Object> realHealth = assertDoesNotThrow(realAiClient::health);
        assertEquals("unreachable", realHealth.get("status"));
        assertNotNull(realHealth.get("error"));
        assertFalse(String.valueOf(realHealth.get("error")).isBlank());
    }

    @Test
    @Order(9)
    void chatAndStreamChatMapAiExceptionsToSanitizedChineseResponses() throws Exception {
        String token = registerUserAndGetToken("chat_err_user", "Chat Err User");

        // 同步 /api/chat: ConnectException -> 503
        doThrow(new ConnectException()).when(aiClientService).chat(any());
        mockMvc.perform(post("/api/chat")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"message\":\"测试断连\"}"))
                .andExpect(status().isServiceUnavailable())
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_JSON))
                .andExpect(jsonPath("$.status").value(503))
                .andExpect(jsonPath("$.message").value("AI 服务连接失败，请确认 AI 服务已启动后重试"))
                .andExpect(jsonPath("$.path").value("/api/chat"));

        // 同步 /api/chat: HttpTimeoutException -> 503
        doThrow(new HttpTimeoutException("request timed out")).when(aiClientService).chat(any());
        mockMvc.perform(post("/api/chat")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"message\":\"测试超时\"}"))
                .andExpect(status().isServiceUnavailable())
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_JSON))
                .andExpect(jsonPath("$.status").value(503))
                .andExpect(jsonPath("$.message").value("AI 服务响应超时，请稍后重试"))
                .andExpect(jsonPath("$.path").value("/api/chat"));

        // 同步 /api/chat: IllegalStateException -> 502
        doThrow(new IllegalStateException("AI service returned HTTP 500: internal")).when(aiClientService).chat(any());
        mockMvc.perform(post("/api/chat")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"message\":\"测试502\"}"))
                .andExpect(status().isBadGateway())
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_JSON))
                .andExpect(jsonPath("$.status").value(502))
                .andExpect(jsonPath("$.message").value("AI 服务调用失败，请稍后重试"))
                .andExpect(jsonPath("$.path").value("/api/chat"));

        // 流式 /api/chat/stream: ConnectException -> event:error 中文断连提示
        doThrow(new ConnectException()).when(aiClientService).streamChat(any(), any());
        MvcResult connResult = mockMvc.perform(post("/api/chat/stream")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"message\":\"测试流断连\"}"))
                .andExpect(request().asyncStarted())
                .andReturn();
        connResult.getAsyncResult(5000);
        String connSse = mockMvc.perform(asyncDispatch(connResult))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
        assertTrue(connSse.contains("event:error"), "SSE 应包含 event:error: " + connSse);
        assertTrue(connSse.contains("AI 服务连接失败，请确认 AI 服务已启动后重试"), "SSE 应包含断连中文提示: " + connSse);

        // 流式 /api/chat/stream: HttpTimeoutException -> event:error 中文超时提示
        doThrow(new HttpTimeoutException("stream timeout")).when(aiClientService).streamChat(any(), any());
        MvcResult timeoutResult = mockMvc.perform(post("/api/chat/stream")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"message\":\"测试流超时\"}"))
                .andExpect(request().asyncStarted())
                .andReturn();
        timeoutResult.getAsyncResult(5000);
        String timeoutSse = mockMvc.perform(asyncDispatch(timeoutResult))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
        assertTrue(timeoutSse.contains("event:error"), "SSE 应包含 event:error: " + timeoutSse);
        assertTrue(timeoutSse.contains("AI 服务响应超时，请稍后重试"), "SSE 应包含超时中文提示: " + timeoutSse);

        // 防环与分支解析直接校验
        IllegalStateException wrappedUnknownHost = new IllegalStateException("outer", new UnknownHostException("ai-host"));
        assertEquals("AI 服务连接失败，请确认 AI 服务已启动后重试", AiErrorMessageResolver.resolveMessage(wrappedUnknownHost));
        assertEquals("AI 服务响应超时，请稍后重试", AiErrorMessageResolver.resolveMessage(new HttpConnectTimeoutException("connect timeout")));

        RuntimeException cycleA = new RuntimeException("cycleA");
        RuntimeException cycleB = new RuntimeException("cycleB", cycleA);
        cycleA.initCause(cycleB);
        assertEquals("AI 服务调用失败，请稍后重试", AiErrorMessageResolver.resolveMessage(cycleA));
    }
}
