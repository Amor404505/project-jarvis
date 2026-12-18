package com.jarvis.core;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.jarvis.core.config.JarvisProperties;
import com.jarvis.core.dto.ApiDtos.AiChatResponse;
import com.jarvis.core.dto.ApiDtos.AiPendingConfirmation;
import com.jarvis.core.entity.AgentTaskEntity;
import com.jarvis.core.entity.AgentTaskStepEntity;
import com.jarvis.core.entity.AppUser;
import com.jarvis.core.entity.AuditLog;
import com.jarvis.core.entity.PendingAction;
import com.jarvis.core.repository.AgentTaskRepository;
import com.jarvis.core.repository.AgentTaskStepRepository;
import com.jarvis.core.repository.AgentToolConfigRepository;
import com.jarvis.core.repository.AppUserRepository;
import com.jarvis.core.repository.AuditLogRepository;
import com.jarvis.core.repository.KnowledgeBaseRepository;
import com.jarvis.core.repository.PendingActionRepository;
import com.jarvis.core.service.AiClientService;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.annotation.DirtiesContext;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.web.server.ResponseStatusException;

import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.net.ServerSocket;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicReference;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@DirtiesContext(classMode = DirtiesContext.ClassMode.AFTER_CLASS)
class AgentCoreTests {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private AppUserRepository appUserRepository;

    @Autowired
    private AgentToolConfigRepository agentToolConfigRepository;

    @Autowired
    private AgentTaskRepository agentTaskRepository;

    @Autowired
    private AgentTaskStepRepository agentTaskStepRepository;

    @Autowired
    private PendingActionRepository pendingActionRepository;

    @Autowired
    private KnowledgeBaseRepository knowledgeBaseRepository;

    @Autowired
    private AuditLogRepository auditLogRepository;

    @MockitoBean
    private AiClientService aiClientService;

    @BeforeEach
    void resetState() {
        agentTaskStepRepository.deleteAll();
        agentTaskRepository.deleteAll();
        pendingActionRepository.deleteAll();
        knowledgeBaseRepository.deleteAll();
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
        return new AuthUser(user.getId(), uniqueName, token);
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

    @Test
    void toolSeedQueryAdminUpdateToggleMemberForbiddenAndSensitiveDowngradeBlocked() throws Exception {
        AuthUser admin = registerUser("tool_admin", "ADMIN");
        AuthUser member = registerUser("tool_member", "MEMBER");

        // 1. 普通成员与管理员均可查询内置种子工具（原11个 + M07智能家居4个 + 延时控制3个 = 18个）
        String listJson = mockMvc.perform(get("/api/tools")
                        .header("Authorization", "Bearer " + member.token()))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
        JsonNode tools = objectMapper.readTree(listJson);
        assertEquals(18, tools.size());

        boolean hasSearchKnowledge = false;
        boolean hasListProjectTasks = false;
        boolean sensitiveIsProtected = false;
        for (JsonNode tool : tools) {
            String name = tool.get("toolName").asText();
            if ("search_knowledge".equals(name)) {
                hasSearchKnowledge = true;
                assertEquals("READ_ONLY", tool.get("riskLevel").asText());
            } else if ("list_project_tasks".equals(name)) {
                hasListProjectTasks = true;
                assertEquals("READ_ONLY", tool.get("riskLevel").asText());
            } else if ("request_sensitive_action".equals(name)) {
                sensitiveIsProtected = true;
                assertEquals("SENSITIVE", tool.get("riskLevel").asText());
            }
        }
        assertTrue(hasSearchKnowledge);
        assertTrue(hasListProjectTasks);
        assertTrue(sensitiveIsProtected);

        // 2. MEMBER 修改或开关工具严格返回 403 FORBIDDEN
        mockMvc.perform(put("/api/tools/web_search")
                        .header("Authorization", "Bearer " + member.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"timeoutSeconds\":30}"))
                .andExpect(status().isForbidden());

        mockMvc.perform(patch("/api/tools/web_search/toggle")
                        .header("Authorization", "Bearer " + member.token()))
                .andExpect(status().isForbidden());

        // 3. 禁止将 request_sensitive_action 降级为非 SENSITIVE
        mockMvc.perform(put("/api/tools/request_sensitive_action")
                        .header("Authorization", "Bearer " + admin.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"riskLevel\":\"READ_ONLY\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("不允许将敏感拦截工具 request_sensitive_action 降级为非 SENSITIVE"));

        // 4. ADMIN 修改超范围超时自动限幅到 1..120 并写审计日志
        mockMvc.perform(put("/api/tools/web_search")
                        .header("Authorization", "Bearer " + admin.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"displayName\":\"联网实时搜索\",\"timeoutSeconds\":999}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.displayName").value("联网实时搜索"))
                .andExpect(jsonPath("$.timeoutSeconds").value(120));

        mockMvc.perform(put("/api/tools/web_search")
                        .header("Authorization", "Bearer " + admin.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"timeoutSeconds\":0}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.timeoutSeconds").value(1));

        // 5. ADMIN 开关工具
        mockMvc.perform(patch("/api/tools/web_search/toggle")
                        .header("Authorization", "Bearer " + admin.token()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.enabled").value(false));

        List<AuditLog> adminLogs = auditLogRepository.findTop50ByUserIdOrderByCreatedAtDesc(admin.userId());
        assertTrue(adminLogs.stream().anyMatch(l -> "TOOL_CONFIG_UPDATE".equals(l.getAction())));
        assertTrue(adminLogs.stream().anyMatch(l -> "TOOL_CONFIG_TOGGLE".equals(l.getAction())));

        // 6. 验证 ChatService 可选注入 tool_configs 且不影响 M1 对话
        when(aiClientService.chat(any())).thenReturn(new AiChatResponse(
                "M1 对话回归正常",
                "mock",
                "jarvis-mock-v1",
                List.of(),
                List.of(),
                List.of()
        ));
        mockMvc.perform(post("/api/chat")
                        .header("Authorization", "Bearer " + member.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"message\":\"你好\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.reply").value("M1 对话回归正常"));

        @SuppressWarnings("unchecked")
        ArgumentCaptor<Map<String, Object>> chatCaptor = ArgumentCaptor.forClass(Map.class);
        verify(aiClientService).chat(chatCaptor.capture());
        assertNotNull(chatCaptor.getValue().get("tool_configs"));
        assertTrue(((List<?>) chatCaptor.getValue().get("tool_configs")).size() == 18);
    }

    @Test
    void createTaskValidatesKbOwnershipPersistsDagAndCreatesPendingAction() throws Exception {
        AuthUser alice = registerUser("dag_alice", "ADMIN");
        AuthUser bob = registerUser("dag_bob", "MEMBER");

        long aliceKbId = createKb(alice.token(), "Alice私有知识库");
        long bobKbId = createKb(bob.token(), "Bob私有知识库");

        // 1. 跨用户引用知识库必须返回 403，且不得调用 AI 服务
        mockMvc.perform(post("/api/agent/tasks")
                        .header("Authorization", "Bearer " + alice.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "goal": "尝试读取他人知识库",
                                  "kbIds": [%d]
                                }
                                """.formatted(bobKbId)))
                .andExpect(status().isForbidden());
        verify(aiClientService, never()).agentPlan(any());

        // 2. 创建带敏感根步骤（使用 Python 真实字段名 plan_summary / input_payload / tool_hints）-> 生成 PendingAction，步骤与任务均为 WAITING_APPROVAL
        when(aiClientService.agentPlan(any())).thenReturn(Map.of(
                "intent_type", "COMPLEX_DAG",
                "execution_mode", "DAG",
                "plan_summary", "需先批准打开门禁，再记录日志",
                "steps", List.of(
                        Map.of(
                                "step_key", "s1_unlock",
                                "title", "请求开门敏感操作",
                                "agent_role", "EXECUTOR",
                                "priority", 10,
                                "depends_on", List.of(),
                                "requires_approval", true,
                                "tool_hints", List.of("request_sensitive_action"),
                                "input_payload", Map.of("action_type", "UNLOCK_DOOR", "approval_description", "确认打开玄关智能门锁")
                        ),
                        Map.of(
                                "step_key", "s2_verify",
                                "title", "核验门锁状态并汇总",
                                "agent_role", "VERIFIER",
                                "priority", 20,
                                "depends_on", List.of("s1_unlock"),
                                "requires_approval", false,
                                "tool_hints", List.of("list_project_tasks"),
                                "input_payload", Map.of("instruction", "核验门锁开关状态")
                        )
                )
        ));

        String createResp = mockMvc.perform(post("/api/agent/tasks")
                        .header("Authorization", "Bearer " + alice.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "goal": "打开大门并记录核验日志",
                                  "kbIds": [%d],
                                  "entryChannel": "WEB_CHAT"
                                }
                                """.formatted(aliceKbId)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("WAITING_APPROVAL"))
                .andExpect(jsonPath("$.executionMode").value("DAG"))
                .andExpect(jsonPath("$.steps[0].stepKey").value("s1_unlock"))
                .andExpect(jsonPath("$.steps[0].status").value("WAITING_APPROVAL"))
                .andExpect(jsonPath("$.steps[0].requiresApproval").value(true))
                .andExpect(jsonPath("$.steps[0].pendingActionId").isNumber())
                .andExpect(jsonPath("$.steps[1].stepKey").value("s2_verify"))
                .andExpect(jsonPath("$.steps[1].status").value("PENDING"))
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);

        JsonNode createdNode = objectMapper.readTree(createResp);
        long taskId = createdNode.get("id").asLong();
        long pendingActionId = createdNode.get("steps").get(0).get("pendingActionId").asLong();
        assertEquals("需先批准打开门禁，再记录日志", createdNode.get("finalSummary").asText());
        assertTrue(createdNode.get("steps").get(0).get("inputJson").asText().contains("UNLOCK_DOOR"));
        assertTrue(createdNode.get("steps").get(0).get("inputJson").asText().contains("request_sensitive_action"));
        assertTrue(createdNode.get("steps").get(1).get("inputJson").asText().contains("list_project_tasks"));

        PendingAction action = pendingActionRepository.findById(pendingActionId).orElseThrow();
        assertEquals("PENDING", action.getStatus());
        assertEquals("UNLOCK_DOOR", action.getActionType());
        assertEquals(alice.userId(), action.getUserId());

        // 3. 跨用户隔离：Bob 不能查看或控制 Alice 的任务
        mockMvc.perform(get("/api/agent/tasks/" + taskId)
                        .header("Authorization", "Bearer " + bob.token()))
                .andExpect(status().isForbidden());

        mockMvc.perform(post("/api/agent/tasks/" + taskId + "/pause")
                        .header("Authorization", "Bearer " + bob.token()))
                .andExpect(status().isForbidden());

        mockMvc.perform(get("/api/agent/tasks")
                        .header("Authorization", "Bearer " + bob.token()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(0));

        // 4. 校验 pause -> resume 绝不能跳过未批准步骤
        mockMvc.perform(post("/api/agent/tasks/" + taskId + "/pause")
                        .header("Authorization", "Bearer " + alice.token()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("PAUSED"));

        mockMvc.perform(post("/api/agent/tasks/" + taskId + "/resume")
                        .header("Authorization", "Bearer " + alice.token()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("WAITING_APPROVAL"))
                .andExpect(jsonPath("$.steps[0].status").value("WAITING_APPROVAL"));

        // 5. 通过 /api/workspace/pending-actions/{id}/resolve 批准审批 -> 驱动步骤转 READY，任务转 RUNNING
        mockMvc.perform(post("/api/workspace/pending-actions/" + pendingActionId + "/resolve")
                        .header("Authorization", "Bearer " + alice.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"approve\":true}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("APPROVED"));

        mockMvc.perform(get("/api/agent/tasks/" + taskId)
                        .header("Authorization", "Bearer " + alice.token()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("RUNNING"))
                .andExpect(jsonPath("$.steps[0].status").value("READY"))
                .andExpect(jsonPath("$.steps[1].status").value("PENDING"));

        // 6. 取消任务 -> 任务与未完成步骤均为 CANCELLED，且禁止再重试
        mockMvc.perform(post("/api/agent/tasks/" + taskId + "/cancel")
                        .header("Authorization", "Bearer " + alice.token()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("CANCELLED"))
                .andExpect(jsonPath("$.steps[0].status").value("CANCELLED"))
                .andExpect(jsonPath("$.steps[1].status").value("CANCELLED"));
    }

    @Test
    void rejectApprovalMarksStepFailedAndRetryTransitionsFailedStepToReady() throws Exception {
        AuthUser user = registerUser("reject_user", "MEMBER");

        when(aiClientService.agentPlan(any())).thenReturn(Map.of(
                "intent_type", "COMPLEX_DAG",
                "execution_mode", "DAG",
                "steps", List.of(
                        Map.of(
                                "step_key", "s_shutdown",
                                "title", "关闭工作站电源",
                                "agent_role", "EXECUTOR",
                                "depends_on", List.of(),
                                "requires_approval", true,
                                "max_attempts", 2,
                                "input", Map.of("action_type", "SHUTDOWN_PC", "description", "确认关闭主力工作站")
                        )
                )
        ));

        String resp = mockMvc.perform(post("/api/agent/tasks")
                        .header("Authorization", "Bearer " + user.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"goal\":\"关闭工作站\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("WAITING_APPROVAL"))
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);

        JsonNode node = objectMapper.readTree(resp);
        long taskId = node.get("id").asLong();
        long actionId = node.get("steps").get(0).get("pendingActionId").asLong();

        // 1. 拒绝审批 -> 步骤变为 FAILED（含中文原因），任务变为 FAILED，写审计日志
        mockMvc.perform(post("/api/workspace/pending-actions/" + actionId + "/resolve")
                        .header("Authorization", "Bearer " + user.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"approve\":false}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("REJECTED"));

        mockMvc.perform(get("/api/agent/tasks/" + taskId)
                        .header("Authorization", "Bearer " + user.token()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("FAILED"))
                .andExpect(jsonPath("$.steps[0].status").value("FAILED"))
                .andExpect(jsonPath("$.steps[0].errorMessage").value("用户拒绝敏感操作审批"));

        List<AuditLog> logs = auditLogRepository.findTop50ByUserIdOrderByCreatedAtDesc(user.userId());
        assertTrue(logs.stream().anyMatch(l -> "AGENT_STEP_APPROVAL_REJECTED".equals(l.getAction())));

        // 2. 对被拒的敏感步骤执行 retry -> 绝不绕过审批，重新生成 PendingAction 并进入 WAITING_APPROVAL
        mockMvc.perform(post("/api/agent/tasks/" + taskId + "/steps/s_shutdown/retry")
                        .header("Authorization", "Bearer " + user.token()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("WAITING_APPROVAL"))
                .andExpect(jsonPath("$.steps[0].status").value("WAITING_APPROVAL"))
                .andExpect(jsonPath("$.steps[0].attemptCount").value(1));

        AgentTaskStepEntity retriedStep = agentTaskStepRepository.findByTaskIdAndStepKey(taskId, "s_shutdown").orElseThrow();
        assertNotNull(retriedStep.getPendingActionId());
        assertNotEquals(actionId, retriedStep.getPendingActionId());

        // 批准重新生成的 PendingAction 后方进入 READY / RUNNING
        mockMvc.perform(post("/api/workspace/pending-actions/" + retriedStep.getPendingActionId() + "/resolve")
                        .header("Authorization", "Bearer " + user.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"approve\":true}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("APPROVED"));

        mockMvc.perform(get("/api/agent/tasks/" + taskId)
                        .header("Authorization", "Bearer " + user.token()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("RUNNING"))
                .andExpect(jsonPath("$.steps[0].status").value("READY"));

        // 3. 再次将步骤设为 FAILED 且超过 maxAttempts 时禁止重试
        AgentTaskStepEntity step = agentTaskStepRepository.findByTaskIdAndStepKey(taskId, "s_shutdown").orElseThrow();
        step.setStatus("FAILED");
        step.setAttemptCount(2);
        agentTaskStepRepository.save(step);

        mockMvc.perform(post("/api/agent/tasks/" + taskId + "/steps/s_shutdown/retry")
                        .header("Authorization", "Bearer " + user.token()))
                .andExpect(status().isBadRequest());

        // 4. 取消后禁止再重试
        mockMvc.perform(post("/api/agent/tasks/" + taskId + "/cancel")
                        .header("Authorization", "Bearer " + user.token()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("CANCELLED"));

        AgentTaskEntity cancelledTask = agentTaskRepository.findById(taskId).orElseThrow();
        assertEquals("CANCELLED", cancelledTask.getStatus());

        mockMvc.perform(post("/api/agent/tasks/" + taskId + "/steps/s_shutdown/retry")
                        .header("Authorization", "Bearer " + user.token()))
                .andExpect(status().isBadRequest());
    }

    @Test
    void m1LegacyChatAndActionResolveRemainCompatible() throws Exception {
        AuthUser user = registerUser("m1_compat", "ADMIN");
        when(aiClientService.chat(any())).thenReturn(new AiChatResponse(
                "需要您确认敏感操作。",
                "mock",
                "jarvis-mock-v1",
                List.of(),
                List.of(),
                List.of(new AiPendingConfirmation("m1_act", "UNLOCK_DOOR", "M1 传统开门确认", Map.of()))
        ));

        String chatResp = mockMvc.perform(post("/api/chat")
                        .header("Authorization", "Bearer " + user.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"message\":\"开门\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.pendingActions[0].actionType").value("UNLOCK_DOOR"))
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);

        long actionId = objectMapper.readTree(chatResp).get("pendingActions").get(0).get("id").asLong();

        mockMvc.perform(post("/api/actions/" + actionId + "/resolve")
                        .header("Authorization", "Bearer " + user.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"approve\":true}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("APPROVED"));
    }

    @Test
    void realAiClientServiceSendsAgentIntentAndPlanWithInternalTokenAndChineseErrors() throws Exception {
        AtomicReference<String> intentToken = new AtomicReference<>();
        AtomicReference<String> planToken = new AtomicReference<>();

        HttpServer mockAiServer = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        try {
            mockAiServer.createContext("/v1/agent/intent", exchange -> {
                intentToken.set(exchange.getRequestHeaders().getFirst("X-Internal-Token"));
                byte[] respBytes = "{\"intent_type\":\"COMPLEX_DAG\",\"execution_mode\":\"DAG\"}".getBytes(StandardCharsets.UTF_8);
                exchange.getResponseHeaders().add("Content-Type", "application/json");
                exchange.sendResponseHeaders(200, respBytes.length);
                try (OutputStream os = exchange.getResponseBody()) {
                    os.write(respBytes);
                }
            });
            mockAiServer.createContext("/v1/agent/plan", exchange -> {
                planToken.set(exchange.getRequestHeaders().getFirst("X-Internal-Token"));
                String body = new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8);
                if (body.contains("trigger_403")) {
                    byte[] err = "{\"detail\":\"invalid internal token\"}".getBytes(StandardCharsets.UTF_8);
                    exchange.getResponseHeaders().add("Content-Type", "application/json");
                    exchange.sendResponseHeaders(403, err.length);
                    try (OutputStream os = exchange.getResponseBody()) {
                        os.write(err);
                    }
                    return;
                }
                byte[] respBytes = "{\"intent_type\":\"COMPLEX_DAG\",\"execution_mode\":\"DAG\",\"steps\":[]}".getBytes(StandardCharsets.UTF_8);
                exchange.getResponseHeaders().add("Content-Type", "application/json");
                exchange.sendResponseHeaders(200, respBytes.length);
                try (OutputStream os = exchange.getResponseBody()) {
                    os.write(respBytes);
                }
            });
            mockAiServer.start();

            int port = mockAiServer.getAddress().getPort();
            JarvisProperties props = new JarvisProperties(
                    "test-secret-key-with-more-than-32-characters-123456",
                    3600000L,
                    "http://127.0.0.1:" + port,
                    "expected-agent-token"
            );
            AiClientService realClient = new AiClientService(props, objectMapper);

            Map<String, Object> intentResp = realClient.agentIntent(Map.of("goal", "整理项目进度"));
            assertEquals("COMPLEX_DAG", intentResp.get("intent_type"));
            assertEquals("expected-agent-token", intentToken.get());

            Map<String, Object> planResp = realClient.agentPlan(Map.of("goal", "整理项目进度"));
            assertEquals("DAG", planResp.get("execution_mode"));
            assertEquals("expected-agent-token", planToken.get());

            ResponseStatusException authEx = assertThrows(
                    ResponseStatusException.class,
                    () -> realClient.agentPlan(Map.of("goal", "trigger_403"))
            );
            assertEquals(HttpStatus.FORBIDDEN, authEx.getStatusCode());
            assertTrue(authEx.getReason() != null && authEx.getReason().contains("AI 服务内部鉴权失败"));
        } finally {
            mockAiServer.stop(0);
        }

        int unusedPort;
        try (ServerSocket socket = new ServerSocket(0)) {
            unusedPort = socket.getLocalPort();
        }
        JarvisProperties unreachableProps = new JarvisProperties(
                "test-secret-key-with-more-than-32-characters-123456",
                3600000L,
                "http://127.0.0.1:" + unusedPort,
                "expected-agent-token"
        );
        AiClientService unreachableClient = new AiClientService(unreachableProps, objectMapper);
        IllegalStateException connEx = assertThrows(
                IllegalStateException.class,
                () -> unreachableClient.agentPlan(Map.of("goal", "test"))
        );
        assertTrue(connEx.getMessage().contains("AI 服务Agent 任务规划接口调用异常"));
    }

    private record AuthUser(Long userId, String username, String token) {}
}
