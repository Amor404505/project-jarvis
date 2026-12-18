package com.jarvis.core.service;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.jarvis.core.config.JarvisProperties;
import com.jarvis.core.dto.ApiDtos.AiChatResponse;
import com.jarvis.core.exception.AiErrorMessageResolver;
import org.springframework.http.HttpStatusCode;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.function.BiConsumer;

@Service
public class AiClientService {

    private final JarvisProperties props;
    private final ObjectMapper objectMapper;
    private final HttpClient httpClient;

    public AiClientService(JarvisProperties props, ObjectMapper objectMapper) {
        this.props = props;
        this.objectMapper = objectMapper;
        this.httpClient = HttpClient.newBuilder()
                .version(HttpClient.Version.HTTP_1_1)
                .connectTimeout(Duration.ofSeconds(10))
                .build();
    }

    private HttpRequest.Builder baseRequest(String path) {
        return baseRequest(path, Duration.ofSeconds(90));
    }

    private HttpRequest.Builder baseRequest(String path, Duration timeout) {
        String base = props.aiServiceUrl().replaceAll("/+$", "");
        HttpRequest.Builder builder = HttpRequest.newBuilder()
                .uri(URI.create(base + path))
                .timeout(timeout)
                .header("Content-Type", "application/json");
        if (props.aiInternalToken() != null && !props.aiInternalToken().isBlank()) {
            builder.header("X-Internal-Token", props.aiInternalToken().trim());
        }
        return builder;
    }

    public Map<String, Object> health() {
        try {
            HttpRequest req = baseRequest("/health", Duration.ofSeconds(5)).GET().build();
            HttpResponse<String> resp = httpClient.send(req, HttpResponse.BodyHandlers.ofString());
            if (resp.statusCode() >= 200 && resp.statusCode() < 300) {
                return objectMapper.readValue(resp.body(), new TypeReference<>() {});
            }
            Map<String, Object> degraded = new LinkedHashMap<>();
            degraded.put("status", "degraded");
            degraded.put("httpStatus", resp.statusCode());
            return degraded;
        } catch (Exception e) {
            Map<String, Object> unreachable = new LinkedHashMap<>();
            unreachable.put("status", "unreachable");
            String error = (e.getMessage() != null && !e.getMessage().isBlank())
                    ? e.getMessage()
                    : e.getClass().getSimpleName();
            unreachable.put("error", error);
            return unreachable;
        }
    }

    public List<Map<String, Object>> listProviders() {
        try {
            HttpRequest req = baseRequest("/v1/providers").GET().build();
            HttpResponse<String> resp = httpClient.send(req, HttpResponse.BodyHandlers.ofString());
            if (resp.statusCode() >= 200 && resp.statusCode() < 300) {
                return objectMapper.readValue(resp.body(), new TypeReference<>() {});
            }
            return List.of();
        } catch (Exception e) {
            return List.of();
        }
    }

    public Map<String, Object> voiceStatus() {
        try {
            HttpRequest req = baseRequest("/v1/voice/status", Duration.ofSeconds(5)).GET().build();
            HttpResponse<String> resp = httpClient.send(req, HttpResponse.BodyHandlers.ofString());
            if (resp.statusCode() >= 200 && resp.statusCode() < 300) {
                return objectMapper.readValue(resp.body(), new TypeReference<>() {});
            }
        } catch (Exception ignored) {
            // fallback below
        }
        Map<String, Object> fallback = new LinkedHashMap<>();
        fallback.put("voice_enabled", false);
        fallback.put("default_asr", "browser-native");
        fallback.put("default_tts", "browser-native");
        fallback.put("asr_providers", List.of());
        fallback.put("tts_providers", List.of());
        fallback.put("privacy_policy", "录音仅在当前会话内存中实时转写，默认不保存原始音频文件至磁盘。");
        return fallback;
    }

    public Map<String, Object> analyzePetVision(Map<String, Object> payload) {
        try {
            String json = objectMapper.writeValueAsString(payload);
            HttpRequest req = baseRequest("/v1/vision/pet/analyze", Duration.ofSeconds(10))
                    .POST(HttpRequest.BodyPublishers.ofString(json))
                    .build();
            HttpResponse<String> resp = httpClient.send(req, HttpResponse.BodyHandlers.ofString());
            if (resp.statusCode() >= 200 && resp.statusCode() < 300) {
                return objectMapper.readValue(resp.body(), new TypeReference<>() {});
            }
        } catch (Exception ignored) {
            // fallback
        }
        return Map.of(
                "ok", false,
                "status", "UNAVAILABLE",
                "message", "宠物视觉分析服务暂不可用"
        );
    }

    public Map<String, Object> educationChat(Map<String, Object> payload) {
        try {
            String json = objectMapper.writeValueAsString(payload != null ? payload : Map.of());
            HttpRequest req = baseRequest("/v1/education/chat", Duration.ofSeconds(20))
                    .POST(HttpRequest.BodyPublishers.ofString(json, StandardCharsets.UTF_8))
                    .build();
            HttpResponse<String> resp = httpClient.send(req, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
            if (resp.statusCode() >= 200 && resp.statusCode() < 300 && resp.body() != null && !resp.body().isBlank()) {
                return objectMapper.readValue(resp.body(), new TypeReference<>() {});
            }
        } catch (Exception ignored) {
            // fallback to local child-safe educational response in EducationService
        }
        return null;
    }

    public AiChatResponse chat(Map<String, Object> payload) throws Exception {
        String json = objectMapper.writeValueAsString(payload);
        HttpRequest req = baseRequest("/v1/chat")
                .POST(HttpRequest.BodyPublishers.ofString(json, StandardCharsets.UTF_8))
                .build();
        HttpResponse<String> resp = httpClient.send(req, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
        if (resp.statusCode() < 200 || resp.statusCode() >= 300) {
            throw new IllegalStateException("AI service returned HTTP " + resp.statusCode() + ": " + resp.body());
        }
        return objectMapper.readValue(resp.body(), AiChatResponse.class);
    }

    public AiChatResponse streamChat(
            Map<String, Object> payload,
            BiConsumer<String, String> onSseEvent
    ) throws Exception {
        String json = objectMapper.writeValueAsString(payload);
        HttpRequest req = baseRequest("/v1/chat/stream")
                .POST(HttpRequest.BodyPublishers.ofString(json, StandardCharsets.UTF_8))
                .build();
        HttpResponse<java.io.InputStream> resp = httpClient.send(req, HttpResponse.BodyHandlers.ofInputStream());
        if (resp.statusCode() < 200 || resp.statusCode() >= 300) {
            String errBody = new String(resp.body().readAllBytes(), StandardCharsets.UTF_8);
            throw new IllegalStateException("AI service stream returned HTTP " + resp.statusCode() + ": " + errBody);
        }

        AiChatResponse finalDone = null;
        try (BufferedReader reader = new BufferedReader(new InputStreamReader(resp.body(), StandardCharsets.UTF_8))) {
            String line;
            String currentEvent = "message";
            StringBuilder dataBuf = new StringBuilder();
            while ((line = reader.readLine()) != null) {
                if (line.startsWith("event:")) {
                    currentEvent = line.substring(6).trim();
                } else if (line.startsWith("data:")) {
                    if (!dataBuf.isEmpty()) dataBuf.append('\n');
                    dataBuf.append(line.substring(5).trim());
                } else if (line.isEmpty() && !dataBuf.isEmpty()) {
                    String dataJson = dataBuf.toString();
                    if ("done".equals(currentEvent)) {
                        finalDone = objectMapper.readValue(dataJson, AiChatResponse.class);
                    } else {
                        onSseEvent.accept(currentEvent, dataJson);
                    }
                    currentEvent = "message";
                    dataBuf.setLength(0);
                }
            }
        }
        if (finalDone == null) {
            throw new IllegalStateException("AI stream ended without a done payload");
        }
        return finalDone;
    }

    /**
     * 调用 ai-service 模型测活接口。绝不记录包含 api_key 的请求内容或响应敏感信息。
     */
    public Map<String, Object> testModelProvider(Map<String, Object> payload) {
        try {
            String json = objectMapper.writeValueAsString(payload);
            HttpRequest req = baseRequest("/v1/models/test", Duration.ofSeconds(30))
                    .POST(HttpRequest.BodyPublishers.ofString(json, StandardCharsets.UTF_8))
                    .build();
            HttpResponse<String> resp = httpClient.send(req, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
            if (resp.statusCode() >= 200 && resp.statusCode() < 300) {
                return objectMapper.readValue(resp.body(), new TypeReference<>() {});
            }
            Map<String, Object> failed = new LinkedHashMap<>();
            failed.put("healthy", false);
            failed.put("status", "UNREACHABLE");
            failed.put("message", "AI 服务测活返回 HTTP " + resp.statusCode());
            return failed;
        } catch (Exception e) {
            Map<String, Object> unreachable = new LinkedHashMap<>();
            unreachable.put("healthy", false);
            unreachable.put("status", "UNREACHABLE");
            unreachable.put("message", AiErrorMessageResolver.resolveMessage(e));
            return unreachable;
        }
    }

    /**
     * 调用 ai-service 文档解析与切片接口。
     */
    public Map<String, Object> ragParseChunk(Map<String, Object> payload) {
        return postRagJson("/v1/rag/parse-chunk", payload, Duration.ofSeconds(120));
    }

    /**
     * 调用 ai-service 向量索引写入接口。
     */
    public Map<String, Object> ragIndex(Map<String, Object> payload) {
        return postRagJson("/v1/rag/index", payload, Duration.ofSeconds(120));
    }

    /**
     * 调用 ai-service 向量删除接口（按文档或按知识库）。
     */
    public Map<String, Object> ragDelete(Map<String, Object> payload) {
        return postRagJson("/v1/rag/delete", payload, Duration.ofSeconds(30));
    }

    /**
     * 调用 ai-service 混合检索接口。
     */
    public Map<String, Object> ragSearch(Map<String, Object> payload) {
        return postRagJson("/v1/rag/search", payload, Duration.ofSeconds(30));
    }

    /**
     * 调用 ai-service Agent 意图识别接口。
     */
    public Map<String, Object> agentIntent(Map<String, Object> payload) {
        return postInternalJson("/v1/agent/intent", payload, Duration.ofSeconds(30), "Agent 意图识别");
    }

    /**
     * 调用 ai-service Agent DAG 规划接口。
     */
    public Map<String, Object> agentPlan(Map<String, Object> payload) {
        return postInternalJson("/v1/agent/plan", payload, Duration.ofSeconds(60), "Agent 任务规划");
    }

    /**
     * 调用 ai-service 多 Agent DAG 执行接口。
     */
    public Map<String, Object> agentRunDag(Map<String, Object> payload) {
        return postInternalJson("/v1/agent/run-dag", payload, Duration.ofSeconds(180), "Agent DAG 执行");
    }

    private Map<String, Object> postRagJson(String path, Map<String, Object> payload, Duration timeout) {
        return postInternalJson(path, payload, timeout, "文档/RAG");
    }

    private Map<String, Object> postInternalJson(
            String path,
            Map<String, Object> payload,
            Duration timeout,
            String domainLabel
    ) {
        try {
            String json = objectMapper.writeValueAsString(payload != null ? payload : Map.of());
            HttpRequest req = baseRequest(path, timeout)
                    .POST(HttpRequest.BodyPublishers.ofString(json, StandardCharsets.UTF_8))
                    .build();
            HttpResponse<String> resp = httpClient.send(req, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
            int status = resp.statusCode();
            String body = resp.body();
            if (status >= 200 && status < 300) {
                if (body == null || body.isBlank()) {
                    return Map.of();
                }
                return objectMapper.readValue(body, new TypeReference<>() {});
            }
            String detail = extractErrorDetail(body);
            if (status >= 400 && status < 500) {
                String message;
                if (status == 401 || status == 403) {
                    message = detail.isEmpty() ? "AI 服务内部鉴权失败" : "AI 服务内部鉴权失败：" + detail;
                } else {
                    message = detail.isEmpty()
                            ? (domainLabel + "请求被拒绝 (HTTP " + status + ")")
                            : domainLabel + "处理失败：" + detail;
                }
                throw new ResponseStatusException(HttpStatusCode.valueOf(status), message);
            }
            throw new IllegalStateException(
                    "AI 服务" + domainLabel + "接口返回 HTTP " + status + (detail.isEmpty() ? "" : "：" + detail)
            );
        } catch (ResponseStatusException e) {
            throw e;
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new IllegalStateException("AI 服务" + domainLabel + "请求被中断", e);
        } catch (Exception e) {
            if (e instanceof IllegalStateException ise) {
                throw ise;
            }
            throw new IllegalStateException("AI 服务" + domainLabel + "接口调用异常：" + AiErrorMessageResolver.resolveMessage(e), e);
        }
    }

    private String extractErrorDetail(String body) {
        if (body == null || body.isBlank()) {
            return "";
        }
        String trimmed = body.trim();
        try {
            Map<String, Object> map = objectMapper.readValue(trimmed, new TypeReference<>() {});
            for (String key : List.of("detail", "message", "error")) {
                Object val = map.get(key);
                if (val != null) {
                    String s = String.valueOf(val).trim();
                    if (!s.isEmpty()) {
                        return s.length() > 300 ? s.substring(0, 300) : s;
                    }
                }
            }
        } catch (Exception ignored) {
            // 非 JSON 错误体直接截断原文
        }
        return trimmed.length() > 300 ? trimmed.substring(0, 300) : trimmed;
    }
}
