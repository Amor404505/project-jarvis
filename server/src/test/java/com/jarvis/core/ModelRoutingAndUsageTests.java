package com.jarvis.core;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.jarvis.core.dto.ApiDtos.AiChatResponse;
import com.jarvis.core.dto.ApiDtos.AiTokenUsage;
import com.jarvis.core.entity.AppUser;
import com.jarvis.core.entity.AuditLog;
import com.jarvis.core.entity.Conversation;
import com.jarvis.core.entity.ModelUsageLogEntity;
import com.jarvis.core.repository.AppUserRepository;
import com.jarvis.core.repository.AuditLogRepository;
import com.jarvis.core.repository.ModelRoutingPolicyRepository;
import com.jarvis.core.repository.ModelUsageLogRepository;
import com.jarvis.core.security.UserPrincipal;
import com.jarvis.core.service.AiClientService;
import com.jarvis.core.service.ChatService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.function.BiConsumer;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class ModelRoutingAndUsageTests {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private AppUserRepository appUserRepository;

    @Autowired
    private ModelRoutingPolicyRepository modelRoutingPolicyRepository;

    @Autowired
    private ModelUsageLogRepository modelUsageLogRepository;

    @Autowired
    private AuditLogRepository auditLogRepository;

    @Autowired
    private ChatService chatService;

    @MockitoBean
    private AiClientService aiClientService;

    @BeforeEach
    void cleanRoutingAndUsageTables() {
        modelUsageLogRepository.deleteAll();
        modelRoutingPolicyRepository.deleteAll();
        reset(aiClientService);
    }

    private AuthUser registerUser(String username, String role) throws Exception {
        String uniqueName = username + "_" + System.nanoTime();
        mockMvc.perform(post("/api/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"username\":\"" + uniqueName + "\",\"password\":\"secret123\",\"displayName\":\"" + uniqueName + "\"}"))
                .andExpect(status().isOk());

        AppUser user = appUserRepository.findByUsername(uniqueName).orElseThrow();
        if (!role.equals(user.getRole())) {
            user.setRole(role);
            user = appUserRepository.save(user);
        }

        String loginBody = mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"username\":\"" + uniqueName + "\",\"password\":\"secret123\"}"))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);

        JsonNode root = objectMapper.readTree(loginBody);
        return new AuthUser(user.getId(), uniqueName, root.get("token").asText());
    }

    private long createProvider(
            String token,
            String providerCode,
            String displayName,
            String modelName,
            String apiKey,
            boolean supportsTools,
            boolean enabled,
            boolean systemLevel
    ) throws Exception {
        String keyField = apiKey != null ? "\"" + apiKey + "\"" : "null";
        String body = mockMvc.perform(post("/api/models/providers")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "providerCode": "%s",
                                  "displayName": "%s",
                                  "baseUrl": "https://api.example.com/v1",
                                  "modelName": "%s",
                                  "apiKey": %s,
                                  "supportsTools": %s,
                                  "enabled": %s,
                                  "systemLevel": %s
                                }
                                """.formatted(providerCode, displayName, modelName, keyField, supportsTools, enabled, systemLevel)))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
        return objectMapper.readTree(body).get("id").asLong();
    }

    @Test
    void routingEndpointsEnforceAdminAuthAndValidations() throws Exception {
        AuthUser admin = registerUser("route_admin", "ADMIN");
        AuthUser member = registerUser("route_member", "MEMBER");

        // 未登录访问路由与用量接口均被 403 拦截
        mockMvc.perform(get("/api/models/routing")).andExpect(status().isForbidden());
        mockMvc.perform(put("/api/models/routing/coding")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{}"))
                .andExpect(status().isForbidden());
        mockMvc.perform(get("/api/models/usage")).andExpect(status().isForbidden());

        // 初始化默认视图：返回 5 个标准场景
        mockMvc.perform(get("/api/models/routing")
                        .header("Authorization", "Bearer " + member.token()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.standardScenes.length()").value(5))
                .andExpect(jsonPath("$.policies.length()").value(5))
                .andExpect(jsonPath("$.policies[0].sceneKey").value("chat_default"))
                .andExpect(jsonPath("$.policies[1].sceneKey").value("complex_reasoning"))
                .andExpect(jsonPath("$.policies[2].sceneKey").value("coding"))
                .andExpect(jsonPath("$.policies[3].sceneKey").value("planning"))
                .andExpect(jsonPath("$.policies[4].sceneKey").value("voice"));

        String rawPrimaryKey = "sk-route-primary-secret-1111";
        String rawFallbackKey = "sk-route-fallback-secret-2222";
        long primaryToolsId = createProvider(admin.token(), "deepseek", "DeepSeek Coder", "deepseek-chat", rawPrimaryKey, true, true, true);
        long fallbackToolsId = createProvider(admin.token(), "openai", "GPT Fallback", "gpt-4o-mini", rawFallbackKey, true, true, true);
        long noToolsId = createProvider(admin.token(), "ollama", "NoTools Model", "legacy-7b", null, false, true, true);
        long disabledId = createProvider(admin.token(), "openai_compat", "Disabled Model", "disabled-7b", null, true, false, true);

        // 普通 MEMBER 修改全局路由策略必须被 403 拦截
        mockMvc.perform(put("/api/models/routing/coding")
                        .header("Authorization", "Bearer " + member.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "primaryProviderId": %d,
                                  "fallbackProviderId": %d,
                                  "requireTools": true,
                                  "maxRetries": 1,
                                  "enabled": true
                                }
                                """.formatted(primaryToolsId, fallbackToolsId)))
                .andExpect(status().isForbidden());

        // 校验 primary == fallback 返回 400
        mockMvc.perform(put("/api/models/routing/coding")
                        .header("Authorization", "Bearer " + admin.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "primaryProviderId": %d,
                                  "fallbackProviderId": %d
                                }
                                """.formatted(primaryToolsId, primaryToolsId)))
                .andExpect(status().isBadRequest());

        // 校验不存在或禁用的模型配置返回 400
        mockMvc.perform(put("/api/models/routing/coding")
                        .header("Authorization", "Bearer " + admin.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"primaryProviderId\":999999}"))
                .andExpect(status().isBadRequest());

        mockMvc.perform(put("/api/models/routing/coding")
                        .header("Authorization", "Bearer " + admin.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"primaryProviderId\":" + disabledId + "}"))
                .andExpect(status().isBadRequest());

        // 校验 requireTools=true 绑定不支持工具的模型返回 400 中文说明
        String noToolsErr = mockMvc.perform(put("/api/models/routing/planning")
                        .header("Authorization", "Bearer " + admin.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "primaryProviderId": %d,
                                  "fallbackProviderId": %d,
                                  "requireTools": true,
                                  "maxRetries": 1
                                }
                                """.formatted(noToolsId, fallbackToolsId)))
                .andExpect(status().isBadRequest())
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
        assertTrue(noToolsErr.contains("工具"), "应返回工具能力不兼容的中文提示: " + noToolsErr);

        mockMvc.perform(put("/api/models/routing/planning")
                        .header("Authorization", "Bearer " + admin.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "primaryProviderId": %d,
                                  "fallbackProviderId": %d,
                                  "requireTools": true,
                                  "maxRetries": 1
                                }
                                """.formatted(primaryToolsId, noToolsId)))
                .andExpect(status().isBadRequest());

        // 校验 maxRetries > 2 或 < 0 返回 400
        mockMvc.perform(put("/api/models/routing/coding")
                        .header("Authorization", "Bearer " + admin.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "primaryProviderId": %d,
                                  "maxRetries": 3
                                }
                                """.formatted(primaryToolsId)))
                .andExpect(status().isBadRequest());

        mockMvc.perform(put("/api/models/routing/coding")
                        .header("Authorization", "Bearer " + admin.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "primaryProviderId": %d,
                                  "maxRetries": -1
                                }
                                """.formatted(primaryToolsId)))
                .andExpect(status().isBadRequest());

        // ADMIN 合法配置返回完整主备脱敏视图且记录审计日志 MODEL_ROUTING_UPDATE
        String putBody = mockMvc.perform(put("/api/models/routing/coding")
                        .header("Authorization", "Bearer " + admin.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "description": "编程与代码审查专用路由",
                                  "primaryProviderId": %d,
                                  "fallbackProviderId": %d,
                                  "requireTools": true,
                                  "maxRetries": 2,
                                  "enabled": true
                                }
                                """.formatted(primaryToolsId, fallbackToolsId)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.sceneKey").value("coding"))
                .andExpect(jsonPath("$.description").value("编程与代码审查专用路由"))
                .andExpect(jsonPath("$.primaryProviderId").value(primaryToolsId))
                .andExpect(jsonPath("$.fallbackProviderId").value(fallbackToolsId))
                .andExpect(jsonPath("$.primaryProvider.modelName").value("deepseek-chat"))
                .andExpect(jsonPath("$.primaryProvider.apiKeyMask").value("sk-****1111"))
                .andExpect(jsonPath("$.fallbackProvider.modelName").value("gpt-4o-mini"))
                .andExpect(jsonPath("$.fallbackProvider.apiKeyMask").value("sk-****2222"))
                .andExpect(jsonPath("$.requireTools").value(true))
                .andExpect(jsonPath("$.maxRetries").value(2))
                .andExpect(jsonPath("$.enabled").value(true))
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);

        assertFalse(putBody.contains(rawPrimaryKey));
        assertFalse(putBody.contains(rawFallbackKey));
        assertFalse(putBody.contains("apiKeyEncrypted"));

        String getBody = mockMvc.perform(get("/api/models/routing")
                        .header("Authorization", "Bearer " + member.token()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.policies[2].sceneKey").value("coding"))
                .andExpect(jsonPath("$.policies[2].primaryProvider.displayName").value("DeepSeek Coder"))
                .andExpect(jsonPath("$.policies[2].fallbackProvider.displayName").value("GPT Fallback"))
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
        assertFalse(getBody.contains(rawPrimaryKey));
        assertFalse(getBody.contains(rawFallbackKey));

        List<AuditLog> logs = auditLogRepository.findTop50ByUserIdOrderByCreatedAtDesc(admin.id());
        assertTrue(logs.stream().anyMatch(l -> "MODEL_ROUTING_UPDATE".equals(l.getAction()) && l.getDetail().contains("coding")));
    }

    @Test
    @SuppressWarnings("unchecked")
    void chatServiceResolvesSceneRoutingWithVisibilityIsolationAndLogsUsage() throws Exception {
        AuthUser admin = registerUser("usage_admin", "ADMIN");
        AuthUser member = registerUser("usage_member", "MEMBER");

        String sysPrimaryKey = "sk-sys-primary-key-3333";
        String sysFallbackKey = "sk-sys-fallback-key-4444";
        String adminPrivateKey = "sk-admin-private-key-5555";

        long sysPrimaryId = createProvider(admin.token(), "deepseek", "Sys Primary", "deepseek-chat", sysPrimaryKey, true, true, true);
        long sysFallbackId = createProvider(admin.token(), "openai", "Sys Fallback", "gpt-4o-mini", sysFallbackKey, true, true, true);
        long adminPrivateId = createProvider(admin.token(), "openai_compat", "Admin Private", "private-72b", adminPrivateKey, true, true, false);
        long memberPinnedId = createProvider(member.token(), "ollama", "Member Pinned", "qwen2.5:32b", null, true, true, false);

        // 1) 为 coding 场景绑定系统级主备模型
        mockMvc.perform(put("/api/models/routing/coding")
                        .header("Authorization", "Bearer " + admin.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "primaryProviderId": %d,
                                  "fallbackProviderId": %d,
                                  "requireTools": true,
                                  "maxRetries": 1,
                                  "enabled": true
                                }
                                """.formatted(sysPrimaryId, sysFallbackId)))
                .andExpect(status().isOk());

        // 2) 为 complex_reasoning 场景绑定系统级主模型 + ADMIN 私有备用模型（测试 MEMBER 不可见备用模型时不注入）
        mockMvc.perform(put("/api/models/routing/complex_reasoning")
                        .header("Authorization", "Bearer " + admin.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "primaryProviderId": %d,
                                  "fallbackProviderId": %d,
                                  "requireTools": true,
                                  "maxRetries": 1,
                                  "enabled": true
                                }
                                """.formatted(sysPrimaryId, adminPrivateId)))
                .andExpect(status().isOk());

        // 同步对话命中 coding 场景并记录 usage
        when(aiClientService.chat(any())).thenReturn(new AiChatResponse(
                "代码已生成",
                "deepseek",
                "deepseek-chat",
                List.of(),
                List.of(),
                List.of(),
                new AiTokenUsage(120, 80, 200),
                null,
                350
        ));

        mockMvc.perform(post("/api/chat")
                        .header("Authorization", "Bearer " + member.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"message\":\"写一段快速排序\",\"sceneKey\":\"coding\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.reply").value("代码已生成"));

        ArgumentCaptor<Map<String, Object>> codingCaptor = ArgumentCaptor.forClass(Map.class);
        verify(aiClientService).chat(codingCaptor.capture());
        Map<String, Object> codingPayload = codingCaptor.getValue();
        assertEquals("coding", codingPayload.get("scene_key"));
        assertEquals(Boolean.TRUE, codingPayload.get("require_tools"));
        assertTrue(String.valueOf(codingPayload.get("route_reason")).contains("coding"));
        Map<String, Object> injectedPrimary = (Map<String, Object>) codingPayload.get("provider_config");
        Map<String, Object> injectedFallback = (Map<String, Object>) codingPayload.get("fallback_provider_config");
        assertNotNull(injectedPrimary);
        assertNotNull(injectedFallback);
        assertEquals(sysPrimaryId, ((Number) injectedPrimary.get("id")).longValue());
        assertEquals(sysPrimaryKey, injectedPrimary.get("api_key"));
        assertEquals(sysFallbackId, ((Number) injectedFallback.get("id")).longValue());
        assertEquals(sysFallbackKey, injectedFallback.get("api_key"));

        // complex_reasoning 对 MEMBER：ADMIN 私有 fallback 不可见，不得注入 fallback_provider_config
        reset(aiClientService);
        when(aiClientService.chat(any())).thenReturn(new AiChatResponse(
                "推理结果",
                "deepseek",
                "deepseek-chat",
                List.of(),
                List.of(),
                List.of(),
                new AiTokenUsage(30, 20, 50),
                null,
                100
        ));
        mockMvc.perform(post("/api/chat")
                        .header("Authorization", "Bearer " + member.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"message\":\"深度分析\",\"sceneKey\":\"complex_reasoning\"}"))
                .andExpect(status().isOk());

        ArgumentCaptor<Map<String, Object>> reasoningCaptor = ArgumentCaptor.forClass(Map.class);
        verify(aiClientService).chat(reasoningCaptor.capture());
        assertEquals("complex_reasoning", reasoningCaptor.getValue().get("scene_key"));
        assertNotNull(reasoningCaptor.getValue().get("provider_config"));
        assertNull(reasoningCaptor.getValue().get("fallback_provider_config"), "不可见的私有备用模型不得注入");

        // 优先级验证：providerConfigId > sceneKey，且显式 provider=mock 跳过全部注入
        reset(aiClientService);
        when(aiClientService.chat(any())).thenReturn(new AiChatResponse(
                "pinned reply", "ollama", "qwen2.5:32b", List.of(), List.of(), List.of(),
                new AiTokenUsage(10, 5, 15), null, 40
        ));
        mockMvc.perform(post("/api/chat")
                        .header("Authorization", "Bearer " + member.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"message\":\"用我的本地模型\",\"providerConfigId\":" + memberPinnedId + ",\"sceneKey\":\"coding\"}"))
                .andExpect(status().isOk());

        ArgumentCaptor<Map<String, Object>> pinnedCaptor = ArgumentCaptor.forClass(Map.class);
        verify(aiClientService).chat(pinnedCaptor.capture());
        assertEquals(memberPinnedId, ((Number) ((Map<String, Object>) pinnedCaptor.getValue().get("provider_config")).get("id")).longValue());
        assertNull(pinnedCaptor.getValue().get("fallback_provider_config"));

        reset(aiClientService);
        when(aiClientService.chat(any())).thenReturn(new AiChatResponse(
                "mock reply", "mock", "jarvis-mock-v1", List.of(), List.of(), List.of()
        ));
        mockMvc.perform(post("/api/chat")
                        .header("Authorization", "Bearer " + member.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"message\":\"强制mock\",\"provider\":\"mock\",\"sceneKey\":\"coding\"}"))
                .andExpect(status().isOk());

        ArgumentCaptor<Map<String, Object>> mockCaptor = ArgumentCaptor.forClass(Map.class);
        verify(aiClientService).chat(mockCaptor.capture());
        assertNull(mockCaptor.getValue().get("provider_config"));
        assertNull(mockCaptor.getValue().get("fallback_provider_config"));

        // 同步失败分支：仍持久化失败记录且脱敏不含密钥
        reset(aiClientService);
        when(aiClientService.chat(any())).thenThrow(new IllegalStateException("AI returned 500 with " + sysPrimaryKey));
        mockMvc.perform(post("/api/chat")
                        .header("Authorization", "Bearer " + member.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"message\":\"触发同步异常\",\"sceneKey\":\"coding\"}"))
                .andExpect(status().isBadGateway());

        // 流式 SSE 成功与失败均记录 usage log
        reset(aiClientService);
        when(aiClientService.streamChat(any(), any())).thenAnswer(inv -> {
            BiConsumer<String, String> cb = inv.getArgument(1);
            cb.accept("token", "{\"content\":\"流\"}");
            return new AiChatResponse(
                    "流式完成", "deepseek", "deepseek-chat", List.of(), List.of(), List.of(),
                    new AiTokenUsage(40, 60, 100), null, 200
            );
        });
        MvcResult streamOk = mockMvc.perform(post("/api/chat/stream")
                        .header("Authorization", "Bearer " + member.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"message\":\"流式测试\",\"sceneKey\":\"coding\"}"))
                .andExpect(request().asyncStarted())
                .andReturn();
        streamOk.getAsyncResult(5000);
        mockMvc.perform(asyncDispatch(streamOk)).andExpect(status().isOk());

        reset(aiClientService);
        when(aiClientService.streamChat(any(), any())).thenThrow(new IllegalStateException("stream broken " + sysPrimaryKey));
        MvcResult streamErr = mockMvc.perform(post("/api/chat/stream")
                        .header("Authorization", "Bearer " + member.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"message\":\"流式异常\",\"sceneKey\":\"coding\"}"))
                .andExpect(request().asyncStarted())
                .andReturn();
        streamErr.getAsyncResult(5000);
        mockMvc.perform(asyncDispatch(streamErr)).andExpect(status().isOk());

        // 语音回合 finalizeVoiceTurn 记录 sceneKey=voice
        UserPrincipal memberPrincipal = new UserPrincipal(member.id(), member.username(), "MEMBER");
        Conversation voiceConv = chatService.persistVoiceUserTurn(memberPrincipal, null, "语音查询天气");
        chatService.finalizeVoiceTurn(
                memberPrincipal,
                voiceConv.getId(),
                new AiChatResponse(
                        "今天晴天", "mock", "jarvis-voice-mock", List.of(), List.of(), List.of(),
                        new AiTokenUsage(15, 25, 40), "语音场景默认", 85
                )
        );

        // ADMIN 自己也发一次对话，验证 /api/models/usage 严格跨用户隔离
        reset(aiClientService);
        when(aiClientService.chat(any())).thenReturn(new AiChatResponse(
                "admin reply", "openai", "gpt-4o-mini", List.of(), List.of(), List.of(),
                new AiTokenUsage(500, 500, 1000), null, 120
        ));
        mockMvc.perform(post("/api/chat")
                        .header("Authorization", "Bearer " + admin.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"message\":\"管理员统计隔离检查\",\"provider\":\"openai\"}"))
                .andExpect(status().isOk());

        // MEMBER 查询自己的 /api/models/usage：7 条记录（5 成功 + 2 失败），totalTokens = 200+50+15+0+0+100+0+40 = 405
        String memberUsageBody = mockMvc.perform(get("/api/models/usage")
                        .header("Authorization", "Bearer " + member.token()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalRequests").value(8))
                .andExpect(jsonPath("$.successRequests").value(6))
                .andExpect(jsonPath("$.totalPromptTokens").value(215))
                .andExpect(jsonPath("$.totalCompletionTokens").value(190))
                .andExpect(jsonPath("$.totalTokens").value(405))
                .andExpect(jsonPath("$.byModel.length()").value(4))
                .andExpect(jsonPath("$.recentLogs.length()").value(8))
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);

        assertFalse(memberUsageBody.contains(sysPrimaryKey));
        assertFalse(memberUsageBody.contains(sysFallbackKey));
        assertFalse(memberUsageBody.contains(adminPrivateKey));
        assertFalse(memberUsageBody.contains("管理员统计隔离检查"));

        // ADMIN 查询自己的 /api/models/usage：仅 1 条自己的记录
        mockMvc.perform(get("/api/models/usage")
                        .header("Authorization", "Bearer " + admin.token()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalRequests").value(1))
                .andExpect(jsonPath("$.successRequests").value(1))
                .andExpect(jsonPath("$.totalTokens").value(1000))
                .andExpect(jsonPath("$.recentLogs.length()").value(1));
    }

    @Test
    void usageEndpointLimitsRecentLogsTo50WhileKeepingFullTotals() throws Exception {
        AuthUser user = registerUser("usage_bulk", "MEMBER");

        List<ModelUsageLogEntity> batch = new ArrayList<>();
        for (int i = 0; i < 55; i++) {
            ModelUsageLogEntity log = new ModelUsageLogEntity();
            log.setUserId(user.id());
            log.setSceneKey("chat_default");
            log.setProviderCode("deepseek");
            log.setModelName("deepseek-chat");
            log.setRouteReason("bulk-test-" + i);
            log.setPromptTokens(10);
            log.setCompletionTokens(5);
            log.setTotalTokens(15);
            log.setLatencyMs(50);
            log.setSuccess(i % 5 != 0);
            if (i % 5 == 0) {
                log.setErrorMessage("x".repeat(255));
            }
            batch.add(log);
        }
        modelUsageLogRepository.saveAll(batch);

        mockMvc.perform(get("/api/models/usage")
                        .header("Authorization", "Bearer " + user.token()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalRequests").value(55))
                .andExpect(jsonPath("$.successRequests").value(44))
                .andExpect(jsonPath("$.totalPromptTokens").value(550))
                .andExpect(jsonPath("$.totalCompletionTokens").value(275))
                .andExpect(jsonPath("$.totalTokens").value(825))
                .andExpect(jsonPath("$.recentLogs.length()").value(50));
    }

    @Test
    @SuppressWarnings("unchecked")
    void voiceRouteInjectionFallbackFlagAndErrorLoggingWork() throws Exception {
        AuthUser admin = registerUser("voice_admin", "ADMIN");
        AuthUser member = registerUser("voice_member", "MEMBER");

        String primaryKey = "sk-voice-primary-secret-999";
        String fallbackKey = "sk-voice-fallback-secret-888";
        long primaryId = createProvider(admin.token(), "openai", "Voice Primary", "gpt-4o-mini", primaryKey, true, true, true);
        long fallbackId = createProvider(admin.token(), "deepseek", "Voice Fallback", "deepseek-chat", fallbackKey, true, true, true);

        mockMvc.perform(put("/api/models/routing/voice")
                        .header("Authorization", "Bearer " + admin.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "primaryProviderId": %d,
                                  "fallbackProviderId": %d,
                                  "requireTools": true,
                                  "maxRetries": 2,
                                  "enabled": true
                                }
                                """.formatted(primaryId, fallbackId)))
                .andExpect(status().isOk());

        UserPrincipal memberPrincipal = new UserPrincipal(member.id(), member.username(), "MEMBER");
        ChatService.PreparedVoiceContext voiceCtx = chatService.loadVoiceContext(memberPrincipal, null, null);
        Map<String, Object> routeParams = voiceCtx.routeParams();
        assertEquals("voice", routeParams.get("scene_key"));
        assertEquals(2, routeParams.get("max_retries"));
        assertEquals(Boolean.TRUE, routeParams.get("require_tools"));
        Map<String, Object> injectedPrimary = (Map<String, Object>) routeParams.get("provider_config");
        Map<String, Object> injectedFallback = (Map<String, Object>) routeParams.get("fallback_provider_config");
        assertNotNull(injectedPrimary);
        assertNotNull(injectedFallback);
        assertEquals(primaryId, ((Number) injectedPrimary.get("id")).longValue());
        assertEquals(fallbackId, ((Number) injectedFallback.get("id")).longValue());

        // Verify fallback_used=true propagates into usage log routeReason, and voice error logs scrub secrets
        when(aiClientService.chat(any())).thenReturn(new AiChatResponse(
                "fallback ok", "deepseek", "deepseek-chat", List.of(), List.of(), List.of(),
                new AiTokenUsage(10, 12, 22), "命中场景路由[voice] 主模型=openai/gpt-4o-mini", 95, true
        ));
        mockMvc.perform(post("/api/chat")
                        .header("Authorization", "Bearer " + member.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"message\":\"语音转文字回退测试\",\"sceneKey\":\"voice\"}"))
                .andExpect(status().isOk());

        chatService.recordVoiceErrorUsage(memberPrincipal, null, routeParams, "上游异常 key=" + primaryKey);

        String usageBody = mockMvc.perform(get("/api/models/usage")
                        .header("Authorization", "Bearer " + member.token()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalRequests").value(2))
                .andExpect(jsonPath("$.successRequests").value(1))
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);

        assertTrue(usageBody.contains("降级"));
        assertFalse(usageBody.contains(primaryKey));
        assertFalse(usageBody.contains(fallbackKey));
    }

    private record AuthUser(Long id, String username, String token) {}
}
