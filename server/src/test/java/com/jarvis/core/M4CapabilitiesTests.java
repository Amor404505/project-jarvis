package com.jarvis.core;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.jarvis.core.entity.AppUser;
import com.jarvis.core.entity.ModelUsageLogEntity;
import com.jarvis.core.repository.AppUserRepository;
import com.jarvis.core.repository.ModelUsageLogRepository;
import com.jarvis.core.security.UserPrincipal;
import com.jarvis.core.service.AiClientService;
import com.jarvis.core.service.FamilyScheduleService;
import com.jarvis.core.smarthome.adapter.HomeAssistantWebSocketClient;
import com.jarvis.core.smarthome.adapter.InfraredDeviceAdapter;
import com.jarvis.core.smarthome.entity.SmartHomeDeviceEntity;
import com.jarvis.core.smarthome.entity.SmartHomeHaConfigEntity;
import com.jarvis.core.smarthome.repository.SmartHomeDeviceRepository;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class M4CapabilitiesTests {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private AppUserRepository userRepository;

    @Autowired
    private ModelUsageLogRepository usageLogRepository;

    @Autowired
    private SmartHomeDeviceRepository deviceRepository;

    @Autowired
    private FamilyScheduleService familyScheduleService;

    @Autowired
    private InfraredDeviceAdapter infraredDeviceAdapter;

    @Autowired
    private HomeAssistantWebSocketClient haWebSocketClient;

    @MockitoBean
    private AiClientService aiClientService;

    private String ensureRoleAndLogin(String username, String role) throws Exception {
        if (!userRepository.existsByUsername(username)) {
            mockMvc.perform(post("/api/auth/register")
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("{\"username\":\"" + username + "\",\"password\":\"secret123\",\"displayName\":\"" + username + "\"}"))
                    .andExpect(status().isOk());
        }
        AppUser u = userRepository.findByUsername(username).orElseThrow();
        u.setRole(role);
        userRepository.save(u);
        String body = mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"username\":\"" + username + "\",\"password\":\"secret123\"}"))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
        return objectMapper.readTree(body).get("token").asText();
    }

    @Test
    void budgetPolicyBlocksWhenDailyTokensExceededAndChildIsBlocked() throws Exception {
        String adminToken = ensureRoleAndLogin("m4_admin", "ADMIN");
        String childToken = ensureRoleAndLogin("m4_child", "CHILD");
        AppUser admin = userRepository.findByUsername("m4_admin").orElseThrow();

        // CHILD 禁止访问模型管理与智能家居控制
        mockMvc.perform(get("/api/models/providers").header("Authorization", "Bearer " + childToken))
                .andExpect(status().isForbidden());
        mockMvc.perform(post("/api/smart-home/devices/living_main_light/control")
                        .header("Authorization", "Bearer " + childToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"command\":{\"power\":true}}"))
                .andExpect(status().isForbidden());

        ModelUsageLogEntity log = new ModelUsageLogEntity();
        log.setUserId(admin.getId());
        log.setProviderCode("mock");
        log.setModelName("jarvis-mock-v1");
        log.setTotalTokens(2500);
        log.setSuccess(true);
        usageLogRepository.save(log);

        mockMvc.perform(put("/api/models/budget")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"dailyTokenLimit\":1000,\"exceedAction\":\"BLOCK\",\"enabled\":true}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.exceeded").value(true));

        // 超过预算且策略为 BLOCK -> 触发 429 熔断
        mockMvc.perform(post("/api/chat")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"message\":\"你好\"}"))
                .andExpect(status().isTooManyRequests());

        // 恢复预算策略以免影响其他用例
        mockMvc.perform(put("/api/models/budget")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"dailyTokenLimit\":500000,\"exceedAction\":\"WARN\",\"enabled\":false}"))
                .andExpect(status().isOk());
    }

    @Test
    void knowledgeSupportsXlsxMetaUpdateAndPreview() throws Exception {
        String adminToken = ensureRoleAndLogin("m4_admin", "ADMIN");
        when(aiClientService.ragParseChunk(any())).thenReturn(Map.of(
                "chunks", List.of(Map.of("chunk_index", 0, "content", "家庭设备能耗清单", "char_len", 8, "metadata", Map.of()))
        ));
        when(aiClientService.ragIndex(any())).thenReturn(Map.of("ok", true));

        String kbResp = mockMvc.perform(post("/api/knowledge/bases")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"M4家庭文档\"}"))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
        long kbId = objectMapper.readTree(kbResp).get("id").asLong();

        ByteArrayOutputStream baos = new ByteArrayOutputStream();
        try (ZipOutputStream zos = new ZipOutputStream(baos)) {
            zos.putNextEntry(new ZipEntry("xl/worksheets/sheet1.xml"));
            zos.write("<worksheet/>".getBytes(StandardCharsets.UTF_8));
            zos.closeEntry();
        }
        MockMultipartFile xlsx = new MockMultipartFile("file", "energy.xlsx",
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", baos.toByteArray());
        String docResp = mockMvc.perform(multipart("/api/knowledge/bases/" + kbId + "/documents")
                        .file(xlsx)
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.fileExt").value("xlsx"))
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
        long docId = objectMapper.readTree(docResp).get("id").asLong();

        mockMvc.perform(patch("/api/knowledge/documents/" + docId + "/meta")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"category\":\"smart_home\",\"tags\":[\"能耗\",\"设备\"]}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.category").value("smart_home"));

        mockMvc.perform(get("/api/knowledge/documents/" + docId + "/preview")
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.previewChunks[0].content").value("家庭设备能耗清单"));
    }

    @Test
    void smartHomeEnergyHistoryInfraredAndHaWsClientWork() throws Exception {
        String adminToken = ensureRoleAndLogin("m4_admin", "ADMIN");

        // 1. 能源历史接口明确标注 isSimulated=true
        String energyJson = mockMvc.perform(get("/api/smart-home/energy/history")
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
        JsonNode eNode = objectMapper.readTree(energyJson);
        assertTrue(eNode.get("isSimulated").asBoolean());
        assertTrue(eNode.get("history").size() >= 1);

        // 2. 红外适配器支持 INFRARED
        assertTrue(infraredDeviceAdapter.supports("INFRARED"));
        SmartHomeDeviceEntity irDev = new SmartHomeDeviceEntity();
        irDev.setDeviceKey("ir_tv");
        irDev.setName("红外电视");
        irDev.setDeviceType("TV");
        irDev.setRoomCode("living_room");
        irDev.setOnline(true);
        var outcome = infraredDeviceAdapter.applyControl(irDev, Map.of(), Map.of("power", true), null);
        assertTrue(Boolean.TRUE.equals(outcome.nextState().get("irSignalSent")));

        // 3. HA WS URI 与退避策略
        assertEquals("wss://ha.local:8123/api/websocket",
                HomeAssistantWebSocketClient.toWebSocketUri("https://ha.local:8123/").toString());
        assertTrue(haWebSocketClient.nextBackoffMillis(2) >= 4000L);
        assertNotNull(haWebSocketClient.statusSnapshot());
    }

    @Test
    void familyScheduleEducationAndPetVisionAuthorizationWork() throws Exception {
        String adminToken = ensureRoleAndLogin("m4_admin", "ADMIN");
        AppUser admin = userRepository.findByUsername("m4_admin").orElseThrow();
        UserPrincipal principal = new UserPrincipal(admin.getId(), admin.getUsername(), admin.getRole(), admin.getFamilyId());

        // 1. 日程提醒到点触发通知
        familyScheduleService.createEvent(principal, new FamilyScheduleService.EventCreateRequest(
                "检查门窗安全", "SECURITY", Instant.now().plusSeconds(60), Instant.now().minusSeconds(10), "NONE", null
        ));
        int dispatched = familyScheduleService.dispatchDueReminders();
        assertTrue(dispatched >= 1);
        mockMvc.perform(get("/api/family/notifications").header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].title").exists());

        // 2. 儿童教育出题、答错入错题本、家长总览
        String profResp = mockMvc.perform(post("/api/education/profiles")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"childName\":\"小明\",\"ageYears\":9,\"gradeLevel\":\"三年级\",\"dailyLimitMinutes\":45}"))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
        long profileId = objectMapper.readTree(profResp).get("id").asLong();

        String exResp = mockMvc.perform(post("/api/education/exercises/generate")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"profileId\":" + profileId + ",\"subject\":\"ENGLISH\"}"))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
        long exId = objectMapper.readTree(exResp).get("id").asLong();

        mockMvc.perform(post("/api/education/exercises/" + exId + "/submit")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"answer\":\"香蕉\",\"spentMinutes\":2}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.isCorrect").value(false));

        mockMvc.perform(get("/api/education/mistakes?profileId=" + profileId)
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].studentAnswer").value("香蕉"));

        // 3. 宠物视觉未授权默认拦截（403）
        mockMvc.perform(post("/api/vision/pet/analyze/living_cam")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"frame_hint\":\"eating\"}"))
                .andExpect(status().isForbidden());
    }
}
