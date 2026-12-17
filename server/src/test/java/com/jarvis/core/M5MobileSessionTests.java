package com.jarvis.core;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class M5MobileSessionTests {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Test
    void mobileDeviceLoginRefreshRotateAndOwnerSessionRevocation() throws Exception {
        mockMvc.perform(post("/api/auth/register")
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(Map.of(
                        "username", "m5_user_a",
                        "password", "Pass123456!",
                        "displayName", "User A"
                ))));
        mockMvc.perform(post("/api/auth/register")
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(Map.of(
                        "username", "m5_user_b",
                        "password", "Pass123456!",
                        "displayName", "User B"
                ))));

        String loginAJson = mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "username", "m5_user_a",
                                "password", "Pass123456!",
                                "deviceId", "android-pixel-01",
                                "deviceName", "Pixel Test",
                                "platform", "ANDROID",
                                "appVersion", "0.5.0"
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.token").isNotEmpty())
                .andExpect(jsonPath("$.refreshToken").isNotEmpty())
                .andExpect(jsonPath("$.sessionId").isNumber())
                .andReturn().getResponse().getContentAsString();

        JsonNode loginANode = objectMapper.readTree(loginAJson);
        String tokenA = loginANode.get("token").asText();
        String refresh1 = loginANode.get("refreshToken").asText();
        long sessionIdA = loginANode.get("sessionId").asLong();

        // Refresh rotates refresh token (old refresh token invalidated; mismatched device rejected)
        mockMvc.perform(post("/api/auth/refresh")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "refreshToken", refresh1,
                                "deviceId", "wrong-device"
                        ))))
                .andExpect(status().isUnauthorized());

        String refreshJson = mockMvc.perform(post("/api/auth/refresh")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "refreshToken", refresh1,
                                "deviceId", "android-pixel-01"
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.token").isNotEmpty())
                .andExpect(jsonPath("$.refreshToken").isNotEmpty())
                .andReturn().getResponse().getContentAsString();

        String refresh2 = objectMapper.readTree(refreshJson).get("refreshToken").asText();
        assertNotEquals(refresh1, refresh2);

        // Old refresh1 must fail after rotation
        mockMvc.perform(post("/api/auth/refresh")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "refreshToken", refresh1,
                                "deviceId", "android-pixel-01"
                        ))))
                .andExpect(status().isUnauthorized());

        // User B cannot revoke User A's session
        String loginBJson = mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "username", "m5_user_b",
                                "password", "Pass123456!"
                        ))))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        String tokenB = objectMapper.readTree(loginBJson).get("token").asText();

        mockMvc.perform(delete("/api/auth/sessions/" + sessionIdA)
                        .header("Authorization", "Bearer " + tokenB))
                .andExpect(status().isForbidden());

        // User A revokes own session; refresh2 is then rejected
        mockMvc.perform(get("/api/auth/sessions")
                        .header("Authorization", "Bearer " + tokenA))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].platform").value("ANDROID"));

        mockMvc.perform(delete("/api/auth/sessions/" + sessionIdA)
                        .header("Authorization", "Bearer " + tokenA))
                .andExpect(status().isOk());

        mockMvc.perform(post("/api/auth/refresh")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "refreshToken", refresh2,
                                "deviceId", "android-pixel-01"
                        ))))
                .andExpect(status().isUnauthorized());
    }
}
