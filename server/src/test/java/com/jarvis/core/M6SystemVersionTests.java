package com.jarvis.core;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class M6SystemVersionTests {

    @Autowired
    private MockMvc mockMvc;

    @Test
    void versionAndUpdateManifestExposeRollbackAndClientCompatMetadata() throws Exception {
        mockMvc.perform(get("/api/system/version"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.product").value("Project JARVIS"))
                .andExpect(jsonPath("$.version").isNotEmpty())
                .andExpect(jsonPath("$.rollbackSupported").value(true));

        mockMvc.perform(get("/api/system/update-manifest"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.desktopLatestVersion").isNotEmpty())
                .andExpect(jsonPath("$.preUpdateBackupRequired").value(true))
                .andExpect(jsonPath("$.rollbackSupported").value(true));
    }
}
