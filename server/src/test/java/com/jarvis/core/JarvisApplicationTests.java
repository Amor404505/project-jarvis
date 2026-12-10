package com.jarvis.core;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.jarvis.core.dto.ApiDtos.AiChatResponse;
import com.jarvis.core.dto.ApiDtos.AiPendingConfirmation;
import com.jarvis.core.dto.ApiDtos.AiSideEffect;
import com.jarvis.core.dto.ApiDtos.AiToolCall;
import com.jarvis.core.service.AiClientService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import java.util.List;
import java.util.Map;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class JarvisApplicationTests {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @MockitoBean
    private AiClientService aiClientService;

    @Test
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
}
