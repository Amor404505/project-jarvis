package com.jarvis.core;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.jarvis.core.config.JarvisProperties;
import com.jarvis.core.dto.ApiDtos.AiChatResponse;
import com.jarvis.core.entity.ModelProviderEntity;
import com.jarvis.core.entity.ModelRoutingPolicyEntity;
import com.jarvis.core.repository.ModelProviderRepository;
import com.jarvis.core.repository.ModelRoutingPolicyRepository;
import com.jarvis.core.service.AiClientService;
import com.jarvis.core.service.ApiKeyCryptoService;
import org.junit.jupiter.api.MethodOrderer;
import org.junit.jupiter.api.Order;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestMethodOrder;
import org.mockito.ArgumentCaptor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.web.server.ResponseStatusException;

import java.net.ServerSocket;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@TestMethodOrder(MethodOrderer.OrderAnnotation.class)
class ModelManagementTests {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private ApiKeyCryptoService apiKeyCryptoService;

    @Autowired
    private ModelProviderRepository modelProviderRepository;

    @Autowired
    private ModelRoutingPolicyRepository modelRoutingPolicyRepository;

    @MockitoBean
    private AiClientService aiClientService;

    private String registerAndLogin(String username, String displayName) throws Exception {
        String body = mockMvc.perform(post("/api/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"username\":\"" + username + "\",\"password\":\"secret123\",\"displayName\":\"" + displayName + "\"}"))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
        return objectMapper.readTree(body).get("token").asText();
    }

    private void assertNoRawSecretInJson(String jsonBody, String rawSecret) {
        assertFalse(jsonBody.contains(rawSecret), "响应绝不能包含明文 API Key");
        assertFalse(jsonBody.contains("apiKeyEncrypted"), "响应绝不能包含加密密文字段");
        assertFalse(jsonBody.contains("\"apiKey\""), "响应绝不能包含 apiKey 字段");
    }

    @Test
    @Order(1)
    void cryptoServiceEncryptDecryptMaskAndKeyGuard() {
        String rawKey = "sk-1234567890abcd";
        String enc1 = apiKeyCryptoService.encrypt(rawKey);
        String enc2 = apiKeyCryptoService.encrypt(rawKey);

        assertNotNull(enc1);
        assertTrue(enc1.startsWith("v1:"));
        assertNotEquals(enc1, enc2, "每次 AES-GCM 加密应使用随机 IV");
        assertEquals(rawKey, apiKeyCryptoService.decrypt(enc1));
        assertEquals(rawKey, apiKeyCryptoService.decrypt(enc2));

        assertNull(apiKeyCryptoService.encrypt(null));
        assertNull(apiKeyCryptoService.encrypt("   "));
        assertNull(apiKeyCryptoService.decrypt(null));

        assertEquals("sk-****abcd", apiKeyCryptoService.mask("sk-1234567890abcd"));
        assertEquals("****", apiKeyCryptoService.mask("12345678"));
        assertEquals("****", apiKeyCryptoService.mask("short"));
        assertEquals("", apiKeyCryptoService.mask(""));
        assertEquals("", apiKeyCryptoService.mask(null));

        // 测试从非默认 jwtSecret 派生加密密钥
        ApiKeyCryptoService derivedService = new ApiKeyCryptoService(new JarvisProperties(
                "custom-non-default-jwt-secret-key-at-least-32-chars",
                3600000L,
                "http://127.0.0.1:8001",
                "tok",
                null,
                ""
        ));
        String derivedEnc = derivedService.encrypt(rawKey);
        assertEquals(rawKey, derivedService.decrypt(derivedEnc));

        // 测试密钥不同无法解密
        ResponseStatusException wrongKeyEx = assertThrows(
                ResponseStatusException.class,
                () -> apiKeyCryptoService.decrypt(derivedEnc)
        );
        assertEquals(HttpStatus.INTERNAL_SERVER_ERROR, wrongKeyEx.getStatusCode());

        // 测试未配置 SECRET_ENCRYPTION_KEY 且使用开发默认 JWT_SECRET 时，拒绝加密非空 API Key
        ApiKeyCryptoService unconfiguredService = new ApiKeyCryptoService(new JarvisProperties(
                "dev-fallback-secret-key-please-override-in-dot-env-32chars",
                3600000L,
                "http://127.0.0.1:8001",
                "tok",
                null,
                ""
        ));
        ResponseStatusException guardEx = assertThrows(
                ResponseStatusException.class,
                () -> unconfiguredService.encrypt(rawKey)
        );
        assertEquals(HttpStatus.BAD_REQUEST, guardEx.getStatusCode());
        assertTrue(guardEx.getReason() != null && guardEx.getReason().contains("SECRET_ENCRYPTION_KEY"));
        // 空密钥（如 ollama/mock）允许跳过加密
        assertNull(unconfiguredService.encrypt(null));
        assertNull(unconfiguredService.encrypt(""));
    }

    @Test
    @Order(2)
    void unauthenticatedRequestsAreRejectedWith403() throws Exception {
        mockMvc.perform(get("/api/models/providers")).andExpect(status().isForbidden());
        mockMvc.perform(post("/api/models/providers")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"providerCode\":\"ollama\",\"displayName\":\"Local\",\"baseUrl\":\"http://127.0.0.1:11434\",\"modelName\":\"qwen2.5\"}"))
                .andExpect(status().isForbidden());
        mockMvc.perform(put("/api/models/providers/1")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"displayName\":\"X\"}"))
                .andExpect(status().isForbidden());
        mockMvc.perform(patch("/api/models/providers/1/toggle")).andExpect(status().isForbidden());
        mockMvc.perform(post("/api/models/providers/1/default")).andExpect(status().isForbidden());
        mockMvc.perform(delete("/api/models/providers/1")).andExpect(status().isForbidden());
        mockMvc.perform(post("/api/models/providers/1/test")).andExpect(status().isForbidden());
    }

    @Test
    @Order(3)
    void crudToggleDefaultUniquenessAndRoutingCleanupFlow() throws Exception {
        String adminToken = registerAndLogin("model_admin", "Model Admin");
        when(aiClientService.listProviders()).thenReturn(List.of(
                Map.of("name", "mock", "model", "jarvis-mock-v1", "configured", true, "active_by_default", true)
        ));

        String rawKey1 = "sk-deepseek-secret-99887766";
        String createBody1 = mockMvc.perform(post("/api/models/providers")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "providerCode": "deepseek",
                                  "displayName": "DeepSeek Chat",
                                  "baseUrl": "https://api.deepseek.com/v1",
                                  "modelName": "deepseek-chat",
                                  "apiKey": "%s",
                                  "temperature": 0.6,
                                  "maxTokens": 4096,
                                  "isDefault": true,
                                  "priority": 10
                                }
                                """.formatted(rawKey1)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.providerCode").value("deepseek"))
                .andExpect(jsonPath("$.hasApiKey").value(true))
                .andExpect(jsonPath("$.apiKeyMask").value("sk-****7766"))
                .andExpect(jsonPath("$.isDefault").value(true))
                .andExpect(jsonPath("$.enabled").value(true))
                .andExpect(jsonPath("$.lastCheckStatus").value("UNKNOWN"))
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
        assertNoRawSecretInJson(createBody1, rawKey1);
        long id1 = objectMapper.readTree(createBody1).get("id").asLong();

        // 验证数据库存储为加密密文而非明文
        ModelProviderEntity saved1 = modelProviderRepository.findById(id1).orElseThrow();
        assertNotNull(saved1.getApiKeyEncrypted());
        assertTrue(saved1.getApiKeyEncrypted().startsWith("v1:"));
        assertNotEquals(rawKey1, saved1.getApiKeyEncrypted());
        assertEquals(rawKey1, apiKeyCryptoService.decrypt(saved1.getApiKeyEncrypted()));

        // 创建无 Key 的本地 Ollama 模型
        String createBody2 = mockMvc.perform(post("/api/models/providers")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "providerCode": "ollama",
                                  "displayName": "Local Ollama",
                                  "baseUrl": "http://127.0.0.1:11434/v1",
                                  "modelName": "qwen2.5:14b",
                                  "supportsVision": true,
                                  "priority": 20
                                }
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.hasApiKey").value(false))
                .andExpect(jsonPath("$.apiKeyMask").value(""))
                .andExpect(jsonPath("$.isDefault").value(false))
                .andExpect(jsonPath("$.supportsVision").value(true))
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
        long id2 = objectMapper.readTree(createBody2).get("id").asLong();

        // GET /api/models/providers 返回列表与 envProviders 且不含明文 Key
        String listBody = mockMvc.perform(get("/api/models/providers")
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.providers.length()").value(2))
                .andExpect(jsonPath("$.envProviders[0].name").value("mock"))
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
        assertNoRawSecretInJson(listBody, rawKey1);

        // PUT 修改 id1 但 apiKey 为 null，应保留原密钥与脱敏串
        String updateBody = mockMvc.perform(put("/api/models/providers/" + id1)
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "displayName": "DeepSeek Chat V3",
                                  "apiKey": null,
                                  "temperature": 0.5
                                }
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.displayName").value("DeepSeek Chat V3"))
                .andExpect(jsonPath("$.hasApiKey").value(true))
                .andExpect(jsonPath("$.apiKeyMask").value("sk-****7766"))
                .andExpect(jsonPath("$.isDefault").value(true))
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
        assertNoRawSecretInJson(updateBody, rawKey1);
        assertEquals(rawKey1, apiKeyCryptoService.decrypt(modelProviderRepository.findById(id1).orElseThrow().getApiKeyEncrypted()));

        // 将 id2 设为默认，应自动取消 id1 的默认状态（同作用域唯一默认）
        mockMvc.perform(post("/api/models/providers/" + id2 + "/default")
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.isDefault").value(true));

        assertFalse(modelProviderRepository.findById(id1).orElseThrow().isDefault());
        assertTrue(modelProviderRepository.findById(id2).orElseThrow().isDefault());

        // 禁用 id2（应同时取消 default），且禁用状态下不可设为默认
        mockMvc.perform(patch("/api/models/providers/" + id2 + "/toggle")
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.enabled").value(false))
                .andExpect(jsonPath("$.isDefault").value(false));

        mockMvc.perform(post("/api/models/providers/" + id2 + "/default")
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isBadRequest());

        // 重新启用 id2
        mockMvc.perform(patch("/api/models/providers/" + id2 + "/toggle")
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.enabled").value(true));

        // 绑定路由策略引用，验证删除模型时自动置空 primary_provider_id / fallback_provider_id
        ModelRoutingPolicyEntity policy = new ModelRoutingPolicyEntity();
        policy.setSceneKey("chat_default_test");
        policy.setDescription("测试路由");
        policy.setPrimaryProviderId(id1);
        policy.setFallbackProviderId(id2);
        policy = modelRoutingPolicyRepository.save(policy);

        mockMvc.perform(delete("/api/models/providers/" + id1)
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("deleted"));

        ModelRoutingPolicyEntity afterDelete1 = modelRoutingPolicyRepository.findById(policy.getId()).orElseThrow();
        assertNull(afterDelete1.getPrimaryProviderId());
        assertEquals(id2, afterDelete1.getFallbackProviderId());

        mockMvc.perform(delete("/api/models/providers/" + id2)
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isOk());

        ModelRoutingPolicyEntity afterDelete2 = modelRoutingPolicyRepository.findById(policy.getId()).orElseThrow();
        assertNull(afterDelete2.getFallbackProviderId());
    }

    @Test
    @Order(4)
    void crossUserIsolationAndSystemLevelAuthorizationAreEnforced() throws Exception {
        String userAToken = registerAndLogin("iso_user_a", "User A");
        String userBToken = registerAndLogin("iso_user_b", "User B");

        String rawKeyA = "sk-user-a-private-key-1234";
        String bodyA = mockMvc.perform(post("/api/models/providers")
                        .header("Authorization", "Bearer " + userAToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "providerCode": "openai",
                                  "displayName": "User A Private GPT",
                                  "baseUrl": "https://api.openai.com/v1",
                                  "modelName": "gpt-4o-mini",
                                  "apiKey": "%s"
                                }
                                """.formatted(rawKeyA)))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
        long idA = objectMapper.readTree(bodyA).get("id").asLong();

        // User B 看不到 User A 的私有模型
        String listB = mockMvc.perform(get("/api/models/providers")
                        .header("Authorization", "Bearer " + userBToken))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
        JsonNode providersB = objectMapper.readTree(listB).get("providers");
        for (JsonNode node : providersB) {
            assertNotEquals(idA, node.get("id").asLong());
        }

        // User B 修改 / 开关 / 设默认 / 删除 / 测活 User A 模型均被拦截返回 403
        mockMvc.perform(put("/api/models/providers/" + idA)
                        .header("Authorization", "Bearer " + userBToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"displayName\":\"Hacked\"}"))
                .andExpect(status().isForbidden());

        mockMvc.perform(patch("/api/models/providers/" + idA + "/toggle")
                        .header("Authorization", "Bearer " + userBToken))
                .andExpect(status().isForbidden());

        mockMvc.perform(post("/api/models/providers/" + idA + "/default")
                        .header("Authorization", "Bearer " + userBToken))
                .andExpect(status().isForbidden());

        mockMvc.perform(delete("/api/models/providers/" + idA)
                        .header("Authorization", "Bearer " + userBToken))
                .andExpect(status().isForbidden());

        mockMvc.perform(post("/api/models/providers/" + idA + "/test")
                        .header("Authorization", "Bearer " + userBToken))
                .andExpect(status().isForbidden());

        // 普通 MEMBER 用户不可创建系统级模型配置
        mockMvc.perform(post("/api/models/providers")
                        .header("Authorization", "Bearer " + userBToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "providerCode": "mock",
                                  "displayName": "System Mock",
                                  "baseUrl": "http://127.0.0.1:8001",
                                  "modelName": "jarvis-mock-v1",
                                  "systemLevel": true
                                }
                                """))
                .andExpect(status().isForbidden());
    }

    @Test
    @Order(5)
    void testModelProviderUpdatesHealthStatusAndNeverExposesApiKey() throws Exception {
        String token = registerAndLogin("test_probe_user", "Probe User");
        String rawKey = "sk-probe-secret-key-5678";

        String created = mockMvc.perform(post("/api/models/providers")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "providerCode": "openai_compat",
                                  "displayName": "Compat Provider",
                                  "baseUrl": "https://compat.example.com/v1",
                                  "modelName": "compat-7b",
                                  "apiKey": "%s"
                                }
                                """.formatted(rawKey)))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
        long id = objectMapper.readTree(created).get("id").asLong();

        // 测活成功分支
        when(aiClientService.testModelProvider(any())).thenReturn(Map.of(
                "healthy", true,
                "status", "HEALTHY",
                "message", "模型连通正常",
                "latency_ms", 128
        ));

        String okResp = mockMvc.perform(post("/api/models/providers/" + id + "/test")
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.healthy").value(true))
                .andExpect(jsonPath("$.status").value("HEALTHY"))
                .andExpect(jsonPath("$.latencyMs").value(128))
                .andExpect(jsonPath("$.provider.lastCheckStatus").value("HEALTHY"))
                .andExpect(jsonPath("$.provider.lastCheckMessage").value("模型连通正常"))
                .andExpect(jsonPath("$.provider.apiKeyMask").value("sk-****5678"))
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
        assertNoRawSecretInJson(okResp, rawKey);

        @SuppressWarnings("unchecked")
        ArgumentCaptor<Map<String, Object>> payloadCaptor = ArgumentCaptor.forClass(Map.class);
        verify(aiClientService).testModelProvider(payloadCaptor.capture());
        assertEquals(rawKey, payloadCaptor.getValue().get("api_key"));
        assertEquals("openai_compat", payloadCaptor.getValue().get("provider_code"));

        // 测活失败返回 Map 分支（即使上游消息意外含密钥也会被脱敏）
        reset(aiClientService);
        when(aiClientService.testModelProvider(any())).thenReturn(Map.of(
                "healthy", false,
                "status", "UNREACHABLE",
                "message", "upstream rejected key " + rawKey
        ));

        String failResp = mockMvc.perform(post("/api/models/providers/" + id + "/test")
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.healthy").value(false))
                .andExpect(jsonPath("$.status").value("UNREACHABLE"))
                .andExpect(jsonPath("$.provider.lastCheckStatus").value("UNREACHABLE"))
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
        assertNoRawSecretInJson(failResp, rawKey);

        // 测活抛出运行时异常分支
        reset(aiClientService);
        when(aiClientService.testModelProvider(any())).thenThrow(new IllegalStateException("downstream failed: " + rawKey));
        String exResp = mockMvc.perform(post("/api/models/providers/" + id + "/test")
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.healthy").value(false))
                .andExpect(jsonPath("$.status").value("UNREACHABLE"))
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
        assertNoRawSecretInJson(exResp, rawKey);

        // 真实 AiClientService.testModelProvider 连接失败时安全降级为 UNREACHABLE
        int unusedPort;
        try (ServerSocket socket = new ServerSocket(0)) {
            unusedPort = socket.getLocalPort();
        }
        AiClientService realAiClient = new AiClientService(new JarvisProperties(
                "test-secret-key-with-more-than-32-characters-123456",
                3600000L,
                "http://127.0.0.1:" + unusedPort,
                "test-token"
        ), objectMapper);
        Map<String, Object> unreachableRes = realAiClient.testModelProvider(Map.of("provider_code", "mock"));
        assertEquals(false, unreachableRes.get("healthy"));
        assertEquals("UNREACHABLE", unreachableRes.get("status"));
    }

    @Test
    @Order(6)
    void chatServiceInjectsProviderConfigExceptExplicitMockAndIgnoresUnknownAiUsageField() throws Exception {
        String token = registerAndLogin("chat_cfg_user", "Chat Cfg User");
        String otherToken = registerAndLogin("chat_cfg_other", "Other User");
        String rawKey = "sk-chat-cfg-secret-4321";

        String createdDefault = mockMvc.perform(post("/api/models/providers")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "providerCode": "deepseek",
                                  "displayName": "My DeepSeek",
                                  "baseUrl": "https://api.deepseek.com/v1",
                                  "modelName": "deepseek-reasoner",
                                  "apiKey": "%s",
                                  "isDefault": true
                                }
                                """.formatted(rawKey)))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
        long defaultId = objectMapper.readTree(createdDefault).get("id").asLong();

        // 验证 AiChatResponse 可忽略未知字段 usage
        AiChatResponse parsedWithUsage = objectMapper.readValue("""
                {
                  "reply": "测试回复",
                  "provider": "deepseek",
                  "model": "deepseek-reasoner",
                  "tool_calls": [],
                  "side_effects": [],
                  "pending_confirmations": [],
                  "usage": {"prompt_tokens": 12, "completion_tokens": 8, "total_tokens": 20}
                }
                """, AiChatResponse.class);
        assertEquals("测试回复", parsedWithUsage.reply());

        when(aiClientService.chat(any())).thenReturn(parsedWithUsage);

        // 1) 未指定 provider 时自动注入默认库内模型配置
        mockMvc.perform(post("/api/chat")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"message\":\"你好，使用默认模型\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.reply").value("测试回复"));

        @SuppressWarnings("unchecked")
        ArgumentCaptor<Map<String, Object>> captor1 = ArgumentCaptor.forClass(Map.class);
        verify(aiClientService).chat(captor1.capture());
        assertEquals("deepseek", captor1.getValue().get("provider"));
        assertEquals("deepseek-reasoner", captor1.getValue().get("model"));
        @SuppressWarnings("unchecked")
        Map<String, Object> injected1 = (Map<String, Object>) captor1.getValue().get("provider_config");
        assertNotNull(injected1);
        assertEquals(defaultId, ((Number) injected1.get("id")).longValue());
        assertEquals(rawKey, injected1.get("api_key"));
        assertEquals(Boolean.TRUE, injected1.get("require_api_key"));
        @SuppressWarnings("unchecked")
        Map<String, Object> caps1 = (Map<String, Object>) injected1.get("capabilities");
        assertNotNull(caps1);
        assertEquals(Boolean.TRUE, caps1.get("streaming"));
        assertEquals(Boolean.TRUE, caps1.get("tools"));
        assertEquals(Boolean.FALSE, caps1.get("vision"));
        assertEquals(Boolean.TRUE, caps1.get("json_mode"));

        // 2) 显式指定 provider = "mock" 时不注入 provider_config
        reset(aiClientService);
        when(aiClientService.chat(any())).thenReturn(new AiChatResponse(
                "mock reply", "mock", "jarvis-mock-v1", List.of(), List.of(), List.of()
        ));
        mockMvc.perform(post("/api/chat")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"message\":\"强制mock\",\"provider\":\"mock\"}"))
                .andExpect(status().isOk());

        @SuppressWarnings("unchecked")
        ArgumentCaptor<Map<String, Object>> captor2 = ArgumentCaptor.forClass(Map.class);
        verify(aiClientService).chat(captor2.capture());
        assertEquals("mock", captor2.getValue().get("provider"));
        assertNull(captor2.getValue().get("provider_config"));

        // 3) 跨用户指定他人的 providerConfigId 时被 403 拦截
        mockMvc.perform(post("/api/chat")
                        .header("Authorization", "Bearer " + otherToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"message\":\"越权使用模型\",\"providerConfigId\":" + defaultId + "}"))
                .andExpect(status().isForbidden());
    }
}
