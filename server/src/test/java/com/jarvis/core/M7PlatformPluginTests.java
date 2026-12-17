package com.jarvis.core;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.jarvis.core.entity.AppUser;
import com.jarvis.core.entity.FamilyInviteEntity;
import com.jarvis.core.entity.ModelUsageLogEntity;
import com.jarvis.core.repository.AppUserRepository;
import com.jarvis.core.repository.FamilyInviteRepository;
import com.jarvis.core.repository.ModelUsageLogRepository;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class M7PlatformPluginTests {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private AppUserRepository userRepository;

    @Autowired
    private ModelUsageLogRepository usageLogRepository;

    @Autowired
    private FamilyInviteRepository familyInviteRepository;

    private String registerAndLogin(String username) throws Exception {
        mockMvc.perform(post("/api/auth/register")
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(Map.of(
                        "username", username,
                        "password", "Pass123456!",
                        "displayName", username
                ))));
        String body = mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "username", username,
                                "password", "Pass123456!"
                        ))))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        return objectMapper.readTree(body).get("token").asText();
    }

    @Test
    void multiFamilyDataBudgetAndRoleIsolation() throws Exception {
        String tokenA = registerAndLogin("m7_admin_a");
        String tokenB = registerAndLogin("m7_owner_b");
        String tokenC = registerAndLogin("m7_child_c");

        // Ensure Family A has an ADMIN (in case m7_admin_a wasn't first user in shared test context)
        AppUser userA = userRepository.findByUsername("m7_admin_a").orElseThrow();
        userA.setRole("ADMIN");
        userA.setFamilyId(1L);
        userRepository.save(userA);
        String adminLoginA = mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("username", "m7_admin_a", "password", "Pass123456!"))))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        tokenA = objectMapper.readTree(adminLoginA).get("token").asText();

        // User B creates isolated Family B (gets fresh token with familyId > 1 & ADMIN role)
        String createBJson = mockMvc.perform(post("/api/families")
                        .header("Authorization", "Bearer " + tokenB)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("familyName", "B家独立家庭", "deploymentTier", "HOME_PRIVATE"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.family.familyName").value("B家独立家庭"))
                .andReturn().getResponse().getContentAsString();
        JsonNode createBNode = objectMapper.readTree(createBJson);
        long familyBId = createBNode.get("family").get("familyId").asLong();
        assertTrue(familyBId > 1L);
        tokenB = createBNode.get("auth").get("token").asText();

        // Family B generates a CHILD invite for User C
        String invJson = mockMvc.perform(post("/api/families/invites")
                        .header("Authorization", "Bearer " + tokenB)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("targetRole", "CHILD", "ttlHours", 24))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.targetRole").value("CHILD"))
                .andReturn().getResponse().getContentAsString();
        String inviteCode = objectMapper.readTree(invJson).get("inviteCode").asText();

        // User C joins Family B
        String joinJson = mockMvc.perform(post("/api/families/join")
                        .header("Authorization", "Bearer " + tokenC)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("inviteCode", inviteCode))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.auth.user.role").value("CHILD"))
                .andReturn().getResponse().getContentAsString();
        tokenC = objectMapper.readTree(joinJson).get("auth").get("token").asText();

        // Reuse of single-use invite must be rejected with 409 Conflict
        mockMvc.perform(post("/api/families/join")
                        .header("Authorization", "Bearer " + tokenA)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("inviteCode", inviteCode))))
                .andExpect(status().isConflict());

        // Family A creates a schedule event; Family B must NOT see it
        mockMvc.perform(post("/api/family/events")
                        .header("Authorization", "Bearer " + tokenA)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("title", "A家机密安排"))))
                .andExpect(status().isOk());

        String bEvents = mockMvc.perform(get("/api/family/events")
                        .header("Authorization", "Bearer " + tokenB))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        assertFalse(bEvents.contains("A家机密安排"));

        // Family B usage tokens must NOT pollute Family A's budget counter
        AppUser userB = userRepository.findByUsername("m7_owner_b").orElseThrow();
        ModelUsageLogEntity logB = new ModelUsageLogEntity();
        logB.setUserId(userB.getId());
        logB.setSceneKey("chat_default");
        logB.setProviderCode("deepseek");
        logB.setModelName("deepseek-chat");
        logB.setPromptTokens(50000);
        logB.setCompletionTokens(50000);
        logB.setTotalTokens(100000);
        logB.setSuccess(true);
        usageLogRepository.save(logB);

        String aBudget = mockMvc.perform(get("/api/models/budget/status")
                        .header("Authorization", "Bearer " + tokenA))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        long aDaily = objectMapper.readTree(aBudget).get("dailyTokensUsed").asLong();
        String bBudget = mockMvc.perform(get("/api/models/budget/status")
                        .header("Authorization", "Bearer " + tokenB))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        long bDaily = objectMapper.readTree(bBudget).get("dailyTokensUsed").asLong();
        assertTrue(bDaily >= 100000L);
        assertTrue(aDaily < 100000L);

        // Cross-family member role tampering rejected with 403
        AppUser userC = userRepository.findByUsername("m7_child_c").orElseThrow();
        mockMvc.perform(patch("/api/families/members/" + userC.getId() + "/role")
                        .header("Authorization", "Bearer " + tokenA)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("role", "MEMBER"))))
                .andExpect(status().isForbidden());

        // GET /api/families/current returns Family B overview and members
        mockMvc.perform(get("/api/families/current")
                        .header("Authorization", "Bearer " + tokenB))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.familyId").value(familyBId))
                .andExpect(jsonPath("$.familyName").value("B家独立家庭"))
                .andExpect(jsonPath("$.members.length()").value(2));

        // Same-family role adjustment: ADMIN updates User C from CHILD -> MEMBER
        mockMvc.perform(patch("/api/families/members/" + userC.getId() + "/role")
                        .header("Authorization", "Bearer " + tokenB)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("role", "MEMBER"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.members[?(@.username=='m7_child_c')].role").value("MEMBER"));

        // Re-login User C as MEMBER; non-ADMIN cannot issue invites or adjust roles (403)
        String userCMemberLogin = mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("username", "m7_child_c", "password", "Pass123456!"))))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        String tokenCMember = objectMapper.readTree(userCMemberLogin).get("token").asText();

        mockMvc.perform(post("/api/families/invites")
                        .header("Authorization", "Bearer " + tokenCMember)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("targetRole", "MEMBER", "ttlHours", 12))))
                .andExpect(status().isForbidden());

        mockMvc.perform(patch("/api/families/members/" + userB.getId() + "/role")
                        .header("Authorization", "Bearer " + tokenCMember)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("role", "MEMBER"))))
                .andExpect(status().isForbidden());

        // Last ADMIN in Family B cannot demote themselves (409 Conflict)
        mockMvc.perform(patch("/api/families/members/" + userB.getId() + "/role")
                        .header("Authorization", "Bearer " + tokenB)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("role", "MEMBER"))))
                .andExpect(status().isConflict());

        // Expired invite code must return 410 Gone
        FamilyInviteEntity expiredInv = new FamilyInviteEntity();
        expiredInv.setFamilyId(familyBId);
        expiredInv.setInviteCode("JRV-EXPIRED0001");
        expiredInv.setTargetRole("MEMBER");
        expiredInv.setCreatedByUserId(userB.getId());
        expiredInv.setUsed(false);
        expiredInv.setCreatedAt(Instant.now().minusSeconds(120));
        expiredInv.setExpiresAt(Instant.now().minusSeconds(60));
        familyInviteRepository.save(expiredInv);

        mockMvc.perform(post("/api/families/join")
                        .header("Authorization", "Bearer " + tokenA)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("inviteCode", "JRV-EXPIRED0001"))))
                .andExpect(status().isGone());

        // Education profiles isolated by family_id
        mockMvc.perform(post("/api/education/profiles")
                        .header("Authorization", "Bearer " + tokenA)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "childName", "A家小宝",
                                "ageYears", 8,
                                "gradeLevel", "二年级",
                                "dailyLimitMinutes", 40
                        ))))
                .andExpect(status().isOk());

        String bProfiles = mockMvc.perform(get("/api/education/profiles")
                        .header("Authorization", "Bearer " + tokenB))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        assertFalse(bProfiles.contains("A家小宝"));

        // Budget policy isolated by family_id
        mockMvc.perform(put("/api/models/budget")
                        .header("Authorization", "Bearer " + tokenB)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "dailyTokenLimit", 123456L,
                                "exceedAction", "WARN",
                                "enabled", true
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.dailyTokenLimit").value(123456L));

        mockMvc.perform(get("/api/models/budget/status")
                        .header("Authorization", "Bearer " + tokenB))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.dailyTokenLimit").value(123456L));

        String aBudgetStatusAfter = mockMvc.perform(get("/api/models/budget/status")
                        .header("Authorization", "Bearer " + tokenA))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        assertNotEquals(123456L, objectMapper.readTree(aBudgetStatusAfter).get("dailyTokenLimit").asLong());
    }

    @Test
    void modularPluginLifecycleIsolationAndPermissions() throws Exception {
        String tokenAdmin = registerAndLogin("m7_plug_admin");
        AppUser admin = userRepository.findByUsername("m7_plug_admin").orElseThrow();
        admin.setRole("ADMIN");
        admin.setFamilyId(1L);
        userRepository.save(admin);
        String adminLogin = mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("username", "m7_plug_admin", "password", "Pass123456!"))))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        tokenAdmin = objectMapper.readTree(adminLogin).get("token").asText();

        String tokenMember = registerAndLogin("m7_plug_member");
        AppUser member = userRepository.findByUsername("m7_plug_member").orElseThrow();
        member.setRole("MEMBER");
        member.setFamilyId(1L);
        userRepository.save(member);
        String memLogin = mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("username", "m7_plug_member", "password", "Pass123456!"))))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        tokenMember = objectMapper.readTree(memLogin).get("token").asText();

        // Seeded 7 builtin modules visible with expected default enabled flags
        String listJson = mockMvc.perform(get("/api/plugins")
                        .header("Authorization", "Bearer " + tokenAdmin))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].pluginKey").isNotEmpty())
                .andReturn().getResponse().getContentAsString();
        JsonNode seededList = objectMapper.readTree(listJson);
        Map<String, Boolean> builtinEnabledMap = new HashMap<>();
        for (JsonNode item : seededList) {
            if (item.get("builtin").asBoolean()) {
                builtinEnabledMap.put(item.get("pluginKey").asText(), item.get("enabled").asBoolean());
            }
        }
        assertEquals(7, builtinEnabledMap.size());
        assertEquals(Boolean.TRUE, builtinEnabledMap.get("smart-home"));
        assertEquals(Boolean.TRUE, builtinEnabledMap.get("knowledge-base"));
        assertEquals(Boolean.TRUE, builtinEnabledMap.get("voice-hub"));
        assertEquals(Boolean.TRUE, builtinEnabledMap.get("desktop-pet"));
        assertEquals(Boolean.TRUE, builtinEnabledMap.get("family-schedule"));
        assertEquals(Boolean.TRUE, builtinEnabledMap.get("children-education"));
        assertEquals(Boolean.FALSE, builtinEnabledMap.get("camera-vision"));

        // Member cannot register, toggle, configure, or uninstall plugins (403)
        mockMvc.perform(post("/api/plugins/register")
                        .header("Authorization", "Bearer " + tokenMember)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "pluginKey", "home-weather-radar",
                                "displayName", "家庭气象雷达"
                        ))))
                .andExpect(status().isForbidden());

        mockMvc.perform(patch("/api/plugins/smart-home/toggle")
                        .header("Authorization", "Bearer " + tokenMember)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("enabled", false))))
                .andExpect(status().isForbidden());

        mockMvc.perform(patch("/api/plugins/smart-home/config")
                        .header("Authorization", "Bearer " + tokenMember)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("config", Map.of("x", 1)))))
                .andExpect(status().isForbidden());

        mockMvc.perform(delete("/api/plugins/smart-home")
                        .header("Authorization", "Bearer " + tokenMember))
                .andExpect(status().isForbidden());

        // Invalid pluginKey rejected with 400
        mockMvc.perform(post("/api/plugins/register")
                        .header("Authorization", "Bearer " + tokenAdmin)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "pluginKey", "INVALID KEY!",
                                "displayName", "非法插件"
                        ))))
                .andExpect(status().isBadRequest());

        // Admin registers, toggles, configures, and verifies persistence via GET
        mockMvc.perform(post("/api/plugins/register")
                        .header("Authorization", "Bearer " + tokenAdmin)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "pluginKey", "home-weather-radar",
                                "displayName", "家庭气象雷达",
                                "category", "SENSOR",
                                "permissions", List.of("WEATHER_READ"),
                                "tools", List.of("get_weather"),
                                "config", Map.of("city", "Xi'an")
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.enabled").value(true));

        // Duplicate pluginKey rejected with 409
        mockMvc.perform(post("/api/plugins/register")
                        .header("Authorization", "Bearer " + tokenAdmin)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "pluginKey", "home-weather-radar",
                                "displayName", "重复气象雷达"
                        ))))
                .andExpect(status().isConflict());

        mockMvc.perform(patch("/api/plugins/home-weather-radar/toggle")
                        .header("Authorization", "Bearer " + tokenAdmin)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("enabled", false))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.enabled").value(false));

        mockMvc.perform(patch("/api/plugins/home-weather-radar/config")
                        .header("Authorization", "Bearer " + tokenAdmin)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("config", Map.of("city", "Beijing", "intervalMin", 15)))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.config.city").value("Beijing"));

        mockMvc.perform(get("/api/plugins")
                        .header("Authorization", "Bearer " + tokenAdmin))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[?(@.pluginKey=='home-weather-radar')].enabled").value(false))
                .andExpect(jsonPath("$[?(@.pluginKey=='home-weather-radar')].config.city").value("Beijing"));

        // Builtin core module cannot be uninstalled
        mockMvc.perform(delete("/api/plugins/smart-home")
                        .header("Authorization", "Bearer " + tokenAdmin))
                .andExpect(status().isConflict());

        // Custom plugin can be cleanly uninstalled and disappears from GET /api/plugins
        mockMvc.perform(delete("/api/plugins/home-weather-radar")
                        .header("Authorization", "Bearer " + tokenAdmin))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("uninstalled"));

        String afterUninstallJson = mockMvc.perform(get("/api/plugins")
                        .header("Authorization", "Bearer " + tokenAdmin))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        assertFalse(afterUninstallJson.contains("home-weather-radar"));

        // Cross-family plugin isolation: Family B disables smart-home and registers custom plugin
        String tokenIsoOwner = registerAndLogin("m7_plug_iso_owner");
        String isoFamilyResp = mockMvc.perform(post("/api/families")
                        .header("Authorization", "Bearer " + tokenIsoOwner)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("familyName", "插件隔离测试家庭"))))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        String tokenIsoAdmin = objectMapper.readTree(isoFamilyResp).get("auth").get("token").asText();

        mockMvc.perform(patch("/api/plugins/smart-home/toggle")
                        .header("Authorization", "Bearer " + tokenIsoAdmin)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("enabled", false))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.enabled").value(false));

        mockMvc.perform(post("/api/plugins/register")
                        .header("Authorization", "Bearer " + tokenIsoAdmin)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "pluginKey", "iso-only-plugin",
                                "displayName", "隔离家庭专属插件"
                        ))))
                .andExpect(status().isOk());

        // Family 1 remains unaffected
        mockMvc.perform(get("/api/plugins")
                        .header("Authorization", "Bearer " + tokenAdmin))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[?(@.pluginKey=='smart-home')].enabled").value(true))
                .andExpect(jsonPath("$[?(@.pluginKey=='iso-only-plugin')]").isEmpty());
    }
}
