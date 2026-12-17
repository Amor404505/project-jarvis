package com.jarvis.core;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.jarvis.core.service.AiClientService;
import org.junit.jupiter.api.MethodOrderer;
import org.junit.jupiter.api.Order;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestMethodOrder;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import java.nio.charset.StandardCharsets;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@TestPropertySource(properties = {
        "jarvis.floorplan-storage-dir=target/test-floorplans"
})
@TestMethodOrder(MethodOrderer.OrderAnnotation.class)
class SmartHomeAndFloorPlanTests {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @MockitoBean
    private AiClientService aiClientService;

    private String registerUser(String username, String displayName) throws Exception {
        String body = mockMvc.perform(post("/api/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"username\":\"" + username + "\",\"password\":\"secret123\",\"displayName\":\"" + displayName + "\"}"))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
        return objectMapper.readTree(body).get("token").asText();
    }

    @Test
    @Order(1)
    void seedOverviewAndSampleFloorPlanShouldExist() throws Exception {
        String adminToken = registerUser("sh_admin", "家居管理员");
        String body = mockMvc.perform(get("/api/smart-home/overview")
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);

        JsonNode root = objectMapper.readTree(body);
        assertEquals(11, root.get("rooms").size(), "应初始化与 docs/test.jpg 一致的 11 个房间");
        assertTrue(root.get("devices").size() >= 22, "应初始化至少 22 台虚拟 IoT 设备");
        assertEquals(8, root.get("scenes").size(), "应初始化 8 个预设家庭场景");

        JsonNode plan = root.get("activeFloorPlan");
        assertNotNull(plan);
        assertTrue(plan.get("isSample").asBoolean(), "默认户型必须明确标注为示例户型");
        assertTrue(plan.get("name").asText().contains("示例户型"), "名称必须明确注明非真实房屋");
    }

    @Test
    @Order(2)
    void controlVirtualDevicesAndTriggerPendingActionForSensitiveDevice() throws Exception {
        String adminToken = registerUser("sh_admin_2", "管理员2");
        if (adminToken.isBlank()) fail("token empty");

        // 1. 控制客厅主灯
        String lightResp = mockMvc.perform(post("/api/smart-home/devices/living_main_light/control")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"command\":{\"power\":true,\"brightness\":40,\"colorTemp\":3200},\"source\":\"3D_HOME\"}"))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);

        JsonNode lightNode = objectMapper.readTree(lightResp);
        assertTrue(lightNode.get("executed").asBoolean());
        assertFalse(lightNode.get("requiresApproval").asBoolean());
        assertEquals(40, lightNode.get("device").get("state").get("brightness").asInt());
        assertTrue(lightNode.get("device").get("isVirtual").asBoolean());

        // 2. 控制高危敏感设备（入户智能门锁）必须生成 PendingAction 且未直接解锁
        String lockResp = mockMvc.perform(post("/api/smart-home/devices/front_door_lock/control")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"command\":{\"locked\":false},\"source\":\"3D_HOME\"}"))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);

        JsonNode lockNode = objectMapper.readTree(lockResp);
        assertFalse(lockNode.get("executed").asBoolean());
        assertTrue(lockNode.get("requiresApproval").asBoolean());
        long pendingId = lockNode.get("pendingActionId").asLong();
        assertTrue(pendingId > 0);
        assertTrue(lockNode.get("device").get("state").get("locked").asBoolean(), "审批前门锁必须保持锁定");

        // 3. 普通成员（sh_admin_2 实际为第2个用户，角色为 MEMBER）自批门锁必须被 403 拦截
        mockMvc.perform(post("/api/actions/" + pendingId + "/resolve")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"approve\":true}"))
                .andExpect(status().isForbidden());

        // 4. 使用首个管理员 sh_admin 登录并批准后门锁状态生效
        String realAdminLogin = mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"username\":\"sh_admin\",\"password\":\"secret123\"}"))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
        String realAdminToken = objectMapper.readTree(realAdminLogin).get("token").asText();

        mockMvc.perform(post("/api/actions/" + pendingId + "/resolve")
                        .header("Authorization", "Bearer " + realAdminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"approve\":true}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("APPROVED"));

        String devicesAfter = mockMvc.perform(get("/api/smart-home/devices?roomCode=entryway")
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
        JsonNode entryList = objectMapper.readTree(devicesAfter);
        boolean unlocked = false;
        for (JsonNode d : entryList) {
            if ("front_door_lock".equals(d.get("deviceKey").asText())) {
                unlocked = !d.get("state").get("locked").asBoolean();
            }
        }
        assertTrue(unlocked, "审批通过后门锁应真实执行解锁");
    }

    @Test
    @Order(3)
    void activateEsportsSceneAndVerifyEnergyAggregation() throws Exception {
        String memberToken = registerUser("sh_member", "家庭成员");
        String actBody = mockMvc.perform(post("/api/smart-home/scenes/esports_mode/activate?source=WEB_UI")
                        .header("Authorization", "Bearer " + memberToken))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);

        JsonNode actNode = objectMapper.readTree(actBody);
        assertEquals("esports_mode", actNode.get("sceneKey").asText());
        assertEquals(4, actNode.get("executedCount").asInt(), "电竞房模式应联动主机/灯/空调/窗帘 4 台设备");

        String energyBody = mockMvc.perform(get("/api/smart-home/energy")
                        .header("Authorization", "Bearer " + memberToken))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
        JsonNode energy = objectMapper.readTree(energyBody);
        assertTrue(energy.get("totalPowerWatts").asDouble() > 300.0, "开启电竞主机与空调后全屋功率应大于 300W");
        assertTrue(energy.get("recentLogs").size() >= 4, "应产生可追溯的设备状态变更日志");
    }

    @Test
    @Order(4)
    void haConfigEnforcesAdminOnlyAndNeverLeaksToken() throws Exception {
        String memberToken = registerUser("sh_member_ha", "普通成员");
        // 注册首个用户在 test_order 中取决于谁是第1个用户，若上面 sh_admin 已注册，则此账号必定是 MEMBER
        mockMvc.perform(put("/api/smart-home/ha-config")
                        .header("Authorization", "Bearer " + memberToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"baseUrl\":\"http://192.168.1.50:8123\",\"accessToken\":\"ey_secret_ha_token_12345\",\"enabled\":true}"))
                .andExpect(status().isForbidden());

        // 使用已有管理员登录（sh_admin）
        String loginBody = mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"username\":\"sh_admin\",\"password\":\"secret123\"}"))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
        String adminToken = objectMapper.readTree(loginBody).get("token").asText();

        String rawHaToken = "ey_secret_ha_token_987654321";
        String putResp = mockMvc.perform(put("/api/smart-home/ha-config")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"baseUrl\":\"http://192.168.1.50:8123\",\"accessToken\":\"" + rawHaToken + "\",\"enabled\":true}"))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);

        assertFalse(putResp.contains(rawHaToken), "响应严禁泄露明文 HA Token");
        JsonNode haNode = objectMapper.readTree(putResp);
        assertTrue(haNode.get("hasToken").asBoolean());
        assertNotNull(haNode.get("tokenMask").asText());
        assertTrue(haNode.get("tokenMask").asText().contains("****"));
    }

    @Test
    @Order(5)
    void floorPlanUploadAndVersionActivationShouldWorkSafely() throws Exception {
        String loginBody = mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"username\":\"sh_admin\",\"password\":\"secret123\"}"))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
        String adminToken = objectMapper.readTree(loginBody).get("token").asText();

        MockMultipartFile file = new MockMultipartFile(
                "file", "../../evil-plan.png", "image/png", new byte[]{1, 2, 3, 4}
        );
        String uploadResp = mockMvc.perform(multipart("/api/smart-home/floor-plans/upload-image")
                        .file(file)
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
        JsonNode uploadNode = objectMapper.readTree(uploadResp);
        String storedFilename = uploadNode.get("filename").asText();
        assertFalse(storedFilename.contains(".."), "路径穿越字符必须被清洗");

        // 新建并激活自定义户型版本
        String saveResp = mockMvc.perform(post("/api/smart-home/floor-plans")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"planKey\":\"custom_v2\",\"name\":\"校准户型 v2\",\"sourceType\":\"UPLOADED_IMAGE\",\"imageRef\":\""
                                + uploadNode.get("imageUrl").asText() + "\",\"isSample\":false,\"activate\":true,\"widthMeters\":14.2,\"depthMeters\":12.0,\"stylePreset\":\"digital_twin_tech\",\"layout\":{\"calibrated\":true}}"))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);

        JsonNode saved = objectMapper.readTree(saveResp);
        assertTrue(saved.get("isActive").asBoolean());
        assertEquals("digital_twin_tech", saved.get("stylePreset").asText());

        // 切回示例户型，确保后续前端展示仍默认为示例户型
        mockMvc.perform(post("/api/smart-home/floor-plans/1/activate")
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.isSample").value(true));
    }
}
