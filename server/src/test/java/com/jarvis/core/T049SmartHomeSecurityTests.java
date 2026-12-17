package com.jarvis.core;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.jarvis.core.entity.AppUser;
import com.jarvis.core.entity.PendingAction;
import com.jarvis.core.repository.AppUserRepository;
import com.jarvis.core.repository.PendingActionRepository;
import com.jarvis.core.security.UserPrincipal;
import com.jarvis.core.service.AiClientService;
import com.jarvis.core.service.ApiKeyCryptoService;
import com.jarvis.core.service.ChatService;
import com.jarvis.core.service.WorkspaceService;
import com.jarvis.core.smarthome.adapter.HomeAssistantAdapter;
import com.jarvis.core.smarthome.entity.SmartHomeDeviceEntity;
import com.jarvis.core.smarthome.entity.SmartHomeHaConfigEntity;
import com.jarvis.core.smarthome.repository.SmartHomeDeviceRepository;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.web.server.ResponseStatusException;

import java.net.http.HttpClient;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class T049SmartHomeSecurityTests {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private AppUserRepository userRepository;

    @Autowired
    private PendingActionRepository pendingActionRepository;

    @Autowired
    private SmartHomeDeviceRepository deviceRepository;

    @Autowired
    private WorkspaceService workspaceService;

    @Autowired
    private ChatService chatService;

    @Autowired
    private ApiKeyCryptoService cryptoService;

    @MockitoBean
    private AiClientService aiClientService;

    private String ensureUserAndLogin(String username, String role) throws Exception {
        if (!userRepository.existsByUsername(username)) {
            mockMvc.perform(post("/api/auth/register")
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("{\"username\":\"" + username + "\",\"password\":\"secret123\",\"displayName\":\"" + username + "\"}"))
                    .andExpect(status().isOk());
        }
        AppUser user = userRepository.findByUsername(username).orElseThrow();
        if (!role.equalsIgnoreCase(user.getRole())) {
            user.setRole(role);
            userRepository.save(user);
        }
        String resp = mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"username\":\"" + username + "\",\"password\":\"secret123\"}"))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        return objectMapper.readTree(resp).get("token").asText();
    }

    private void resetDeviceOnlineAndLockState(String deviceKey, boolean online, Map<String, Object> state) throws Exception {
        SmartHomeDeviceEntity dev = deviceRepository.findByDeviceKey(deviceKey).orElseThrow();
        dev.setOnline(online);
        dev.setDeviceStatus(online ? "ONLINE" : "OFFLINE");
        dev.setEnabled(true);
        dev.setStateJson(objectMapper.writeValueAsString(state));
        deviceRepository.save(dev);
    }

    @Test
    void memberCannotSelfApproveDoorLockOrMainBreakerButAdminCanApproveCrossUser() throws Exception {
        String adminToken = ensureUserAndLogin("t049_admin", "ADMIN");
        String memberToken = ensureUserAndLogin("t049_member", "MEMBER");

        resetDeviceOnlineAndLockState("front_door_lock", true, Map.of("locked", true, "batteryPct", 90));
        resetDeviceOnlineAndLockState("main_breaker", true, Map.of("breakerClosed", true, "voltage", 220.4));

        // 1. MEMBER 申请解锁入户门锁，生成待审批单
        String lockResp = mockMvc.perform(post("/api/smart-home/devices/front_door_lock/control")
                        .header("Authorization", "Bearer " + memberToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"command\":{\"locked\":false},\"source\":\"WEB_UI\"}"))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        long lockPendingId = objectMapper.readTree(lockResp).get("pendingActionId").asLong();

        // 2. MEMBER 尝试自批门锁 -> 必须 403 且门锁维持锁定
        mockMvc.perform(post("/api/actions/" + lockPendingId + "/resolve")
                        .header("Authorization", "Bearer " + memberToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"approve\":true}"))
                .andExpect(status().isForbidden());
        SmartHomeDeviceEntity lockAfterMemberAttempt = deviceRepository.findByDeviceKey("front_door_lock").orElseThrow();
        assertTrue(objectMapper.readTree(lockAfterMemberAttempt.getStateJson()).get("locked").asBoolean());

        // 3. ADMIN 列表可见 MEMBER 发起的高危待审批并可代批执行
        String adminPendingJson = mockMvc.perform(get("/api/actions/pending")
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        assertTrue(adminPendingJson.contains("front_door_lock"));

        mockMvc.perform(post("/api/actions/" + lockPendingId + "/resolve")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"approve\":true}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("APPROVED"))
                .andExpect(jsonPath("$.approvedByUsername").value("t049_admin"));

        SmartHomeDeviceEntity lockAfterAdmin = deviceRepository.findByDeviceKey("front_door_lock").orElseThrow();
        assertFalse(objectMapper.readTree(lockAfterAdmin.getStateJson()).get("locked").asBoolean());

        // 4. MEMBER 申请断闸 main_breaker 也禁止自批
        String breakerResp = mockMvc.perform(post("/api/smart-home/devices/main_breaker/control")
                        .header("Authorization", "Bearer " + memberToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"command\":{\"breakerClosed\":false},\"source\":\"WEB_UI\"}"))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        long breakerPendingId = objectMapper.readTree(breakerResp).get("pendingActionId").asLong();

        mockMvc.perform(post("/api/actions/" + breakerPendingId + "/resolve")
                        .header("Authorization", "Bearer " + memberToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"approve\":true}"))
                .andExpect(status().isForbidden());
        // MEMBER 可以自行撤销自己的申请
        mockMvc.perform(post("/api/actions/" + breakerPendingId + "/resolve")
                        .header("Authorization", "Bearer " + memberToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"approve\":false}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("REJECTED"));
    }

    @Test
    void expiredPendingActionIsRejectedWith410AndMarkedExpired() throws Exception {
        String adminToken = ensureUserAndLogin("t049_admin", "ADMIN");
        resetDeviceOnlineAndLockState("front_door_lock", true, Map.of("locked", true, "batteryPct", 90));

        String lockResp = mockMvc.perform(post("/api/smart-home/devices/front_door_lock/control")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"command\":{\"locked\":false},\"source\":\"WEB_UI\"}"))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        long pendingId = objectMapper.readTree(lockResp).get("pendingActionId").asLong();

        PendingAction action = pendingActionRepository.findById(pendingId).orElseThrow();
        action.setExpiresAt(Instant.now().minusSeconds(30));
        pendingActionRepository.save(action);

        mockMvc.perform(post("/api/actions/" + pendingId + "/resolve")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"approve\":true}"))
                .andExpect(status().isGone());

        PendingAction reloaded = pendingActionRepository.findById(pendingId).orElseThrow();
        assertEquals("EXPIRED", reloaded.getStatus());
        SmartHomeDeviceEntity lock = deviceRepository.findByDeviceKey("front_door_lock").orElseThrow();
        assertTrue(objectMapper.readTree(lock.getStateJson()).get("locked").asBoolean());
    }

    @Test
    void concurrentApprovalAllowsOnlyOneWinnerAndDuplicateRequestsReusePending() throws Exception {
        String adminToken = ensureUserAndLogin("t049_admin", "ADMIN");
        resetDeviceOnlineAndLockState("front_door_lock", true, Map.of("locked", true, "batteryPct", 90));

        // 同设备连续发起两次请求应复用同一 PENDING 单据
        String resp1 = mockMvc.perform(post("/api/smart-home/devices/front_door_lock/control")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"command\":{\"locked\":false},\"source\":\"WEB_UI\"}"))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        String resp2 = mockMvc.perform(post("/api/smart-home/devices/front_door_lock/control")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"command\":{\"locked\":false},\"source\":\"WEB_UI\"}"))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        long id1 = objectMapper.readTree(resp1).get("pendingActionId").asLong();
        long id2 = objectMapper.readTree(resp2).get("pendingActionId").asLong();
        assertEquals(id1, id2, "同设备连续发起高危控制应复用未过期待审批单");

        AppUser admin = userRepository.findByUsername("t049_admin").orElseThrow();
        UserPrincipal principal = new UserPrincipal(admin.getId(), admin.getUsername(), admin.getRole(), admin.getFamilyId());

        int threads = 4;
        CountDownLatch startGate = new CountDownLatch(1);
        ExecutorService pool = Executors.newFixedThreadPool(threads);
        List<Future<Integer>> futures = new ArrayList<>();
        for (int i = 0; i < threads; i++) {
            futures.add(pool.submit(() -> {
                startGate.await(5, TimeUnit.SECONDS);
                try {
                    workspaceService.resolveAction(principal, id1, true);
                    return 200;
                } catch (ResponseStatusException ex) {
                    return ex.getStatusCode().value();
                }
            }));
        }
        startGate.countDown();
        List<Integer> codes = Collections.synchronizedList(new ArrayList<>());
        for (Future<Integer> f : futures) {
            codes.add(f.get(10, TimeUnit.SECONDS));
        }
        pool.shutdownNow();

        long okCount = codes.stream().filter(c -> c == 200).count();
        assertEquals(1L, okCount, "并发审批同一待确认单只能有 1 个线程成功，实际：" + codes);
        assertEquals("APPROVED", pendingActionRepository.findById(id1).orElseThrow().getStatus());
    }

    @Test
    void offlineDeviceIsRejectedAndFailedExecutionMarksPendingActionFailed() throws Exception {
        String adminToken = ensureUserAndLogin("t049_admin", "ADMIN");
        resetDeviceOnlineAndLockState("living_main_light", false, Map.of("power", false, "brightness", 60));

        // 1. 离线普通设备控制必须拒绝（409）且不得翻转回 online=true
        mockMvc.perform(post("/api/smart-home/devices/living_main_light/control")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"command\":{\"power\":true,\"brightness\":90},\"source\":\"WEB_UI\"}"))
                .andExpect(status().isConflict());
        SmartHomeDeviceEntity lightAfter = deviceRepository.findByDeviceKey("living_main_light").orElseThrow();
        assertFalse(lightAfter.isOnline(), "离线设备不得在控制失败后被篡改为在线");
        resetDeviceOnlineAndLockState("living_main_light", true, Map.of("power", false, "brightness", 60));

        // 2. 门锁建单时在线，批准前变成离线 -> 批准执行失败后单据必须标 FAILED（绝非 APPROVED）
        resetDeviceOnlineAndLockState("front_door_lock", true, Map.of("locked", true, "batteryPct", 90));
        String lockResp = mockMvc.perform(post("/api/smart-home/devices/front_door_lock/control")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"command\":{\"locked\":false},\"source\":\"WEB_UI\"}"))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        long pendingId = objectMapper.readTree(lockResp).get("pendingActionId").asLong();

        resetDeviceOnlineAndLockState("front_door_lock", false, Map.of("locked", true, "batteryPct", 90));
        mockMvc.perform(post("/api/actions/" + pendingId + "/resolve")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"approve\":true}"))
                .andExpect(status().isConflict());

        PendingAction failedAction = pendingActionRepository.findById(pendingId).orElseThrow();
        assertEquals("FAILED", failedAction.getStatus(), "执行失败的审批单绝不允许标记为 APPROVED");
        assertNotNull(failedAction.getExecutionResult());
        assertTrue(failedAction.getExecutionResult().contains("执行失败"));
        resetDeviceOnlineAndLockState("front_door_lock", true, Map.of("locked", true, "batteryPct", 90));
    }

    @Test
    void homeAssistantAdapterHonorsVerifySslAndSafeNumericParsing() {
        HomeAssistantAdapter adapter = new HomeAssistantAdapter(cryptoService, objectMapper);
        SmartHomeHaConfigEntity strictCfg = new SmartHomeHaConfigEntity();
        strictCfg.setVerifySsl(true);
        SmartHomeHaConfigEntity relaxedCfg = new SmartHomeHaConfigEntity();
        relaxedCfg.setVerifySsl(false);

        HttpClient strictClient = adapter.resolveHttpClient(strictCfg);
        HttpClient relaxedClient = adapter.resolveHttpClient(relaxedCfg);
        assertNotSame(strictClient, relaxedClient, "verifySsl=false 应使用独立非严格 SSL 客户端");
        assertEquals(75, HomeAssistantAdapter.parseBoundedInt("75", "brightness", 0, 100));
        assertEquals(100, HomeAssistantAdapter.parseBoundedInt(150, "brightness", 0, 100));
        ResponseStatusException badReq = assertThrows(
                ResponseStatusException.class,
                () -> HomeAssistantAdapter.parseBoundedInt("not-a-num", "brightness", 0, 100)
        );
        assertEquals(HttpStatus.BAD_REQUEST, badReq.getStatusCode());
    }

    @Test
    void voiceContextIncludesSmartHomeSummary() throws Exception {
        ensureUserAndLogin("t049_admin", "ADMIN");
        AppUser admin = userRepository.findByUsername("t049_admin").orElseThrow();
        UserPrincipal principal = new UserPrincipal(admin.getId(), admin.getUsername(), admin.getRole(), admin.getFamilyId());

        ChatService.PreparedVoiceContext ctx = chatService.loadVoiceContext(principal, null, null);
        assertNotNull(ctx.routeParams());
        Object summaryObj = ctx.routeParams().get("smart_home_summary");
        assertInstanceOf(Map.class, summaryObj, "loadVoiceContext 必须注入 smart_home_summary");
        JsonNode summary = objectMapper.valueToTree(summaryObj);
        assertEquals(11, summary.get("rooms").size());
        assertTrue(summary.get("devices").size() >= 22);
        assertEquals(8, summary.get("scenes").size());
    }
}
