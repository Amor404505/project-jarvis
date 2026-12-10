package com.jarvis.core.entity;

import jakarta.persistence.*;

import java.time.Instant;

@Entity
@Table(
        name = "knowledge_bases",
        indexes = {
                @Index(name = "idx_kb_owner_scope", columnList = "owner_user_id, scope_type")
        }
)
public class KnowledgeBaseEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "owner_user_id", nullable = false)
    private Long ownerUserId;

    @Column(name = "scope_type", nullable = false, length = 24)
    private String scopeType = "PERSONAL";

    @Column(name = "name", nullable = false, length = 80)
    private String name;

    @Column(name = "description", nullable = false, length = 255)
    private String description = "";

    @Column(name = "embedding_provider", nullable = false, length = 32)
    private String embeddingProvider = "local_hybrid";

    @Column(name = "embedding_model", nullable = false, length = 96)
    private String embeddingModel = "hybrid-bm25-v1";

    @Column(name = "created_at", nullable = false)
    private Instant createdAt = Instant.now();

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt = Instant.now();

    @PrePersist
    protected void onCreate() {
        Instant now = Instant.now();
        if (this.scopeType == null || this.scopeType.isBlank()) {
            this.scopeType = "PERSONAL";
        }
        if (this.description == null) {
            this.description = "";
        }
        if (this.embeddingProvider == null || this.embeddingProvider.isBlank()) {
            this.embeddingProvider = "local_hybrid";
        }
        if (this.embeddingModel == null || this.embeddingModel.isBlank()) {
            this.embeddingModel = "hybrid-bm25-v1";
        }
        if (this.createdAt == null) {
            this.createdAt = now;
        }
        if (this.updatedAt == null) {
            this.updatedAt = now;
        }
    }

    @PreUpdate
    protected void onUpdate() {
        this.updatedAt = Instant.now();
    }

    public Long getId() { return id; }
    public Long getOwnerUserId() { return ownerUserId; }
    public void setOwnerUserId(Long ownerUserId) { this.ownerUserId = ownerUserId; }
    public String getScopeType() { return scopeType; }
    public void setScopeType(String scopeType) { this.scopeType = scopeType; }
    public String getName() { return name; }
    public void setName(String name) { this.name = name; }
    public String getDescription() { return description; }
    public void setDescription(String description) { this.description = description; }
    public String getEmbeddingProvider() { return embeddingProvider; }
    public void setEmbeddingProvider(String embeddingProvider) { this.embeddingProvider = embeddingProvider; }
    public String getEmbeddingModel() { return embeddingModel; }
    public void setEmbeddingModel(String embeddingModel) { this.embeddingModel = embeddingModel; }
    public Instant getCreatedAt() { return createdAt; }
    public void setCreatedAt(Instant createdAt) { this.createdAt = createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(Instant updatedAt) { this.updatedAt = updatedAt; }
}
