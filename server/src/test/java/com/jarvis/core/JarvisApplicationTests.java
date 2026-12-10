package com.jarvis.core;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.jarvis.core.dto.ApiDtos.AiChatResponse;
import com.jarvis.core.dto.ApiDtos.AiPendingConfirmation;
import com.jarvis.core.dto.ApiDtos.AiSideEffect;
import com.jarvis.core.dto.ApiDtos.AiToolCall;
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

import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import java.util.function.BiConsumer;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.asyncDispatch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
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
        assertTrue(sseBody.contains("AI stream error"), "SSE 应包含 AI stream error: " + sseBody);
    }
}
