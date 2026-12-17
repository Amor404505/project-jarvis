package com.jarvis.core.entity;

import jakarta.persistence.*;

import java.time.Instant;

@Entity
@Table(
        name = "knowledge_documents",
        indexes = {
                @Index(name = "idx_kdoc_kb_status", columnList = "kb_id, status"),
                @Index(name = "idx_kdoc_owner", columnList = "owner_user_id")
        }
)
public class KnowledgeDocumentEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "kb_id", nullable = false)
    private Long kbId;

    @Column(name = "owner_user_id", nullable = false)
    private Long ownerUserId;

    @Column(name = "filename", nullable = false, length = 180)
    private String filename;

    @Column(name = "file_ext", nullable = false, length = 16)
    private String fileExt;

    @Column(name = "file_size", nullable = false)
    private long fileSize = 0L;

    @Column(name = "storage_rel_path", nullable = false, length = 255)
    private String storageRelPath;

    @Column(name = "sha256", nullable = false, length = 64)
    private String sha256;

    @Column(name = "status", nullable = false, length = 24)
    private String status = "UPLOADED";

    @Column(name = "category", nullable = false, length = 64)
    private String category = "general";

    @Column(name = "tags_json", nullable = false, length = 500)
    private String tagsJson = "[]";

    @Column(name = "chunk_count", nullable = false)
    private int chunkCount = 0;

    @Column(name = "error_message", length = 500)
    private String errorMessage;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt = Instant.now();

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt = Instant.now();

    @PrePersist
    protected void onCreate() {
        Instant now = Instant.now();
        if (this.status == null || this.status.isBlank()) {
            this.status = "UPLOADED";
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
    public Long getKbId() { return kbId; }
    public void setKbId(Long kbId) { this.kbId = kbId; }
    public Long getOwnerUserId() { return ownerUserId; }
    public void setOwnerUserId(Long ownerUserId) { this.ownerUserId = ownerUserId; }
    public String getFilename() { return filename; }
    public void setFilename(String filename) { this.filename = filename; }
    public String getFileExt() { return fileExt; }
    public void setFileExt(String fileExt) { this.fileExt = fileExt; }
    public long getFileSize() { return fileSize; }
    public void setFileSize(long fileSize) { this.fileSize = fileSize; }
    public String getStorageRelPath() { return storageRelPath; }
    public void setStorageRelPath(String storageRelPath) { this.storageRelPath = storageRelPath; }
    public String getSha256() { return sha256; }
    public void setSha256(String sha256) { this.sha256 = sha256; }
    public String getStatus() { return status; }
    public void setStatus(String status) { this.status = status; }
    public String getCategory() { return category != null ? category : "general"; }
    public void setCategory(String category) { this.category = (category != null && !category.isBlank()) ? category.trim() : "general"; }
    public String getTagsJson() { return tagsJson != null ? tagsJson : "[]"; }
    public void setTagsJson(String tagsJson) { this.tagsJson = (tagsJson != null && !tagsJson.isBlank()) ? tagsJson : "[]"; }
    public int getChunkCount() { return chunkCount; }
    public void setChunkCount(int chunkCount) { this.chunkCount = chunkCount; }
    public String getErrorMessage() { return errorMessage; }
    public void setErrorMessage(String errorMessage) { this.errorMessage = errorMessage; }
    public Instant getCreatedAt() { return createdAt; }
    public void setCreatedAt(Instant createdAt) { this.createdAt = createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(Instant updatedAt) { this.updatedAt = updatedAt; }
}
