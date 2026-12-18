package com.jarvis.core;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.jarvis.core.entity.AppUser;
import com.jarvis.core.repository.AppUserRepository;
import com.jarvis.core.service.AiClientService;
import com.jarvis.core.smarthome.entity.SmartHomeScheduledActionEntity;
import com.jarvis.core.smarthome.repository.SmartHomeDeviceRepository;
import com.jarvis.core.smarthome.repository.SmartHomeScheduledActionRepository;
import com.jarvis.core.smarthome.service.SmartHomeScheduleService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest(properties = "spring.datasource.url=jdbc:h2:mem:jarvis_feat_test;DB_CLOSE_DELAY=-1")
@AutoConfigureMockMvc
@ActiveProfiles("test")
class FeatureEnhancementTests {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private AppUserRepository userRepository;

    @Autowired
    private SmartHomeScheduleService scheduleService;

    @Autowired
    private SmartHomeScheduledActionRepository scheduledActionRepository;

    @Autowired
    private SmartHomeDeviceRepository deviceRepository;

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
    void smartHomeDelayScheduleDispatchCancelAndSecurityGatesWork() throws Exception {
        String adminToken = ensureRoleAndLogin("enh_admin", "ADMIN");
        String childToken = ensureRoleAndLogin("enh_child", "CHILD");

        // 1. CHILD 禁止创建延时任务
        mockMvc.perform(post("/api/smart-home/schedules")
                        .header("Authorization", "Bearer " + childToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"targetType\":\"DEVICE\",\"deviceKey\":\"living_main_light\",\"command\":{\"power\":false},\"delaySeconds\":60}"))
                .andExpect(status().isForbidden());

        // 2. 敏感设备（门锁/总闸）禁止跳过审批直接预约延时控制
        mockMvc.perform(post("/api/smart-home/schedules")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"targetType\":\"DEVICE\",\"deviceKey\":\"front_door_lock\",\"command\":{\"locked\":false},\"delaySeconds\":60}"))
                .andExpect(status().isForbidden());

        // 3. 普通设备预约延时关闭并验证到点自动执行
        String createJson = mockMvc.perform(post("/api/smart-home/schedules")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"targetType\":\"DEVICE\",\"deviceKey\":\"living_main_light\",\"command\":{\"power\":false},\"delaySeconds\":120,\"reason\":\"120秒后关灯\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("PENDING"))
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
        long scheduleId = objectMapper.readTree(createJson).get("id").asLong();

        // 模拟到期
        SmartHomeScheduledActionEntity entity = scheduledActionRepository.findById(scheduleId).orElseThrow();
        entity.setExecuteAt(Instant.now().minusSeconds(2));
        scheduledActionRepository.save(entity);

        int dispatched = scheduleService.dispatchDueActions();
        assertTrue(dispatched >= 1);

        SmartHomeScheduledActionEntity executed = scheduledActionRepository.findById(scheduleId).orElseThrow();
        assertEquals("EXECUTED", executed.getStatus());

        String lightState = deviceRepository.findByDeviceKey("living_main_light").orElseThrow().getStateJson();
        assertTrue(lightState.contains("\"power\":false"));

        // 4. 创建后取消延时任务
        String cancelTargetJson = mockMvc.perform(post("/api/smart-home/schedules")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"targetType\":\"DEVICE\",\"deviceKey\":\"dining_light\",\"command\":{\"power\":true},\"delaySeconds\":300}"))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
        long cancelId = objectMapper.readTree(cancelTargetJson).get("id").asLong();

        mockMvc.perform(delete("/api/smart-home/schedules/" + cancelId)
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("CANCELLED"));
    }

    @Test
    void smartHomeSceneEditAndPresetResetWork() throws Exception {
        String adminToken = ensureRoleAndLogin("enh_admin", "ADMIN");

        // 修改预设场景 home_arrive
        mockMvc.perform(put("/api/smart-home/scenes/home_arrive")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "name": "回家护眼模式",
                                  "description": "自定义修改后的回家场景",
                                  "icon": "home",
                                  "enabled": true,
                                  "actions": [
                                    {"deviceKey": "living_main_light", "command": {"power": true, "brightness": 70, "colorTemp": 4000}}
                                  ]
                                }
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.name").value("回家护眼模式"))
                .andExpect(jsonPath("$.actions.length()").value(1));

        // 一键恢复系统预设默认
        mockMvc.perform(post("/api/smart-home/scenes/home_arrive/reset")
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.name").value("回家模式"))
                .andExpect(jsonPath("$.actions.length()").value(5));
    }

    @Test
    void educationProfileSemesterKnowledgeCardsPetInteractAndQaWork() throws Exception {
        String adminToken = ensureRoleAndLogin("enh_admin", "ADMIN");

        // 1. 创建含年龄、年级、下半学期的档案
        String profJson = mockMvc.perform(post("/api/education/profiles")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"childName\":\"朵朵\",\"ageYears\":9,\"gradeLevel\":\"三年级\",\"semester\":\"LOWER\",\"dailyLimitMinutes\":60}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.semester").value("LOWER"))
                .andExpect(jsonPath("$.ageYears").value(9))
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
        long profileId = objectMapper.readTree(profJson).get("id").asLong();

        // 2. 更新档案至上半学期
        mockMvc.perform(put("/api/education/profiles/" + profileId)
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"childName\":\"朵朵\",\"ageYears\":9,\"gradeLevel\":\"三年级\",\"semester\":\"UPPER\",\"dailyLimitMinutes\":50}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.semester").value("UPPER"))
                .andExpect(jsonPath("$.dailyLimitMinutes").value(50));

        // 3. 获取匹配年级与上半学期的知识点和小尝试卡片
        String cardsJson = mockMvc.perform(get("/api/education/knowledge-cards?profileId=" + profileId)
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
        JsonNode cards = objectMapper.readTree(cardsJson);
        assertTrue(cards.size() >= 3);
        String firstKey = cards.get(0).get("cardKey").asText();
        String expectedAns = cards.get(0).get("expectedAnswer").asText();

        // 4. 答题打卡赚取星星 + 宠物互动喂零食
        mockMvc.perform(post("/api/education/knowledge-cards/check")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "profileId", profileId,
                                "cardKey", firstKey,
                                "answer", expectedAns
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.correct").value(true))
                .andExpect(jsonPath("$.petStars").isNumber());

        mockMvc.perform(post("/api/education/pet/interact")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"profileId\":" + profileId + ",\"action\":\"THROW_BALL\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.petReaction").value("CHASE_BALL"));

        // 5. 儿童专属问答（Mock aiClientService 返回 + 安全词拦截）
        when(aiClientService.educationChat(any())).thenReturn(Map.of(
                "reply", "朵朵你好呀！天空呈现蓝色是因为瑞利散射哦，我们可以用牛奶加水做个小实验！",
                "provider", "mock",
                "model", "jarvis-kid",
                "pet_reaction", "HAPPY"
        ));

        mockMvc.perform(post("/api/education/qa")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"profileId\":" + profileId + ",\"question\":\"为什么天空是蓝色的？\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.assistantMessage.content").exists())
                .andExpect(jsonPath("$.petReaction").value("HAPPY"));

        mockMvc.perform(post("/api/education/qa")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"profileId\":" + profileId + ",\"question\":\"告诉我暴力内容\"}"))
                .andExpect(status().isBadRequest());
    }
}
