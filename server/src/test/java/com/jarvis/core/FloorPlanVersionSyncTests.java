package com.jarvis.core;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.jarvis.core.service.AiClientService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.annotation.DirtiesContext;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import java.nio.charset.StandardCharsets;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest(properties = "spring.datasource.url=jdbc:h2:mem:jarvis_fpv_test;DB_CLOSE_DELAY=-1")
@AutoConfigureMockMvc
@ActiveProfiles("test")
class FloorPlanVersionSyncTests {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @MockitoBean
    private AiClientService aiClientService;

    private String register(String username, String displayName) throws Exception {
        String body = mockMvc.perform(post("/api/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"username\":\"" + username + "\",\"password\":\"secret123\",\"displayName\":\"" + displayName + "\"}"))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
        return objectMapper.readTree(body).get("token").asText();
    }

    @Test
    void versionSnapshotsConflictCheckRestoreAndDeviceBindingsShouldWork() throws Exception {
        String adminToken = register("fpv_admin", "户型管理员");
        String memberToken = register("fpv_member", "普通家庭成员");

        // 1. 保存 v1（使用自定义 planKey，不影响 id=1 的 sample_test_jpg_v1）
        String v1Resp = mockMvc.perform(post("/api/smart-home/floor-plans")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"planKey\":\"real_4br_test\",\"name\":\"真实四室两厅两卫\",\"sourceType\":\"CUSTOM_JSON\",\"isSample\":false,\"activate\":true,\"widthMeters\":11.6,\"depthMeters\":13.6,\"stylePreset\":\"modern_warm\",\"changeSummary\":\"初始化真实户型\",\"layout\":{\"schemaVersion\":\"jarvis.house.v2\",\"rooms\":[{\"roomId\":\"living_room\",\"floorMaterial\":\"marble\"}]}}"))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
        JsonNode v1 = objectMapper.readTree(v1Resp);
        long planId = v1.get("id").asLong();
        assertEquals(1, v1.get("versionNo").asInt());
        assertTrue(v1.get("isActive").asBoolean());

        // 2. 带正确 expectedVersion=1 更新到 v2
        String v2Resp = mockMvc.perform(post("/api/smart-home/floor-plans")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"planKey\":\"real_4br_test\",\"name\":\"真实四室两厅两卫\",\"sourceType\":\"CUSTOM_JSON\",\"isSample\":false,\"activate\":true,\"widthMeters\":11.6,\"depthMeters\":13.6,\"stylePreset\":\"modern_warm\",\"expectedVersion\":1,\"changeSummary\":\"客厅更换木地板\",\"layout\":{\"schemaVersion\":\"jarvis.house.v2\",\"rooms\":[{\"roomId\":\"living_room\",\"floorMaterial\":\"oak\"}]}}"))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
        JsonNode v2 = objectMapper.readTree(v2Resp);
        assertEquals(2, v2.get("versionNo").asInt());

        // 3. 过期 expectedVersion=1 再次保存必须返回 409 Conflict 防并发覆盖
        mockMvc.perform(post("/api/smart-home/floor-plans")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"planKey\":\"real_4br_test\",\"name\":\"冲突提交\",\"sourceType\":\"CUSTOM_JSON\",\"isSample\":false,\"activate\":true,\"expectedVersion\":1,\"layout\":{}}"))
                .andExpect(status().isConflict());

        // 4. 查询版本列表（ADMIN/MEMBER 均可读）
        String versionsJson = mockMvc.perform(get("/api/smart-home/floor-plans/" + planId + "/versions")
                        .header("Authorization", "Bearer " + memberToken))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
        JsonNode versions = objectMapper.readTree(versionsJson);
        assertEquals(2, versions.size());
        assertEquals(2, versions.get(0).get("versionNo").asInt());
        assertEquals("客厅更换木地板", versions.get(0).get("changeSummary").asText());
        assertEquals(1, versions.get(1).get("versionNo").asInt());

        // 5. MEMBER 尝试恢复历史版本必须被 403 拒绝
        mockMvc.perform(post("/api/smart-home/floor-plans/" + planId + "/versions/1/restore")
                        .header("Authorization", "Bearer " + memberToken))
                .andExpect(status().isForbidden());

        // 6. ADMIN 恢复历史版本 v1 -> 生成 v3 且布局回到 marble
        String restoredJson = mockMvc.perform(post("/api/smart-home/floor-plans/" + planId + "/versions/1/restore")
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
        JsonNode restored = objectMapper.readTree(restoredJson);
        assertEquals(3, restored.get("versionNo").asInt());
        assertEquals("marble", restored.get("layout").get("rooms").get(0).get("floorMaterial").asText());

        // 7. 同步更新设备 3D 绑定坐标
        String bindResp = mockMvc.perform(put("/api/smart-home/floor-plans/" + planId + "/device-bindings")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"bindings\":[{\"deviceKey\":\"living_main_light\",\"roomCode\":\"living_room\",\"position3d\":{\"x\":8.5,\"y\":2.6,\"z\":8.8,\"rotY\":0,\"mountType\":\"ceiling\"}}]}"))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
        JsonNode bound = objectMapper.readTree(bindResp);
        assertEquals(1, bound.size());
        assertEquals(8.5, bound.get(0).get("position3d").get("x").asDouble(), 0.01);

        // 8. 恢复激活 id=1 示例户型以保持全局默认基线
        mockMvc.perform(post("/api/smart-home/floor-plans/1/activate")
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.isSample").value(true));
    }
}
