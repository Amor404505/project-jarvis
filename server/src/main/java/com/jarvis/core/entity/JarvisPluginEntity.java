package com.jarvis.core.entity;

import jakarta.persistence.*;
import java.time.Instant;

@Entity
@Table(
        name = "jarvis_plugins",
        uniqueConstraints = {
                @UniqueConstraint(name = "uk_jp_family_key", columnNames = {"family_id", "plugin_key"})
        }
)
public class JarvisPluginEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "family_id", nullable = false)
    private Long familyId = 1L;

    @Column(name = "plugin_key", nullable = false, length = 64)
    private String pluginKey;

    @Column(name = "display_name", nullable = false, length = 96)
    private String displayName;

    @Column(name = "category", nullable = false, length = 48)
    private String category = "EXTENSION";

    @Column(name = "version", nullable = false, length = 32)
    private String version = "1.0.0";

    @Column(name = "description", nullable = false, length = 500)
    private String description = "";

    @Column(name = "enabled", nullable = false)
    private boolean enabled = true;

    @Column(name = "builtin", nullable = false)
    private boolean builtin = false;

    @Column(name = "permissions_json", nullable = false, length = 1000)
    private String permissionsJson = "[]";

    @Column(name = "tools_json", nullable = false, length = 1000)
    private String toolsJson = "[]";

    @Column(name = "config_json", nullable = false, length = 2000)
    private String configJson = "{}";

    @Column(name = "updated_by_user_id")
    private Long updatedByUserId;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt = Instant.now();

    public Long getId() { return id; }
    public Long getFamilyId() { return familyId; }
    public void setFamilyId(Long familyId) { this.familyId = familyId; }
    public String getPluginKey() { return pluginKey; }
    public void setPluginKey(String pluginKey) { this.pluginKey = pluginKey; }
    public String getDisplayName() { return displayName; }
    public void setDisplayName(String displayName) { this.displayName = displayName; }
    public String getCategory() { return category; }
    public void setCategory(String category) { this.category = category; }
    public String getVersion() { return version; }
    public void setVersion(String version) { this.version = version; }
    public String getDescription() { return description; }
    public void setDescription(String description) { this.description = description; }
    public boolean isEnabled() { return enabled; }
    public void setEnabled(boolean enabled) { this.enabled = enabled; }
    public boolean isBuiltin() { return builtin; }
    public void setBuiltin(boolean builtin) { this.builtin = builtin; }
    public String getPermissionsJson() { return permissionsJson; }
    public void setPermissionsJson(String permissionsJson) { this.permissionsJson = permissionsJson; }
    public String getToolsJson() { return toolsJson; }
    public void setToolsJson(String toolsJson) { this.toolsJson = toolsJson; }
    public String getConfigJson() { return configJson; }
    public void setConfigJson(String configJson) { this.configJson = configJson; }
    public Long getUpdatedByUserId() { return updatedByUserId; }
    public void setUpdatedByUserId(Long updatedByUserId) { this.updatedByUserId = updatedByUserId; }
    public Instant getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(Instant updatedAt) { this.updatedAt = updatedAt; }
}
