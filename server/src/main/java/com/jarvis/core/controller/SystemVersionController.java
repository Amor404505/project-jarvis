package com.jarvis.core.controller;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;

@RestController
@RequestMapping("/api/system")
public class SystemVersionController {

    private final String appVersion;
    private final String migrationSchemaVersion;

    public SystemVersionController(
            @Value("${jarvis.system.version:0.6.0}") String appVersion,
            @Value("${jarvis.system.schema-version:V20261217_04}") String migrationSchemaVersion
    ) {
        this.appVersion = appVersion;
        this.migrationSchemaVersion = migrationSchemaVersion;
    }

    @GetMapping("/version")
    public Map<String, Object> version() {
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("product", "Project JARVIS");
        out.put("version", appVersion);
        out.put("serverVersion", appVersion);
        out.put("migrationSchemaVersion", migrationSchemaVersion);
        out.put("deploymentMode", "WINDOWS_HOME_SERVER");
        out.put("rollbackSupported", true);
        out.put("checkedAt", Instant.now().toString());
        return out;
    }

    @GetMapping("/update-manifest")
    public Map<String, Object> updateManifest() {
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("version", appVersion);
        out.put("latestVersion", appVersion);
        out.put("desktopLatestVersion", "0.3.0");
        out.put("desktopDownloadUrl", "/downloads/Project-JARVIS-0.3.0-win-x64.exe");
        out.put("androidLatestVersion", "0.5.0");
        out.put("iosLatestVersion", "0.5.0");
        out.put("webLatestVersion", appVersion);
        out.put("migrationSchemaVersion", migrationSchemaVersion);
        out.put("rollbackSupported", true);
        out.put("preUpdateBackupRequired", true);
        out.put("releaseNotes", "M6 家庭服务器运维、备份恢复校验与多端统一更新基线已就绪（需用户确认后安装）。");
        return out;
    }
}
