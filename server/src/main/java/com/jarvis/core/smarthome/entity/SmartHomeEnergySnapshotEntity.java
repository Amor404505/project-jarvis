package com.jarvis.core.smarthome.entity;

import jakarta.persistence.*;

import java.time.Instant;

@Entity
@Table(
        name = "smart_home_energy_snapshots",
        indexes = {
                @Index(name = "idx_shes_family_time", columnList = "family_id, recorded_at")
        }
)
public class SmartHomeEnergySnapshotEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "family_id", nullable = false)
    private Long familyId = 1L;

    @Column(name = "total_watts", nullable = false)
    private double totalWatts = 0.0;

    @Column(name = "voltage", nullable = false)
    private double voltage = 220.4;

    @Column(name = "current_amps", nullable = false)
    private double currentAmps = 0.0;

    @Column(name = "estimated_kwh", nullable = false)
    private double estimatedKwh = 0.0;

    @Column(name = "is_simulated", nullable = false)
    private boolean simulated = true;

    @Column(name = "recorded_at", nullable = false)
    private Instant recordedAt = Instant.now();

    public Long getId() { return id; }
    public Long getFamilyId() { return familyId; }
    public void setFamilyId(Long familyId) { this.familyId = (familyId != null && familyId > 0) ? familyId : 1L; }
    public double getTotalWatts() { return totalWatts; }
    public void setTotalWatts(double totalWatts) { this.totalWatts = totalWatts; }
    public double getVoltage() { return voltage; }
    public void setVoltage(double voltage) { this.voltage = voltage; }
    public double getCurrentAmps() { return currentAmps; }
    public void setCurrentAmps(double currentAmps) { this.currentAmps = currentAmps; }
    public double getEstimatedKwh() { return estimatedKwh; }
    public void setEstimatedKwh(double estimatedKwh) { this.estimatedKwh = estimatedKwh; }
    public boolean isSimulated() { return simulated; }
    public void setSimulated(boolean simulated) { this.simulated = simulated; }
    public Instant getRecordedAt() { return recordedAt; }
    public void setRecordedAt(Instant recordedAt) { this.recordedAt = recordedAt; }
}
