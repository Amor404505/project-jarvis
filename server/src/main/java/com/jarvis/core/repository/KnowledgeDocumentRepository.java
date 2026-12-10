package com.jarvis.core.repository;

import com.jarvis.core.entity.KnowledgeDocumentEntity;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;

public interface KnowledgeDocumentRepository extends JpaRepository<KnowledgeDocumentEntity, Long> {
    List<KnowledgeDocumentEntity> findByKbIdOrderByCreatedAtDescIdDesc(Long kbId);

    long countByKbId(Long kbId);

    @Query("SELECT COALESCE(SUM(d.chunkCount), 0) FROM KnowledgeDocumentEntity d WHERE d.kbId = :kbId AND d.status = 'INDEXED'")
    long sumIndexedChunksByKbId(@Param("kbId") Long kbId);

    @Modifying
    @Query("DELETE FROM KnowledgeDocumentEntity d WHERE d.kbId = :kbId")
    int deleteByKbId(@Param("kbId") Long kbId);
}
