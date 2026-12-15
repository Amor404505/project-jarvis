package com.jarvis.core;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.jarvis.core.config.JarvisProperties;
import com.jarvis.core.dto.ApiDtos.AiChatResponse;
import com.jarvis.core.dto.ApiDtos.KnowledgeCitationView;
import com.jarvis.core.entity.AgentTaskEntity;
import com.jarvis.core.entity.AppUser;
import com.jarvis.core.entity.AuditLog;
import com.jarvis.core.entity.KnowledgeChunkEntity;
import com.jarvis.core.entity.KnowledgeDocumentEntity;
import com.jarvis.core.entity.LayeredMemoryEntity;
import com.jarvis.core.entity.ModelUsageLogEntity;
import com.jarvis.core.entity.PendingAction;
import com.jarvis.core.repository.AgentTaskRepository;
import com.jarvis.core.repository.AgentTaskStepRepository;
import com.jarvis.core.repository.AgentToolConfigRepository;
import com.jarvis.core.repository.AppUserRepository;
import com.jarvis.core.repository.AuditLogRepository;
import com.jarvis.core.repository.ChatMessageRepository;
import com.jarvis.core.repository.ConversationRepository;
import com.jarvis.core.repository.KnowledgeBaseRepository;
import com.jarvis.core.repository.KnowledgeChunkRepository;
import com.jarvis.core.repository.KnowledgeDocumentRepository;
import com.jarvis.core.repository.LayeredMemoryRepository;
import com.jarvis.core.repository.ModelProviderRepository;
import com.jarvis.core.repository.ModelRoutingPolicyRepository;
import com.jarvis.core.repository.ModelUsageLogRepository;
import com.jarvis.core.repository.PendingActionRepository;
import com.jarvis.core.repository.TodoItemRepository;
import com.jarvis.core.security.UserPrincipal;
import com.jarvis.core.service.AgentTaskService;
import com.jarvis.core.service.AiClientService;
import com.jarvis.core.service.ChatService;
import com.jarvis.core.service.ChatService.PreparedVoiceContext;
import com.jarvis.core.service.LayeredMemoryService;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.annotation.DirtiesContext;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicReference;
import java.util.function.BiConsumer;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@DirtiesContext(classMode = DirtiesContext.ClassMode.AFTER_CLASS)
class MultiAgentIntegrationTests {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private AppUserRepository appUserRepository;

    @Autowired
    private LayeredMemoryRepository layeredMemoryRepository;

    @Autowired
    private LayeredMemoryService layeredMemoryService;

    @Autowired
    private AgentTaskRepository agentTaskRepository;

    @Autowired
    private AgentTaskStepRepository agentTaskStepRepository;

    @Autowired
    private AgentToolConfigRepository agentToolConfigRepository;

    @Autowired
    private PendingActionRepository pendingActionRepository;

    @Autowired
    private KnowledgeBaseRepository knowledgeBaseRepository;

    @Autowired
    private KnowledgeDocumentRepository knowledgeDocumentRepository;

    @Autowired
    private KnowledgeChunkRepository knowledgeChunkRepository;

    @Autowired
    private ModelUsageLogRepository modelUsageLogRepository;

    @Autowired
    private ModelRoutingPolicyRepository modelRoutingPolicyRepository;

    @Autowired
    private ModelProviderRepository modelProviderRepository;

    @Autowired
    private TodoItemRepository todoItemRepository;

    @Autowired
    private ChatMessageRepository chatMessageRepository;

    @Autowired
    private ConversationRepository conversationRepository;

    @Autowired
    private AuditLogRepository auditLogRepository;

    @Autowired
    private ChatService chatService;

    @MockitoBean
    private AiClientService aiClientService;

    @BeforeEach
    void resetState() {
        layeredMemoryRepository.deleteAll();
        agentTaskStepRepository.deleteAll();
        agentTaskRepository.deleteAll();
        pendingActionRepository.deleteAll();
        modelUsageLogRepository.deleteAll();
        modelRoutingPolicyRepository.deleteAll();
        modelProviderRepository.deleteAll();
        knowledgeChunkRepository.deleteAll();
        knowledgeDocumentRepository.deleteAll();
        knowledgeBaseRepository.deleteAll();
        todoItemRepository.deleteAll();
        chatMessageRepository.deleteAll();
        conversationRepository.deleteAll();
        auditLogRepository.deleteAll();
        agentToolConfigRepository.deleteAll();
        reset(aiClientService);
    }

    private AuthUser registerUser(String prefix, String role) throws Exception {
        String uniqueName = prefix + "_" + System.nanoTime();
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
        String token = objectMapper.readTree(loginBody).get("token").asText();
        return new AuthUser(user.getId(), uniqueName, user.getRole(), token);
    }

    private long createKb(String token, String name) throws Exception {
        String body = mockMvc.perform(post("/api/knowledge/bases")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"" + name + "\",\"description\":\"test\"}"))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
        return objectMapper.readTree(body).get("id").asLong();
    }

    private long createModelProvider(String token, String code, String displayName, String modelName) throws Exception {
        String body = mockMvc.perform(post("/api/models/providers")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "providerCode": "%s",
                                  "displayName": "%s",
                                  "baseUrl": "https://api.example.com/v1",
                                  "modelName": "%s",
                                  "apiKey": "sk-test-1234567890",
                                  "supportsTools": true,
                                  "supportsStreaming": true,
                                  "enabled": true,
                                  "systemLevel": true
                                }
                                """.formatted(code, displayName, modelName)))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
        return objectMapper.readTree(body).get("id").asLong();
    }

    @Test
    void layeredMemoryCrudKeyConflictExpiryIsolationAndPromptLoading() throws Exception {
        AuthUser alice = registerUser("lm_alice", "ADMIN");
        AuthUser bob = registerUser("lm_bob", "MEMBER");

        // 1. 非法层级校验返回 400
        mockMvc.perform(post("/api/memories/layered")
                        .header("Authorization", "Bearer " + alice.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"memoryLayer\":\"INVALID_LAYER\",\"content\":\"非法\"}"))
                .andExpect(status().isBadRequest());

        mockMvc.perform(get("/api/memories/layered?layer=UNKNOWN")
                        .header("Authorization", "Bearer " + alice.token()))
                .andExpect(status().isBadRequest());

        // 2. 同 (userId, memoryLayer, memoryKey) 冲突覆盖：旧记录 active=false，新记录 active=true 且带来源
        mockMvc.perform(post("/api/memories/layered")
                        .header("Authorization", "Bearer " + alice.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "memoryLayer": "USER_FACT",
                                  "memoryKey": "home_city",
                                  "content": "常驻城市：北京",
                                  "sourceType": "USER",
                                  "sourceRef": "chat:1"
                                }
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.active").value(true));

        String updatedFactJson = mockMvc.perform(post("/api/memories/layered")
                        .header("Authorization", "Bearer " + alice.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "memoryLayer": "USER_FACT",
                                  "memoryKey": "home_city",
                                  "content": "常驻城市：上海",
                                  "sourceType": "AGENT",
                                  "sourceRef": "task:88",
                                  "confidence": 0.95
                                }
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.content").value("常驻城市：上海"))
                .andExpect(jsonPath("$.sourceType").value("AGENT"))
                .andExpect(jsonPath("$.sourceRef").value("task:88"))
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
        long activeFactId = objectMapper.readTree(updatedFactJson).get("id").asLong();

        List<LayeredMemoryEntity> allRows = layeredMemoryRepository.findAll();
        assertEquals(2, allRows.size());
        assertEquals(1, allRows.stream().filter(LayeredMemoryEntity::isActive).count());
        assertTrue(allRows.stream().anyMatch(r -> !r.isActive() && "常驻城市：北京".equals(r.getContent())));

        // 3. 过期自动屏蔽
        String pastIso = Instant.now().minusSeconds(120).toString();
        String futureIso = Instant.now().plusSeconds(3600).toString();
        mockMvc.perform(post("/api/memories/layered")
                        .header("Authorization", "Bearer " + alice.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "memoryLayer": "USER_FACT",
                                  "memoryKey": "expired_note",
                                  "content": "已过期提醒，不应返回",
                                  "expiresAt": "%s"
                                }
                                """.formatted(pastIso)))
                .andExpect(status().isOk());

        mockMvc.perform(post("/api/memories/layered")
                        .header("Authorization", "Bearer " + alice.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "memoryLayer": "USER_FACT",
                                  "memoryKey": "valid_note",
                                  "content": "有效长期偏好：偏好简明中文",
                                  "expiresAt": "%s"
                                }
                                """.formatted(futureIso)))
                .andExpect(status().isOk());

        String listFacts = mockMvc.perform(get("/api/memories/layered?layer=USER_FACT")
                        .header("Authorization", "Bearer " + alice.token()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(2))
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
        assertFalse(listFacts.contains("已过期提醒"));
        assertTrue(listFacts.contains("常驻城市：上海"));
        assertTrue(listFacts.contains("有效长期偏好"));

        // 4. 分层摘要与知识库严格隔离：构造 KB 与 Chunk 后，loadPromptLayeredMemories 绝不混入知识库内容
        long kbId = createKb(alice.token(), "私有研发文档库");
        KnowledgeDocumentEntity doc = new KnowledgeDocumentEntity();
        doc.setKbId(kbId);
        doc.setOwnerUserId(alice.userId());
        doc.setFilename("secret_kb_doc.txt");
        doc.setFileExt("txt");
        doc.setFileSize(32L);
        doc.setStorageRelPath(kbId + "/secret_kb_doc.txt");
        doc.setSha256("0".repeat(64));
        doc.setStatus("INDEXED");
        doc.setChunkCount(1);
        doc = knowledgeDocumentRepository.save(doc);

        KnowledgeChunkEntity chunk = new KnowledgeChunkEntity();
        chunk.setKbId(kbId);
        chunk.setDocId(doc.getId());
        chunk.setOwnerUserId(alice.userId());
        chunk.setChunkIndex(0);
        chunk.setContent("知识库绝密切片_KB_ONLY_MARKER");
        chunk.setCharLen(20);
        knowledgeChunkRepository.save(chunk);

        mockMvc.perform(post("/api/memories/layered")
                        .header("Authorization", "Bearer " + alice.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"memoryLayer\":\"CONVERSATION_SUMMARY\",\"scopeRef\":\"conversation:101\",\"content\":\"会话101摘要\"}"))
                .andExpect(status().isOk());
        mockMvc.perform(post("/api/memories/layered")
                        .header("Authorization", "Bearer " + alice.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"memoryLayer\":\"CONVERSATION_SUMMARY\",\"scopeRef\":\"conversation:202\",\"content\":\"会话202摘要\"}"))
                .andExpect(status().isOk());

        Map<String, List<Map<String, Object>>> promptMem = layeredMemoryService.loadPromptLayeredMemories(
                alice.userId(), 101L, 10L
        );
        assertEquals(4, promptMem.size());
        assertEquals(1, promptMem.get("CONVERSATION_SUMMARY").size());
        assertEquals("会话101摘要", promptMem.get("CONVERSATION_SUMMARY").get(0).get("content"));
        assertEquals(2, promptMem.get("USER_FACT").size());
        assertFalse(objectMapper.writeValueAsString(promptMem).contains("KB_ONLY_MARKER"));
        assertFalse(objectMapper.writeValueAsString(promptMem).contains("已过期提醒"));

        // 5. 跨用户越权隔离：Bob 无法查询/删除 Alice 记忆，不存在返回 404
        mockMvc.perform(get("/api/memories/layered")
                        .header("Authorization", "Bearer " + bob.token()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(0));

        mockMvc.perform(delete("/api/memories/layered/" + activeFactId)
                        .header("Authorization", "Bearer " + bob.token()))
                .andExpect(status().isForbidden());

        mockMvc.perform(delete("/api/memories/layered/999999")
                        .header("Authorization", "Bearer " + alice.token()))
                .andExpect(status().isNotFound());

        mockMvc.perform(delete("/api/memories/layered/" + activeFactId)
                        .header("Authorization", "Bearer " + alice.token()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("deleted"));
    }

    @Test
    void executeTaskSuspendForApprovalThenApproveAndResumeToCompletedWithUsageAndArchive() throws Exception {
        AuthUser admin = registerUser("exec_admin", "ADMIN");
        AuthUser other = registerUser("exec_other", "MEMBER");

        long adminKbId = createKb(admin.token(), "项目架构知识库");
        long otherKbId = createKb(other.token(), "他人知识库");

        // 配置场景主备模型路由
        long primaryId = createModelProvider(admin.token(), "deepseek", "DeepSeek主模型", "deepseek-chat");
        long reasonerId = createModelProvider(admin.token(), "deepseek", "DeepSeek推理模型", "deepseek-reasoner");

        mockMvc.perform(put("/api/models/routing/planning")
                        .header("Authorization", "Bearer " + admin.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"primaryProviderId\":" + primaryId + ",\"fallbackProviderId\":" + reasonerId + ",\"requireTools\":true,\"maxRetries\":1,\"enabled\":true}"))
                .andExpect(status().isOk());

        mockMvc.perform(put("/api/models/routing/complex_reasoning")
                        .header("Authorization", "Bearer " + admin.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"primaryProviderId\":" + reasonerId + ",\"fallbackProviderId\":" + primaryId + ",\"requireTools\":false,\"maxRetries\":1,\"enabled\":true}"))
                .andExpect(status().isOk());

        // 创建一条待办与一条长期记忆
        mockMvc.perform(post("/api/todos")
                        .header("Authorization", "Bearer " + admin.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"title\":\"整理多Agent联调报告\",\"priority\":\"HIGH\"}"))
                .andExpect(status().isOk());

        // 1. 规划一个 3 步 DAG：s1_research -> s2_action(敏感) -> s3_verify
        when(aiClientService.agentPlan(any())).thenReturn(Map.of(
                "intent_type", "COMPLEX_DAG",
                "execution_mode", "DAG",
                "plan_summary", "先检索研究，再申请敏感控制审批，最后核验归档",
                "steps", List.of(
                        Map.of(
                                "step_key", "s1_research",
                                "title", "检索项目知识库与任务现状",
                                "agent_role", "RESEARCHER",
                                "priority", 10,
                                "depends_on", List.of(),
                                "model_policy_key", "complex_reasoning",
                                "requires_approval", false,
                                "input_payload", Map.of("query", "M2.5进度")
                        ),
                        Map.of(
                                "step_key", "s2_action",
                                "title", "执行敏感设备开关控制",
                                "agent_role", "EXECUTOR",
                                "priority", 20,
                                "depends_on", List.of("s1_research"),
                                "model_policy_key", "chat_default",
                                "requires_approval", true,
                                "input_payload", Map.of("action_type", "POWER_SWITCH", "description", "确认重启测试网关")
                        ),
                        Map.of(
                                "step_key", "s3_verify",
                                "title", "核验执行结果并汇总",
                                "agent_role", "VERIFIER",
                                "priority", 30,
                                "depends_on", List.of("s2_action"),
                                "model_policy_key", "complex_reasoning",
                                "requires_approval", false
                        )
                )
        ));

        String createdJson = mockMvc.perform(post("/api/agent/tasks")
                        .header("Authorization", "Bearer " + admin.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"goal\":\"检查架构并执行受控变更\",\"kbIds\":[" + adminKbId + "]}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("RUNNING"))
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
        long taskId = objectMapper.readTree(createdJson).get("id").asLong();

        // 2. 越权传他人的 kbIds 执行必须返回 403 且绝不调用 agentRunDag
        mockMvc.perform(post("/api/agent/tasks/" + taskId + "/execute")
                        .header("Authorization", "Bearer " + admin.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"kbIds\":[" + otherKbId + "]}"))
                .andExpect(status().isForbidden());
        verify(aiClientService, never()).agentRunDag(any());

        // 3. 首次执行：s1 完成，s2 触发敏感审批挂起为 WAITING_APPROVAL，生成 PendingAction 与 TASK_WORKING 记忆
        when(aiClientService.agentRunDag(any())).thenReturn(Map.of(
                "status", "WAITING_APPROVAL",
                "final_summary", "调研已完成，等待设备控制审批",
                "step_results", List.of(
                        Map.of(
                                "step_key", "s1_research",
                                "status", "COMPLETED",
                                "attempt_count", 1,
                                "assigned_provider", "deepseek",
                                "assigned_model", "deepseek-reasoner",
                                "model_policy_key", "complex_reasoning",
                                "output_summary", "已读取知识库与项目进度",
                                "output_payload", Map.of("citations_count", 2, "route_note", "角色[RESEARCHER/complex_reasoning]绑定"),
                                "usage", Map.of("prompt_tokens", 120, "completion_tokens", 45, "total_tokens", 165)
                        ),
                        Map.of(
                                "step_key", "s2_action",
                                "status", "WAITING_APPROVAL",
                                "attempt_count", 0,
                                "model_policy_key", "chat_default"
                        )
                ),
                "pending_confirmations", List.of(
                        Map.of(
                                "step_key", "s2_action",
                                "action_id", "dag_act_1",
                                "action_type", "POWER_SWITCH",
                                "description", "确认重启测试网关",
                                "arguments", Map.of("step_key", "s2_action", "target", "test-gateway")
                        ),
                        Map.of(
                                "step_key", "s2_action",
                                "action_id", "dag_act_1_dup",
                                "action_type", "POWER_SWITCH",
                                "description", "同步骤重复确认应被去重",
                                "arguments", Map.of("step_key", "s2_action", "target", "test-gateway")
                        )
                ),
                "working_memories", List.of(
                        Map.of("memory_key", "research_findings", "content", "测试网关当前处于待维护状态", "source_step_key", "s1_research")
                )
        ));

        String firstExecJson = mockMvc.perform(post("/api/agent/tasks/" + taskId + "/execute")
                        .header("Authorization", "Bearer " + admin.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"kbIds\":[" + adminKbId + "]}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("WAITING_APPROVAL"))
                .andExpect(jsonPath("$.steps[0].status").value("COMPLETED"))
                .andExpect(jsonPath("$.steps[0].assignedProviderCode").value("deepseek"))
                .andExpect(jsonPath("$.steps[0].assignedModelName").value("deepseek-reasoner"))
                .andExpect(jsonPath("$.steps[1].status").value("WAITING_APPROVAL"))
                .andExpect(jsonPath("$.steps[1].pendingActionId").isNumber())
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);

        JsonNode firstExecNode = objectMapper.readTree(firstExecJson);
        long pendingActionId = firstExecNode.get("steps").get(1).get("pendingActionId").asLong();
        assertTrue(firstExecNode.get("steps").get(0).get("outputJson").asText().contains("已读取知识库"));
        assertEquals(1, pendingActionRepository.findByUserIdAndStatusOrderByCreatedAtDesc(admin.userId(), "PENDING").size());

        @SuppressWarnings("unchecked")
        ArgumentCaptor<Map<String, Object>> firstPayloadCaptor = ArgumentCaptor.forClass(Map.class);
        verify(aiClientService, times(1)).agentRunDag(firstPayloadCaptor.capture());
        Map<String, Object> firstPayload = firstPayloadCaptor.getValue();
        assertEquals(List.of(adminKbId), firstPayload.get("allowed_kb_ids"));
        assertNotNull(firstPayload.get("tool_configs"));
        assertNotNull(firstPayload.get("layered_memories"));
        assertNotNull(firstPayload.get("role_model_configs"));
        assertNotNull(firstPayload.get("todos"));
        assertNotNull(firstPayload.get("project_tasks_summary"));

        @SuppressWarnings("unchecked")
        List<Map<String, Object>> sentSteps = (List<Map<String, Object>>) firstPayload.get("steps");
        @SuppressWarnings("unchecked")
        Map<String, Object> s1ProviderCfg = (Map<String, Object>) sentSteps.get(0).get("provider_config");
        assertNotNull(s1ProviderCfg);
        assertEquals("deepseek-reasoner", s1ProviderCfg.get("model_name"));

        // 确认 TASK_WORKING 记忆已落库
        mockMvc.perform(get("/api/memories/layered?layer=TASK_WORKING&scopeRef=task:" + taskId)
                        .header("Authorization", "Bearer " + admin.token()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(2));

        // 4. 审批未处理前再次 execute 必须被阻止，不可绕过审批
        mockMvc.perform(post("/api/agent/tasks/" + taskId + "/execute")
                        .header("Authorization", "Bearer " + admin.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{}"))
                .andExpect(status().isBadRequest());
        verify(aiClientService, times(1)).agentRunDag(any());

        // 5. 通过 /api/workspace/pending-actions/{id}/resolve 批准后再次 execute 续跑至 COMPLETED
        mockMvc.perform(post("/api/workspace/pending-actions/" + pendingActionId + "/resolve")
                        .header("Authorization", "Bearer " + admin.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"approve\":true}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("APPROVED"));

        PendingAction approvedAction = pendingActionRepository.findById(pendingActionId).orElseThrow();
        assertEquals("APPROVED", approvedAction.getStatus());

        reset(aiClientService);
        when(aiClientService.agentRunDag(any())).thenReturn(Map.of(
                "status", "COMPLETED",
                "final_summary", "全部 3 个步骤执行完成并已核验",
                "step_results", List.of(
                        Map.of(
                                "step_key", "s1_research",
                                "status", "COMPLETED",
                                "attempt_count", 1,
                                "assigned_provider", "",
                                "assigned_model", "",
                                "output_summary", "已读取知识库与项目进度",
                                "output_payload", Map.of("skipped_on_resume", true, "resumed_from_checkpoint", true)
                        ),
                        Map.of(
                                "step_key", "s2_action",
                                "status", "COMPLETED",
                                "attempt_count", 1,
                                "assigned_provider", "deepseek",
                                "assigned_model", "deepseek-chat",
                                "model_policy_key", "chat_default",
                                "output_summary", "已完成受控操作",
                                "output_payload", Map.of("executed", true)
                        ),
                        Map.of(
                                "step_key", "s3_verify",
                                "status", "COMPLETED",
                                "attempt_count", 1,
                                "assigned_provider", "deepseek",
                                "assigned_model", "deepseek-reasoner",
                                "model_policy_key", "complex_reasoning",
                                "output_summary", "已完成核验",
                                "output_payload", Map.of("verified", true)
                        )
                ),
                "usage_logs", List.of(
                        Map.of(
                                "scene_key", "chat_default",
                                "provider_code", "deepseek",
                                "model_name", "deepseek-chat",
                                "route_reason", "执行受控步骤",
                                "prompt_tokens", 80,
                                "completion_tokens", 30,
                                "total_tokens", 110,
                                "latency_ms", 120,
                                "success", true
                        ),
                        Map.of(
                                "scene_key", "complex_reasoning",
                                "provider_code", "deepseek",
                                "model_name", "deepseek-reasoner",
                                "route_reason", "VERIFIER 核验汇总",
                                "prompt_tokens", 150,
                                "completion_tokens", 70,
                                "total_tokens", 220,
                                "latency_ms", 240,
                                "success", true
                        )
                )
        ));

        String secondExecJson = mockMvc.perform(post("/api/agent/tasks/" + taskId + "/execute")
                        .header("Authorization", "Bearer " + admin.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"kbIds\":[" + adminKbId + "]}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("COMPLETED"))
                .andExpect(jsonPath("$.finalSummary").value("全部 3 个步骤执行完成并已核验"))
                .andExpect(jsonPath("$.completedAt").isNotEmpty())
                .andExpect(jsonPath("$.steps[0].assignedProviderCode").value("deepseek"))
                .andExpect(jsonPath("$.steps[0].assignedModelName").value("deepseek-reasoner"))
                .andExpect(jsonPath("$.steps[1].status").value("COMPLETED"))
                .andExpect(jsonPath("$.steps[2].status").value("COMPLETED"))
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
        assertNotNull(secondExecJson);

        @SuppressWarnings("unchecked")
        ArgumentCaptor<Map<String, Object>> secondPayloadCaptor = ArgumentCaptor.forClass(Map.class);
        verify(aiClientService, times(1)).agentRunDag(secondPayloadCaptor.capture());
        @SuppressWarnings("unchecked")
        List<Map<String, Object>> secondSteps = (List<Map<String, Object>>) secondPayloadCaptor.getValue().get("steps");
        assertNotNull(secondSteps.get(0).get("output_json"));
        assertEquals("已读取知识库与项目进度", secondSteps.get(0).get("output_summary"));
        assertEquals(Boolean.TRUE, secondSteps.get(1).get("approved"));

        // 6. 验证 TASK_WORKING 自动归档为 TASK_ARCHIVE，且模型用量日志带 agentTaskId
        mockMvc.perform(get("/api/memories/layered?layer=TASK_WORKING&scopeRef=task:" + taskId)
                        .header("Authorization", "Bearer " + admin.token()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(0));

        mockMvc.perform(get("/api/memories/layered?layer=TASK_ARCHIVE&scopeRef=task:" + taskId)
                        .header("Authorization", "Bearer " + admin.token()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(2));

        List<ModelUsageLogEntity> taskUsageLogs = modelUsageLogRepository.findTop50ByUserIdOrderByCreatedAtDescIdDesc(admin.userId())
                .stream()
                .filter(log -> Long.valueOf(taskId).equals(log.getAgentTaskId()))
                .toList();
        assertEquals(3, taskUsageLogs.size());

        mockMvc.perform(get("/api/models/usage")
                        .header("Authorization", "Bearer " + admin.token()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.recentLogs[0].agentTaskId").value(taskId));

        List<AuditLog> audits = auditLogRepository.findTop50ByUserIdOrderByCreatedAtDesc(admin.userId());
        assertTrue(audits.stream().anyMatch(a -> "AGENT_TASK_EXECUTE".equals(a.getAction())));

        // 7. 已取消的任务禁止执行
        when(aiClientService.agentPlan(any())).thenReturn(Map.of(
                "intent_type", "COMPLEX_DAG",
                "execution_mode", "DAG",
                "steps", List.of(Map.of("step_key", "s1", "title", "待取消步骤"))
        ));
        String cancelTaskResp = mockMvc.perform(post("/api/agent/tasks")
                        .header("Authorization", "Bearer " + admin.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"goal\":\"测试取消后禁止执行\"}"))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
        long cancelledTaskId = objectMapper.readTree(cancelTaskResp).get("id").asLong();

        mockMvc.perform(post("/api/agent/tasks/" + cancelledTaskId + "/cancel")
                        .header("Authorization", "Bearer " + admin.token()))
                .andExpect(status().isOk());

        mockMvc.perform(post("/api/agent/tasks/" + cancelledTaskId + "/execute")
                        .header("Authorization", "Bearer " + admin.token()))
                .andExpect(status().isBadRequest());
    }

    @Test
    void chatWithKbIdsExecutionModeCitationsAndVoiceContextInjection() throws Exception {
        AuthUser alice = registerUser("unified_alice", "ADMIN");
        AuthUser bob = registerUser("unified_bob", "MEMBER");

        long aliceKbId = createKb(alice.token(), "Alice知识库");
        long bobKbId = createKb(bob.token(), "Bob知识库");

        // 1. /api/chat 传他人 kbIds 返回 403 且不调用 AI 服务
        mockMvc.perform(post("/api/chat")
                        .header("Authorization", "Bearer " + alice.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "message": "尝试越权检索",
                                  "kbIds": [%d],
                                  "executionMode": "DAG"
                                }
                                """.formatted(bobKbId)))
                .andExpect(status().isForbidden());
        verify(aiClientService, never()).chat(any());

        // 准备分层记忆与项目任务摘要
        mockMvc.perform(post("/api/memories/layered")
                        .header("Authorization", "Bearer " + alice.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"memoryLayer\":\"USER_FACT\",\"memoryKey\":\"role\",\"content\":\"系统架构师\"}"))
                .andExpect(status().isOk());

        AgentTaskEntity existingTask = new AgentTaskEntity();
        existingTask.setUserId(alice.userId());
        existingTask.setGoal("既有后台任务摘要");
        existingTask.setIntentType("COMPLEX_DAG");
        existingTask.setExecutionMode("DAG");
        existingTask.setStatus("COMPLETED");
        existingTask.setFinalSummary("已完成第一阶段");
        agentTaskRepository.save(existingTask);

        // 2. /api/chat 传合法 kbIds + executionMode="DAG"，校验注入字段与 citations/agentTask 透传
        KnowledgeCitationView citation = new KnowledgeCitationView(
                aliceKbId,
                "Alice知识库",
                12L,
                "design.md",
                0,
                0.91,
                "四层记忆与知识库严格隔离"
        );
        when(aiClientService.chat(any())).thenReturn(new AiChatResponse(
                "已结合知识库与多 Agent 任务作答。",
                "mock",
                "jarvis-mock-v1",
                List.of(),
                List.of(),
                List.of(),
                null,
                "默认路由",
                45,
                false,
                List.of(citation),
                Map.of("id", 501, "status", "COMPLETED", "mode", "DAG")
        ));

        mockMvc.perform(post("/api/chat")
                        .header("Authorization", "Bearer " + alice.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "message": "请基于知识库规划",
                                  "kbIds": [%d],
                                  "executionMode": "DAG"
                                }
                                """.formatted(aliceKbId)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.reply").value("已结合知识库与多 Agent 任务作答。"))
                .andExpect(jsonPath("$.citations[0].kbId").value(aliceKbId))
                .andExpect(jsonPath("$.citations[0].filename").value("design.md"))
                .andExpect(jsonPath("$.agentTask.id").value(501))
                .andExpect(jsonPath("$.agentTask.status").value("COMPLETED"));

        @SuppressWarnings("unchecked")
        ArgumentCaptor<Map<String, Object>> chatCaptor = ArgumentCaptor.forClass(Map.class);
        verify(aiClientService).chat(chatCaptor.capture());
        Map<String, Object> chatPayload = chatCaptor.getValue();
        assertEquals(List.of(aliceKbId), chatPayload.get("allowed_kb_ids"));
        assertEquals("DAG", chatPayload.get("execution_mode"));
        assertEquals("WEB_CHAT", chatPayload.get("entry_channel"));
        assertTrue(chatPayload.get("kb_names") instanceof Map<?, ?> kbMap && "Alice知识库".equals(kbMap.get(String.valueOf(aliceKbId))));
        assertFalse(((List<?>) chatPayload.get("project_tasks_summary")).isEmpty());
        assertTrue(chatPayload.get("layered_memories") instanceof Map<?, ?>);

        // 3. /api/chat/stream SSE done 载荷同样透传 citations 与 agentTask
        when(aiClientService.streamChat(any(), any())).thenAnswer(inv -> {
            @SuppressWarnings("unchecked")
            BiConsumer<String, String> onEvent = inv.getArgument(1);
            onEvent.accept("token", "{\"content\":\"流式\"}");
            return new AiChatResponse(
                    "流式完成",
                    "mock",
                    "jarvis-mock-v1",
                    List.of(),
                    List.of(),
                    List.of(),
                    null,
                    "默认路由",
                    30,
                    false,
                    List.of(citation),
                    Map.of("id", 502, "status", "COMPLETED")
            );
        });

        MvcResult sseInit = mockMvc.perform(post("/api/chat/stream")
                        .header("Authorization", "Bearer " + alice.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"message\":\"流式知识库问答\",\"kbIds\":[" + aliceKbId + "],\"executionMode\":\"FAST\"}"))
                .andExpect(request().asyncStarted())
                .andReturn();
        sseInit.getAsyncResult(5000);
        MvcResult sseDone = mockMvc.perform(asyncDispatch(sseInit))
                .andExpect(status().isOk())
                .andReturn();
        String sseBody = sseDone.getResponse().getContentAsString(StandardCharsets.UTF_8);
        assertTrue(sseBody.contains("event:done"));
        assertTrue(sseBody.contains("design.md"));
        assertTrue(sseBody.contains("502"));

        // 4. loadVoiceContext 统一注入（限用户前 5 个知识库 + tool_configs + layered_memories + project_tasks_summary）
        for (int i = 2; i <= 7; i++) {
            createKb(alice.token(), "语音可见知识库_" + i);
        }
        PreparedVoiceContext voiceCtx = chatService.loadVoiceContext(
                new UserPrincipal(alice.userId(), alice.username(), alice.role()),
                null,
                null
        );
        Map<String, Object> routeParams = voiceCtx.routeParams();
        assertEquals("VOICE_WS", routeParams.get("entry_channel"));
        assertNotNull(routeParams.get("tool_configs"));
        assertTrue(routeParams.get("layered_memories") instanceof Map<?, ?>);
        assertFalse(((List<?>) routeParams.get("project_tasks_summary")).isEmpty());
        assertTrue(routeParams.get("allowed_kb_ids") instanceof List<?> ids && ids.size() == 5);
        assertTrue(routeParams.get("kb_names") instanceof Map<?, ?> names && names.size() == 5);

        // 5. 真实 AiClientService.agentRunDag 携带 X-Internal-Token 调通 /v1/agent/run-dag
        AtomicReference<String> receivedToken = new AtomicReference<>();
        HttpServer mockAi = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        try {
            mockAi.createContext("/v1/agent/run-dag", exchange -> {
                receivedToken.set(exchange.getRequestHeaders().getFirst("X-Internal-Token"));
                byte[] bytes = "{\"status\":\"COMPLETED\",\"final_summary\":\"ok\",\"steps\":[]}".getBytes(StandardCharsets.UTF_8);
                exchange.getResponseHeaders().add("Content-Type", "application/json");
                exchange.sendResponseHeaders(200, bytes.length);
                try (OutputStream os = exchange.getResponseBody()) {
                    os.write(bytes);
                }
            });
            mockAi.start();
            int port = mockAi.getAddress().getPort();
            JarvisProperties props = new JarvisProperties(
                    "test-secret-key-with-more-than-32-characters-123456",
                    3600000L,
                    "http://127.0.0.1:" + port,
                    "dag-secret-token"
            );
            AiClientService realClient = new AiClientService(props, objectMapper);
            Map<String, Object> dagResp = realClient.agentRunDag(Map.of("task_id", 1));
            assertEquals("COMPLETED", dagResp.get("status"));
            assertEquals("dag-secret-token", receivedToken.get());
        } finally {
            mockAi.stop(0);
        }
    }

    @Test
    void scrubPayloadSecretsCoversNestedRoleAndStepSecrets() throws Exception {
        Map<String, Object> payload = Map.of(
                "provider_config", Map.of("api_key", "top-secret-key-001"),
                "fallback_provider_config", Map.of("api_key", "fb-secret-key-002"),
                "role_model_configs", Map.of(
                        "RESEARCHER", Map.of(
                                "provider_config", Map.of("api_key", "role-secret-key-003"),
                                "fallback_provider_config", Map.of("token", "role-token-004")
                        )
                ),
                "steps", List.of(
                        Map.of(
                                "step_key", "s1",
                                "provider_config", Map.of("api_key", "step-secret-key-005"),
                                "fallback_provider_config", Map.of("secret_key", "step-fb-secret-006")
                        )
                )
        );
        String rawMsg = "上游调用异常 top-secret-key-001 / fb-secret-key-002 / role-secret-key-003 / "
                + "role-token-004 / step-secret-key-005 / step-fb-secret-006 / "
                + "Authorization: Bearer eyJhbGciOiJIUzI1NiJ9.payload.sig / sk-proj-abcdef123456";
        String scrubbed = AgentTaskService.scrubPayloadSecrets(rawMsg, payload);
        assertFalse(scrubbed.contains("top-secret-key-001"));
        assertFalse(scrubbed.contains("fb-secret-key-002"));
        assertFalse(scrubbed.contains("role-secret-key-003"));
        assertFalse(scrubbed.contains("role-token-004"));
        assertFalse(scrubbed.contains("step-secret-key-005"));
        assertFalse(scrubbed.contains("step-fb-secret-006"));
        assertFalse(scrubbed.contains("eyJhbGciOiJIUzI1NiJ9"));
        assertFalse(scrubbed.contains("sk-proj-abcdef123456"));
        assertTrue(scrubbed.contains("Bearer ****"));
        assertTrue(scrubbed.contains("sk-****"));

        AuthUser secUser = registerUser("secret_guard_user", "ADMIN");
        createModelProvider(secUser.token(), "deepseek", "Secret Guard Provider", "deepseek-chat");
        when(aiClientService.agentPlan(any())).thenReturn(Map.of(
                "intent_type", "COMPLEX_DAG",
                "execution_mode", "DAG",
                "steps", List.of(
                        Map.of("step_key", "s1_err", "title", "触发异常脱敏", "agent_role", "RESEARCHER")
                )
        ));
        String taskJson = mockMvc.perform(post("/api/agent/tasks")
                        .header("Authorization", "Bearer " + secUser.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"goal\":\"验证异常日志脱敏\"}"))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
        long taskId = objectMapper.readTree(taskJson).get("id").asLong();

        when(aiClientService.agentRunDag(any())).thenReturn(Map.of(
                "status", "FAILED",
                "error_message", "请求失败 Bearer abcdefghijklmnop sk-test-1234567890",
                "step_results", List.of(
                        Map.of(
                                "step_key", "s1_err",
                                "status", "FAILED",
                                "error_message", "角色密钥泄露测试 sk-test-1234567890"
                        )
                )
        ));

        mockMvc.perform(post("/api/agent/tasks/" + taskId + "/execute")
                        .header("Authorization", "Bearer " + secUser.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("FAILED"));

        AgentTaskEntity savedTask = agentTaskRepository.findById(taskId).orElseThrow();
        assertFalse(String.valueOf(savedTask.getErrorMessage()).contains("sk-test-1234567890"));
        assertFalse(String.valueOf(savedTask.getErrorMessage()).contains("abcdefghijklmnop"));
        String stepErr = agentTaskStepRepository.findByTaskIdOrderByPriorityAscIdAsc(taskId).get(0).getErrorMessage();
        assertFalse(String.valueOf(stepErr).contains("sk-test-1234567890"));
    }

    @Test
    void t024_dagRetryAttemptCountAndCoordinatorUsageLogged() throws Exception {
        AuthUser u = registerUser("t024_ru", "ADMIN");
        createModelProvider(u.token(), "deepseek", "T024 Provider", "deepseek-chat");
        when(aiClientService.agentPlan(any())).thenReturn(Map.of(
                "intent_type", "COMPLEX_DAG",
                "execution_mode", "DAG",
                "steps", List.of(
                        Map.of("step_key", "s1_run", "title", "执行步骤", "agent_role", "EXECUTOR", "max_attempts", 3)
                )
        ));
        String taskJson = mockMvc.perform(post("/api/agent/tasks")
                        .header("Authorization", "Bearer " + u.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"goal\":\"验证重试计数与协调汇总用量\"}"))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
        long taskId = objectMapper.readTree(taskJson).get("id").asLong();

        when(aiClientService.agentRunDag(any())).thenReturn(Map.of(
                "status", "FAILED",
                "error_message", "临时超时",
                "step_results", List.of(
                        Map.of("step_key", "s1_run", "status", "FAILED", "attempt_count", 1, "error_message", "临时超时")
                )
        ));
        mockMvc.perform(post("/api/agent/tasks/" + taskId + "/execute")
                        .header("Authorization", "Bearer " + u.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.steps[0].attemptCount").value(1));

        mockMvc.perform(post("/api/agent/tasks/" + taskId + "/steps/s1_run/retry")
                        .header("Authorization", "Bearer " + u.token()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.steps[0].attemptCount").value(2));

        ArgumentCaptor<Map<String, Object>> payloadCaptor = ArgumentCaptor.forClass(Map.class);
        when(aiClientService.agentRunDag(payloadCaptor.capture())).thenReturn(Map.of(
                "status", "COMPLETED",
                "final_summary", "重试成功汇总",
                "provider", "deepseek",
                "model", "deepseek-chat",
                "usage", Map.of("prompt_tokens", 150, "completion_tokens", 70, "total_tokens", 220),
                "step_results", List.of(
                        Map.of(
                                "step_key", "s1_run",
                                "status", "COMPLETED",
                                "agent_role", "EXECUTOR",
                                "assigned_provider", "deepseek",
                                "assigned_model", "deepseek-chat",
                                "model_policy_key", "chat_default",
                                "attempt_count", 2,
                                "output_summary", "步骤成功",
                                "usage", Map.of("prompt_tokens", 100, "completion_tokens", 40, "total_tokens", 140)
                        )
                )
        ));

        mockMvc.perform(post("/api/agent/tasks/" + taskId + "/execute")
                        .header("Authorization", "Bearer " + u.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("COMPLETED"))
                .andExpect(jsonPath("$.steps[0].attemptCount").value(2));

        @SuppressWarnings("unchecked")
        List<Map<String, Object>> sentSteps = (List<Map<String, Object>>) payloadCaptor.getValue().get("steps");
        assertEquals(1, ((Number) sentSteps.get(0).get("attempt_count")).intValue());

        List<ModelUsageLogEntity> logs = modelUsageLogRepository.findTop50ByUserIdOrderByCreatedAtDescIdDesc(u.userId());
        assertTrue(logs.stream().anyMatch(l ->
                "coordinator_summary".equals(l.getSceneKey())
                        && "deepseek".equals(l.getProviderCode())
                        && "deepseek-chat".equals(l.getModelName())
                        && l.getPromptTokens() == 50
                        && l.getCompletionTokens() == 30
                        && l.getTotalTokens() == 80));
    }

    @Test
    void t024_coordinatorUsageExplicitAndUnknownFallback() throws Exception {
        AuthUser u = registerUser("t024_cu_" + (System.nanoTime() % 1_000_000_000L), "MEMBER");
        MvcResult createRes = mockMvc.perform(post("/api/agent/tasks")
                        .header("Authorization", "Bearer " + u.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "goal": "验证 coordinator_summary 显式用量与 UNKNOWN 兜底",
                                  "steps": [
                                    {"stepKey": "s1_run", "title": "执行", "agentRole": "EXECUTOR"}
                                  ]
                                }
                                """))
                .andExpect(status().isOk())
                .andReturn();
        Long taskId = objectMapper.readTree(createRes.getResponse().getContentAsString()).get("id").asLong();

        when(aiClientService.agentRunDag(any())).thenReturn(Map.of(
                "status", "COMPLETED",
                "final_summary", "未知模型汇总",
                "coord_usage", Map.of("prompt_tokens", 60, "completion_tokens", 25, "total_tokens", 85),
                "usage", Map.of("prompt_tokens", 160, "completion_tokens", 65, "total_tokens", 225),
                "step_results", List.of(
                        Map.of(
                                "step_key", "s1_run",
                                "status", "COMPLETED",
                                "agent_role", "EXECUTOR",
                                "assigned_provider", "deepseek",
                                "assigned_model", "deepseek-chat",
                                "model_policy_key", "chat_default",
                                "attempt_count", 1,
                                "output_summary", "步骤成功",
                                "usage", Map.of("prompt_tokens", 100, "completion_tokens", 40, "total_tokens", 140)
                        )
                )
        ));

        mockMvc.perform(post("/api/agent/tasks/" + taskId + "/execute")
                        .header("Authorization", "Bearer " + u.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("COMPLETED"));

        List<ModelUsageLogEntity> logs = modelUsageLogRepository.findTop50ByUserIdOrderByCreatedAtDescIdDesc(u.userId());
        List<ModelUsageLogEntity> coordLogs = logs.stream()
                .filter(l -> "coordinator_summary".equals(l.getSceneKey()))
                .toList();
        assertEquals(1, coordLogs.size());
        ModelUsageLogEntity coord = coordLogs.get(0);
        assertEquals("UNKNOWN", coord.getProviderCode());
        assertEquals("UNKNOWN", coord.getModelName());
        assertEquals(85, coord.getTotalTokens());
        int totalSum = logs.stream().filter(l -> taskId.equals(l.getAgentTaskId())).mapToInt(ModelUsageLogEntity::getTotalTokens).sum();
        assertEquals(225, totalSum);
    }

    private record AuthUser(Long userId, String username, String role, String token) {}
}
