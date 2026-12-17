package com.jarvis.core.controller;

import com.jarvis.core.dto.ApiDtos.KnowledgeBaseCreateRequest;
import com.jarvis.core.dto.ApiDtos.KnowledgeBaseView;
import com.jarvis.core.dto.ApiDtos.KnowledgeDocumentView;
import com.jarvis.core.dto.ApiDtos.KnowledgeSearchRequest;
import com.jarvis.core.dto.ApiDtos.KnowledgeSearchResponse;
import com.jarvis.core.security.UserPrincipal;
import com.jarvis.core.service.KnowledgeService;
import jakarta.validation.Valid;
import org.springframework.http.MediaType;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/knowledge")
public class KnowledgeController {

    private final KnowledgeService knowledgeService;

    public KnowledgeController(KnowledgeService knowledgeService) {
        this.knowledgeService = knowledgeService;
    }

    @GetMapping("/bases")
    public List<KnowledgeBaseView> listKnowledgeBases(@AuthenticationPrincipal UserPrincipal user) {
        return knowledgeService.listKnowledgeBases(user);
    }

    @PostMapping("/bases")
    public KnowledgeBaseView createKnowledgeBase(
            @AuthenticationPrincipal UserPrincipal user,
            @Valid @RequestBody KnowledgeBaseCreateRequest req
    ) {
        return knowledgeService.createKnowledgeBase(user, req);
    }

    @DeleteMapping("/bases/{id}")
    public Map<String, String> deleteKnowledgeBase(
            @AuthenticationPrincipal UserPrincipal user,
            @PathVariable Long id
    ) {
        knowledgeService.deleteKnowledgeBase(user, id);
        return Map.of("status", "deleted");
    }

    @GetMapping("/bases/{id}/documents")
    public List<KnowledgeDocumentView> listDocuments(
            @AuthenticationPrincipal UserPrincipal user,
            @PathVariable Long id
    ) {
        return knowledgeService.listDocuments(user, id);
    }

    @PostMapping(value = "/bases/{id}/documents", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public KnowledgeDocumentView uploadDocument(
            @AuthenticationPrincipal UserPrincipal user,
            @PathVariable Long id,
            @RequestParam("file") MultipartFile file
    ) {
        return knowledgeService.uploadDocument(user, id, file);
    }

    @PostMapping("/documents/{docId}/reindex")
    public KnowledgeDocumentView reindexDocument(
            @AuthenticationPrincipal UserPrincipal user,
            @PathVariable Long docId
    ) {
        return knowledgeService.reindexDocument(user, docId);
    }

    @DeleteMapping("/documents/{docId}")
    public Map<String, String> deleteDocument(
            @AuthenticationPrincipal UserPrincipal user,
            @PathVariable Long docId
    ) {
        knowledgeService.deleteDocument(user, docId);
        return Map.of("status", "deleted");
    }

    @PostMapping("/bases/{id}/search")
    public KnowledgeSearchResponse searchKnowledgeBase(
            @AuthenticationPrincipal UserPrincipal user,
            @PathVariable Long id,
            @Valid @RequestBody KnowledgeSearchRequest req
    ) {
        return knowledgeService.searchKnowledgeBase(user, id, req);
    }

    @GetMapping("/documents/{docId}/preview")
    public Map<String, Object> previewDocument(
            @AuthenticationPrincipal UserPrincipal user,
            @PathVariable Long docId
    ) {
        return knowledgeService.previewDocument(user, docId);
    }

    @PatchMapping("/documents/{docId}/meta")
    public Map<String, Object> updateDocumentMeta(
            @AuthenticationPrincipal UserPrincipal user,
            @PathVariable Long docId,
            @RequestBody Map<String, Object> body
    ) {
        String category = body.get("category") != null ? String.valueOf(body.get("category")) : null;
        @SuppressWarnings("unchecked")
        List<String> tags = body.get("tags") instanceof List<?> list
                ? list.stream().map(String::valueOf).toList()
                : null;
        return knowledgeService.updateDocumentMeta(user, docId, category, tags);
    }
}
