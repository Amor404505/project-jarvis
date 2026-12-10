package com.jarvis.core;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.jarvis.core.config.JarvisProperties;
import com.jarvis.core.dto.ApiDtos.KnowledgeSearchResponse;
import com.sun.net.httpserver.HttpServer;
import com.jarvis.core.entity.AuditLog;
import com.jarvis.core.entity.KnowledgeChunkEntity;
import com.jarvis.core.entity.KnowledgeDocumentEntity;
import com.jarvis.core.repository.AuditLogRepository;
import com.jarvis.core.repository.KnowledgeBaseRepository;
import com.jarvis.core.repository.KnowledgeChunkRepository;
import com.jarvis.core.repository.KnowledgeDocumentRepository;
import com.jarvis.core.service.AiClientService;
import com.jarvis.core.service.KnowledgeService;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.MethodOrderer;
import org.junit.jupiter.api.Order;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestMethodOrder;
import org.mockito.ArgumentCaptor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.web.server.ResponseStatusException;

import java.io.IOException;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.Base64;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicReference;
import java.util.stream.Stream;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.anyMap;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@TestMethodOrder(MethodOrderer.OrderAnnotation.class)
class KnowledgeBaseTests {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private KnowledgeBaseRepository knowledgeBaseRepository;

    @Autowired
    private KnowledgeDocumentRepository knowledgeDocumentRepository;

    @Autowired
    private KnowledgeChunkRepository knowledgeChunkRepository;

    @Autowired
    private AuditLogRepository auditLogRepository;

    @Autowired
    private KnowledgeService knowledgeService;

    @Value("${jarvis.kb-storage-dir:target/test-kb}")
    private String kbStorageDir;

    @MockitoBean
    private AiClientService aiClientService;

    private String registerAndLogin(String username, String displayName) throws Exception {
        String body = mockMvc.perform(post("/api/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"username\":\"" + username + "\",\"password\":\"secret123\",\"displayName\":\"" + displayName + "\"}"))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
        return objectMapper.readTree(body).get("token").asText();
    }

    private Long resolveUserId(String token) throws Exception {
        String meJson = mockMvc.perform(get("/api/auth/me")
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
        return objectMapper.readTree(meJson).get("id").asLong();
    }

    @AfterAll
    static void cleanTestKbDir() throws IOException {
        Path testRoot = Paths.get("target/test-kb").toAbsolutePath().normalize();
        if (Files.exists(testRoot)) {
            try (Stream<Path> walk = Files.walk(testRoot)) {
                List<Path> paths = walk.sorted(Comparator.reverseOrder()).toList();
                for (Path path : paths) {
                    Files.deleteIfExists(path);
                }
            }
        }
    }

    @Test
    @Order(1)
    void unauthenticatedKnowledgeEndpointsRejectedWith403() throws Exception {
        mockMvc.perform(get("/api/knowledge/bases")).andExpect(status().isForbidden());
        mockMvc.perform(post("/api/knowledge/bases")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"未授权测试库\"}"))
                .andExpect(status().isForbidden());
        mockMvc.perform(delete("/api/knowledge/bases/1")).andExpect(status().isForbidden());
        mockMvc.perform(get("/api/knowledge/bases/1/documents")).andExpect(status().isForbidden());
        mockMvc.perform(post("/api/knowledge/documents/1/reindex")).andExpect(status().isForbidden());
        mockMvc.perform(delete("/api/knowledge/documents/1")).andExpect(status().isForbidden());
        mockMvc.perform(post("/api/knowledge/bases/1/search")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"query\":\"hello\"}"))
                .andExpect(status().isForbidden());
    }

    @Test
    @Order(2)
    void uploadValidationRejectsTraversalAndDisallowedExtensionsAndEmptyFile() throws Exception {
        String token = registerAndLogin("kb_sec_user", "KB Security");

        String createResp = mockMvc.perform(post("/api/knowledge/bases")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"安全测试知识库\",\"scopeType\":\"PERSONAL\"}"))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
        long kbId = objectMapper.readTree(createResp).get("id").asLong();

        // 1. 路径穿越文件名 ../../secret.txt 拦截
        MockMultipartFile traversalFile = new MockMultipartFile(
                "file",
                "../../secret.txt",
                MediaType.TEXT_PLAIN_VALUE,
                "secret content".getBytes(StandardCharsets.UTF_8)
        );
        String traversalResp = mockMvc.perform(multipart("/api/knowledge/bases/" + kbId + "/documents")
                        .file(traversalFile)
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isBadRequest())
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
        assertTrue(traversalResp.contains("非法路径字符"));
        assertFalse(Files.exists(Paths.get("target/secret.txt")));
        assertFalse(Files.exists(Paths.get("secret.txt")));

        // 2. 非法扩展名 .exe 拦截
        MockMultipartFile exeFile = new MockMultipartFile(
                "file",
                "payload.exe",
                MediaType.APPLICATION_OCTET_STREAM_VALUE,
                "MZ-fake-binary".getBytes(StandardCharsets.UTF_8)
        );
        String exeResp = mockMvc.perform(multipart("/api/knowledge/bases/" + kbId + "/documents")
                        .file(exeFile)
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isBadRequest())
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
        assertTrue(exeResp.contains("txt、md、pdf、docx"));

        // 3. 空文件拦截
        MockMultipartFile emptyFile = new MockMultipartFile(
                "file",
                "empty.txt",
                MediaType.TEXT_PLAIN_VALUE,
                new byte[0]
        );
        String emptyResp = mockMvc.perform(multipart("/api/knowledge/bases/" + kbId + "/documents")
                        .file(emptyFile)
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isBadRequest())
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
        assertTrue(emptyResp.contains("不能为空"));

        // 4. 超 20MB 文件拦截
        MockMultipartFile oversizedFile = new MockMultipartFile(
                "file",
                "huge.txt",
                MediaType.TEXT_PLAIN_VALUE,
                "abc".getBytes(StandardCharsets.UTF_8)
        ) {
            @Override
            public long getSize() {
                return 20L * 1024 * 1024 + 1;
            }
        };
        String oversizedResp = mockMvc.perform(multipart("/api/knowledge/bases/" + kbId + "/documents")
                        .file(oversizedFile)
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isBadRequest())
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
        assertTrue(oversizedResp.contains("20MB"));

        verifyNoInteractions(aiClientService);
    }

    @Test
    @Order(3)
    void fullKnowledgeLifecycleReindexSearchCrossUserIsolationAndCleanup() throws Exception {
        String tokenA = registerAndLogin("kb_owner_a", "Owner A");
        String tokenB = registerAndLogin("kb_other_b", "Other B");
        Long userAId = resolveUserId(tokenA);
        Long userBId = resolveUserId(tokenB);

        // 1. 用户 A 创建知识库
        String kbJson = mockMvc.perform(post("/api/knowledge/bases")
                        .header("Authorization", "Bearer " + tokenA)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"家庭设备手册\",\"description\":\"智能家居说明书\",\"scopeType\":\"FAMILY\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.name").value("家庭设备手册"))
                .andExpect(jsonPath("$.scopeType").value("FAMILY"))
                .andExpect(jsonPath("$.embeddingProvider").value("local_hybrid"))
                .andExpect(jsonPath("$.embeddingModel").value("hybrid-bm25-v1"))
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
        long kbId = objectMapper.readTree(kbJson).get("id").asLong();

        // 2. 用户 A 上传文档并完成解析/切片/索引闭环
        byte[] docBytes = "第一段：客厅空调支持26度节能模式。\n第二段：卧室灯光支持语音开关。".getBytes(StandardCharsets.UTF_8);
        when(aiClientService.ragParseChunk(anyMap())).thenReturn(Map.of(
                "chunks", List.of(
                        Map.of(
                                "chunk_index", 0,
                                "content", "第一段：客厅空调支持26度节能模式。",
                                "char_len", 19,
                                "metadata", Map.of("page", 1, "section", "ac")
                        ),
                        Map.of(
                                "chunk_index", 1,
                                "content", "第二段：卧室灯光支持语音开关。",
                                "char_len", 16,
                                "metadata", Map.of("page", 1, "section", "light")
                        )
                )
        ));
        when(aiClientService.ragIndex(anyMap())).thenReturn(Map.of("indexed", 2));

        MockMultipartFile mdFile = new MockMultipartFile(
                "file",
                "home guide.md",
                MediaType.TEXT_MARKDOWN_VALUE,
                docBytes
        );

        String docJson = mockMvc.perform(multipart("/api/knowledge/bases/" + kbId + "/documents")
                        .file(mdFile)
                        .header("Authorization", "Bearer " + tokenA))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.kbId").value(kbId))
                .andExpect(jsonPath("$.fileExt").value("md"))
                .andExpect(jsonPath("$.status").value("INDEXED"))
                .andExpect(jsonPath("$.chunkCount").value(2))
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
        JsonNode docNode = objectMapper.readTree(docJson);
        long docId = docNode.get("id").asLong();
        assertEquals(64, docNode.get("sha256").asText().length());

        // 验证落盘路径安全及数据库切片
        KnowledgeDocumentEntity docEntity = knowledgeDocumentRepository.findById(docId).orElseThrow();
        Path kbRoot = Paths.get(kbStorageDir).toAbsolutePath().normalize();
        Path storedPath = kbRoot.resolve(docEntity.getStorageRelPath()).toAbsolutePath().normalize();
        assertTrue(storedPath.startsWith(kbRoot));
        assertTrue(Files.exists(storedPath));
        assertArrayEquals(docBytes, Files.readAllBytes(storedPath));

        List<KnowledgeChunkEntity> chunks = knowledgeChunkRepository.findByDocIdOrderByChunkIndexAsc(docId);
        assertEquals(2, chunks.size());
        assertEquals(0, chunks.get(0).getChunkIndex());
        assertEquals("第一段：客厅空调支持26度节能模式。", chunks.get(0).getContent());
        assertEquals(userAId, chunks.get(0).getOwnerUserId());
        assertNotNull(chunks.get(0).getMetadataJson());

        // 验证传递给 AiClientService 的参数
        @SuppressWarnings("unchecked")
        ArgumentCaptor<Map<String, Object>> parseCaptor = ArgumentCaptor.forClass(Map.class);
        verify(aiClientService).ragParseChunk(parseCaptor.capture());
        assertEquals(kbId, ((Number) parseCaptor.getValue().get("kb_id")).longValue());
        assertEquals(docId, ((Number) parseCaptor.getValue().get("doc_id")).longValue());
        assertEquals(Base64.getEncoder().encodeToString(docBytes), parseCaptor.getValue().get("content_base64"));

        @SuppressWarnings("unchecked")
        ArgumentCaptor<Map<String, Object>> indexCaptor = ArgumentCaptor.forClass(Map.class);
        verify(aiClientService).ragIndex(indexCaptor.capture());
        assertEquals(userAId, ((Number) indexCaptor.getValue().get("owner_user_id")).longValue());
        assertEquals("家庭设备手册", indexCaptor.getValue().get("kb_name"));

        // 3. 验证知识库列表统计 documentCount 和 totalChunks
        mockMvc.perform(get("/api/knowledge/bases")
                        .header("Authorization", "Bearer " + tokenA))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].id").value(kbId))
                .andExpect(jsonPath("$[0].documentCount").value(1))
                .andExpect(jsonPath("$[0].totalChunks").value(2));

        // 4. 验证检索测试（单库 + 可复用多库方法）
        when(aiClientService.ragSearch(anyMap())).thenReturn(Map.of(
                "citations", List.of(Map.of(
                        "kb_id", kbId,
                        "kb_name", "家庭设备手册",
                        "doc_id", docId,
                        "filename", "home guide.md",
                        "chunk_index", 0,
                        "score", 0.91,
                        "snippet", "客厅空调支持26度节能模式"
                )),
                "wrapped_context", "<untrusted_knowledge_context doc_id=\"" + docId + "\" source=\"home guide.md\">客厅空调支持26度节能模式</untrusted_knowledge_context>"
        ));

        mockMvc.perform(post("/api/knowledge/bases/" + kbId + "/search")
                        .header("Authorization", "Bearer " + tokenA)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"query\":\"空调怎么节能\",\"topK\":3,\"scoreThreshold\":0.2}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.query").value("空调怎么节能"))
                .andExpect(jsonPath("$.citations[0].kbId").value(kbId))
                .andExpect(jsonPath("$.citations[0].kbName").value("家庭设备手册"))
                .andExpect(jsonPath("$.citations[0].docId").value(docId))
                .andExpect(jsonPath("$.citations[0].score").value(0.91))
                .andExpect(jsonPath("$.wrappedContext").value(org.hamcrest.Matchers.containsString("<untrusted_knowledge_context")));

        @SuppressWarnings("unchecked")
        ArgumentCaptor<Map<String, Object>> searchCaptor = ArgumentCaptor.forClass(Map.class);
        verify(aiClientService).ragSearch(searchCaptor.capture());
        assertEquals(userAId, ((Number) searchCaptor.getValue().get("owner_user_id")).longValue());
        assertEquals(List.of(kbId), searchCaptor.getValue().get("kb_ids"));
        @SuppressWarnings("unchecked")
        Map<String, String> kbNamesSent = (Map<String, String>) searchCaptor.getValue().get("kb_names");
        assertEquals("家庭设备手册", kbNamesSent.get(String.valueOf(kbId)));

        KnowledgeSearchResponse reusableResp = knowledgeService.searchUserKnowledgeBases(userAId, List.of(kbId), "卧室灯光", 5);
        assertEquals(1, reusableResp.citations().size());

        // 5. 严格跨用户 403 越权隔离（用户 B 不能访问/上传/检索/重索引/删除用户 A 的 KB 和文档）
        String bBasesJson = mockMvc.perform(get("/api/knowledge/bases")
                        .header("Authorization", "Bearer " + tokenB))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
        assertFalse(bBasesJson.contains("家庭设备手册"));

        mockMvc.perform(get("/api/knowledge/bases/" + kbId + "/documents")
                        .header("Authorization", "Bearer " + tokenB))
                .andExpect(status().isForbidden());

        MockMultipartFile bUpload = new MockMultipartFile("file", "hijack.txt", MediaType.TEXT_PLAIN_VALUE, "hi".getBytes(StandardCharsets.UTF_8));
        mockMvc.perform(multipart("/api/knowledge/bases/" + kbId + "/documents")
                        .file(bUpload)
                        .header("Authorization", "Bearer " + tokenB))
                .andExpect(status().isForbidden());

        mockMvc.perform(post("/api/knowledge/bases/" + kbId + "/search")
                        .header("Authorization", "Bearer " + tokenB)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"query\":\"空调\"}"))
                .andExpect(status().isForbidden());

        mockMvc.perform(post("/api/knowledge/documents/" + docId + "/reindex")
                        .header("Authorization", "Bearer " + tokenB))
                .andExpect(status().isForbidden());

        mockMvc.perform(delete("/api/knowledge/documents/" + docId)
                        .header("Authorization", "Bearer " + tokenB))
                .andExpect(status().isForbidden());

        mockMvc.perform(delete("/api/knowledge/bases/" + kbId)
                        .header("Authorization", "Bearer " + tokenB))
                .andExpect(status().isForbidden());

        ResponseStatusException crossSearchEx = assertThrows(
                ResponseStatusException.class,
                () -> knowledgeService.searchUserKnowledgeBases(userBId, List.of(kbId), "空调", 5)
        );
        assertEquals(HttpStatus.FORBIDDEN, crossSearchEx.getStatusCode());

        // 6. 验证文档重索引（更新切片数并先清理旧向量）
        when(aiClientService.ragParseChunk(anyMap())).thenReturn(Map.of(
                "chunks", List.of(
                        Map.of("chunk_index", 0, "content", "重索引合并切片：客厅空调与卧室灯光。", "char_len", 19)
                )
        ));
        when(aiClientService.ragDelete(anyMap())).thenReturn(Map.of("deleted", true));
        when(aiClientService.ragIndex(anyMap())).thenReturn(Map.of("indexed", 1));

        mockMvc.perform(post("/api/knowledge/documents/" + docId + "/reindex")
                        .header("Authorization", "Bearer " + tokenA))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("INDEXED"))
                .andExpect(jsonPath("$.chunkCount").value(1));
        assertEquals(1, knowledgeChunkRepository.findByDocIdOrderByChunkIndexAsc(docId).size());

        // 7. 验证解析失败标记 FAILED 与保留下游 4xx 中文提示
        when(aiClientService.ragParseChunk(anyMap())).thenThrow(
                new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY, "文档/RAG 处理失败：PDF 加密无法解析")
        );
        MockMultipartFile badPdf = new MockMultipartFile(
                "file",
                "locked.pdf",
                MediaType.APPLICATION_PDF_VALUE,
                "%PDF-1.4-locked".getBytes(StandardCharsets.UTF_8)
        );
        String failedResp = mockMvc.perform(multipart("/api/knowledge/bases/" + kbId + "/documents")
                        .file(badPdf)
                        .header("Authorization", "Bearer " + tokenA))
                .andExpect(status().isUnprocessableEntity())
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
        assertTrue(failedResp.contains("PDF 加密无法解析"));

        List<KnowledgeDocumentEntity> docsAfterFail = knowledgeDocumentRepository.findByKbIdOrderByCreatedAtDescIdDesc(kbId);
        KnowledgeDocumentEntity failedDoc = docsAfterFail.stream()
                .filter(d -> "locked.pdf".equals(d.getFilename()))
                .findFirst().orElseThrow();
        assertEquals("FAILED", failedDoc.getStatus());
        assertNotNull(failedDoc.getErrorMessage());
        assertTrue(failedDoc.getErrorMessage().contains("PDF 加密无法解析"));

        // 8. 验证删除单个文档（先删向量、磁盘文件，再删库记录 + 审计）
        mockMvc.perform(delete("/api/knowledge/documents/" + docId)
                        .header("Authorization", "Bearer " + tokenA))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("deleted"));
        assertFalse(Files.exists(storedPath));
        assertTrue(knowledgeDocumentRepository.findById(docId).isEmpty());
        assertTrue(knowledgeChunkRepository.findByDocIdOrderByChunkIndexAsc(docId).isEmpty());

        // 9. 验证删除整个知识库（删向量 + 目录 + 级联删表 + 审计）
        mockMvc.perform(delete("/api/knowledge/bases/" + kbId)
                        .header("Authorization", "Bearer " + tokenA))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("deleted"));
        assertTrue(knowledgeBaseRepository.findById(kbId).isEmpty());
        assertTrue(knowledgeDocumentRepository.findByKbIdOrderByCreatedAtDescIdDesc(kbId).isEmpty());
        assertFalse(Files.exists(kbRoot.resolve(String.valueOf(kbId))));

        List<AuditLog> audits = auditLogRepository.findTop50ByUserIdOrderByCreatedAtDesc(userAId);
        List<String> actions = audits.stream().map(AuditLog::getAction).toList();
        assertTrue(actions.contains("KB_CREATE"));
        assertTrue(actions.contains("KB_DOC_UPLOAD"));
        assertTrue(actions.contains("KB_DOC_REINDEX"));
        assertTrue(actions.contains("KB_DOC_DELETE"));
        assertTrue(actions.contains("KB_DELETE"));
    }

    @Test
    @Order(4)
    void aiClientServiceRagHttpCallsSendTokenAndPreserve4xxErrorDetails() throws Exception {
        AtomicReference<String> capturedToken = new AtomicReference<>();
        AtomicReference<String> capturedPath = new AtomicReference<>();

        HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/", exchange -> {
            capturedToken.set(exchange.getRequestHeaders().getFirst("X-Internal-Token"));
            String path = exchange.getRequestURI().getPath();
            capturedPath.set(path);

            int status;
            String respJson;
            if ("/v1/rag/parse-chunk".equals(path)) {
                status = 200;
                respJson = "{\"chunks\":[{\"chunk_index\":0,\"content\":\"ok\",\"char_len\":2}]}";
            } else if ("/v1/rag/index".equals(path)) {
                status = 422;
                respJson = "{\"detail\":\"PDF 内容为空或损坏\"}";
            } else if ("/v1/rag/search".equals(path)) {
                status = 500;
                respJson = "{\"detail\":\"Qdrant backend error\"}";
            } else {
                status = 200;
                respJson = "{\"deleted\":true}";
            }
            byte[] respBytes = respJson.getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().add("Content-Type", "application/json");
            exchange.sendResponseHeaders(status, respBytes.length);
            try (OutputStream os = exchange.getResponseBody()) {
                os.write(respBytes);
            }
        });
        server.start();
        try {
            int port = server.getAddress().getPort();
            JarvisProperties props = new JarvisProperties(
                    "test-jwt-secret-key-at-least-32-chars",
                    3600000L,
                    "http://127.0.0.1:" + port,
                    "rag-secret-token"
            );
            AiClientService realClient = new AiClientService(props, objectMapper);

            Map<String, Object> parseResp = realClient.ragParseChunk(Map.of("kb_id", 1L));
            assertEquals("rag-secret-token", capturedToken.get());
            assertEquals("/v1/rag/parse-chunk", capturedPath.get());
            assertNotNull(parseResp.get("chunks"));

            Map<String, Object> delResp = realClient.ragDelete(Map.of("kb_id", 1L));
            assertEquals("/v1/rag/delete", capturedPath.get());
            assertEquals(true, delResp.get("deleted"));

            ResponseStatusException err422 = assertThrows(
                    ResponseStatusException.class,
                    () -> realClient.ragIndex(Map.of("kb_id", 1L))
            );
            assertEquals(HttpStatus.UNPROCESSABLE_ENTITY, err422.getStatusCode());
            assertNotNull(err422.getReason());
            assertTrue(err422.getReason().contains("PDF 内容为空或损坏"));

            IllegalStateException err500 = assertThrows(
                    IllegalStateException.class,
                    () -> realClient.ragSearch(Map.of("query", "test"))
            );
            assertTrue(err500.getMessage().contains("500"));
        } finally {
            server.stop(0);
        }
    }
}
