package com.jarvis.core.repository;

import com.jarvis.core.entity.KnowledgeChunkEntity;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;

public interface KnowledgeChunkRepository extends JpaRepository<KnowledgeChunkEntity, Long> {
    List<KnowledgeChunkEntity> findByDocIdOrderByChunkIndexAsc(Long docId);

    long countByKbId(Long kbId);

    @Modifying
    @Query("DELETE FROM KnowledgeChunkEntity c WHERE c.docId = :docId")
    int deleteByDocId(@Param("docId") Long docId);

    @Modifying
    @Query("DELETE FROM KnowledgeChunkEntity c WHERE c.kbId = :kbId")
    int deleteByKbId(@Param("kbId") Long kbId);
}
