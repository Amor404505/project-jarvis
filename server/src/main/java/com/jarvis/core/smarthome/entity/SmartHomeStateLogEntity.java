package com.jarvis.core.smarthome.entity;

import jakarta.persistence.*;
import java.time.Instant;

@Entity
@Table(
        name = "smart_home_state_logs",
        indexes = {
                @Index(name = "idx_shl_device_time", columnList = "device_key, created_at"),
                @Index(name = "idx_shl_created", columnList = "created_at")
        }
)
public class SmartHomeStateLogEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "device_id", nullable = false)
    private Long deviceId;

    @Column(name = "device_key", nullable = false, length = 64)
    private String deviceKey;

    @Column(name = "user_id")
    private Long userId;

    @Column(name = "username", length = 64)
    private String username;

    @Column(name = "source", nullable = false, length = 32)
    private String source = "WEB_UI";

    @Column(name = "command", nullable = false, length = 160)
    private String command;

    @Lob
    @Column(name = "prev_state_json", columnDefinition = "LONGTEXT")
    private String prevStateJson;

    @Lob
    @Column(name = "next_state_json", columnDefinition = "LONGTEXT")
    private String nextStateJson;

    @Column(name = "power_watts", nullable = false)
    private double powerWatts = 0.0;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt = Instant.now();

    @PrePersist
    protected void onCreate() {
        if (this.createdAt == null) this.createdAt = Instant.now();
    }

    public Long getId() { return id; }
    public Long getDeviceId() { return deviceId; }
    public void setDeviceId(Long deviceId) { this.deviceId = deviceId; }
    public String getDeviceKey() { return deviceKey; }
    public void setDeviceKey(String deviceKey) { this.deviceKey = deviceKey; }
    public Long getUserId() { return userId; }
    public void setUserId(Long userId) { this.userId = userId; }
    public String getUsername() { return username; }
    public void setUsername(String username) { this.username = username; }
    public String getSource() { return source; }
    public void setSource(String source) { this.source = source; }
    public String getCommand() { return command; }
    public void setCommand(String command) { this.command = command; }
    public String getPrevStateJson() { return prevStateJson; }
    public void setPrevStateJson(String prevStateJson) { this.prevStateJson = prevStateJson; }
    public String getNextStateJson() { return nextStateJson; }
    public void setNextStateJson(String nextStateJson) { this.nextStateJson = nextStateJson; }
    public double getPowerWatts() { return powerWatts; }
    public void setPowerWatts(double powerWatts) { this.powerWatts = powerWatts; }
    public Instant getCreatedAt() { return createdAt; }
    public void setCreatedAt(Instant createdAt) { this.createdAt = createdAt; }
}
