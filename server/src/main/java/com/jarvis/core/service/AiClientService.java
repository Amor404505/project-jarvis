package com.jarvis.core.service;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.jarvis.core.config.JarvisProperties;
import com.jarvis.core.dto.ApiDtos.AiChatResponse;
import com.jarvis.core.exception.AiErrorMessageResolver;
import org.springframework.stereotype.Service;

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
}
