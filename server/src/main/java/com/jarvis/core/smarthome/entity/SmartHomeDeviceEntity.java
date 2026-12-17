package com.jarvis.core.smarthome.entity;

import jakarta.persistence.*;
import java.time.Instant;

@Entity
@Table(
        name = "smart_home_devices",
        indexes = {
                @Index(name = "idx_shd_room", columnList = "room_code, enabled"),
                @Index(name = "idx_shd_type", columnList = "device_type, adapter_type")
        },
        uniqueConstraints = {
                @UniqueConstraint(name = "uk_shd_device_key", columnNames = "device_key")
        }
)
public class SmartHomeDeviceEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "family_id", nullable = false)
    private Long familyId = 1L;

    @Column(name = "device_key", nullable = false, length = 64)
    private String deviceKey;

    @Column(name = "name", nullable = false, length = 80)
    private String name;

    @Column(name = "device_type", nullable = false, length = 32)
    private String deviceType;

    @Column(name = "room_code", nullable = false, length = 48)
    private String roomCode;

    @Column(name = "adapter_type", nullable = false, length = 24)
    private String adapterType = "VIRTUAL";

    @Column(name = "ha_entity_id", length = 128)
    private String haEntityId;

    @Column(name = "online", nullable = false)
    private boolean online = true;

    @Column(name = "device_status", nullable = false, length = 24)
    private String deviceStatus = "ONLINE";

    @Column(name = "power_watts", nullable = false)
    private double powerWatts = 0.0;

    @Lob
    @Column(name = "state_json", nullable = false, columnDefinition = "LONGTEXT")
    private String stateJson = "{}";

    @Lob
    @Column(name = "capabilities_json", nullable = false, columnDefinition = "LONGTEXT")
    private String capabilitiesJson = "{}";

    @Column(name = "sensitive_control", nullable = false)
    private boolean sensitiveControl = false;

    @Column(name = "enabled", nullable = false)
    private boolean enabled = true;

    @Lob
    @Column(name = "position_3d_json", columnDefinition = "TEXT")
    private String position3dJson;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt = Instant.now();

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt = Instant.now();

    @PrePersist
    protected void onCreate() {
        Instant now = Instant.now();
        if (this.familyId == null || this.familyId <= 0) this.familyId = 1L;
        if (this.adapterType == null || this.adapterType.isBlank()) this.adapterType = "VIRTUAL";
        if (this.deviceStatus == null || this.deviceStatus.isBlank()) {
            this.deviceStatus = this.online ? "ONLINE" : "OFFLINE";
        }
        if (this.stateJson == null || this.stateJson.isBlank()) this.stateJson = "{}";
        if (this.capabilitiesJson == null || this.capabilitiesJson.isBlank()) this.capabilitiesJson = "{}";
        if (this.createdAt == null) this.createdAt = now;
        if (this.updatedAt == null) this.updatedAt = now;
    }

    @PreUpdate
    protected void onUpdate() {
        this.updatedAt = Instant.now();
    }

    public Long getId() { return id; }
    public Long getFamilyId() { return familyId != null && familyId > 0 ? familyId : 1L; }
    public void setFamilyId(Long familyId) { this.familyId = (familyId != null && familyId > 0) ? familyId : 1L; }
    public String getDeviceKey() { return deviceKey; }
    public void setDeviceKey(String deviceKey) { this.deviceKey = deviceKey; }
    public String getName() { return name; }
    public void setName(String name) { this.name = name; }
    public String getDeviceType() { return deviceType; }
    public void setDeviceType(String deviceType) { this.deviceType = deviceType; }
    public String getRoomCode() { return roomCode; }
    public void setRoomCode(String roomCode) { this.roomCode = roomCode; }
    public String getAdapterType() { return adapterType; }
    public void setAdapterType(String adapterType) { this.adapterType = adapterType; }
    public String getHaEntityId() { return haEntityId; }
    public void setHaEntityId(String haEntityId) { this.haEntityId = haEntityId; }
    public boolean isOnline() { return online; }
    public void setOnline(boolean online) { this.online = online; }
    public String getDeviceStatus() { return deviceStatus != null ? deviceStatus : (online ? "ONLINE" : "OFFLINE"); }
    public void setDeviceStatus(String deviceStatus) { this.deviceStatus = deviceStatus; }
    public double getPowerWatts() { return powerWatts; }
    public void setPowerWatts(double powerWatts) { this.powerWatts = powerWatts; }
    public String getStateJson() { return stateJson; }
    public void setStateJson(String stateJson) { this.stateJson = stateJson; }
    public String getCapabilitiesJson() { return capabilitiesJson; }
    public void setCapabilitiesJson(String capabilitiesJson) { this.capabilitiesJson = capabilitiesJson; }
    public boolean isSensitiveControl() { return sensitiveControl; }
    public void setSensitiveControl(boolean sensitiveControl) { this.sensitiveControl = sensitiveControl; }
    public boolean isEnabled() { return enabled; }
    public void setEnabled(boolean enabled) { this.enabled = enabled; }
    public String getPosition3dJson() { return position3dJson; }
    public void setPosition3dJson(String position3dJson) { this.position3dJson = position3dJson; }
    public Instant getCreatedAt() { return createdAt; }
    public void setCreatedAt(Instant createdAt) { this.createdAt = createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(Instant updatedAt) { this.updatedAt = updatedAt; }
}
