package com.jarvis.core.smarthome.adapter;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.jarvis.core.service.ApiKeyCryptoService;
import com.jarvis.core.smarthome.entity.SmartHomeDeviceEntity;
import com.jarvis.core.smarthome.entity.SmartHomeHaConfigEntity;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ResponseStatusException;

import javax.net.ssl.SSLContext;
import javax.net.ssl.SSLEngine;
import javax.net.ssl.SSLParameters;
import javax.net.ssl.TrustManager;
import javax.net.ssl.X509ExtendedTrustManager;
import java.net.Socket;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.security.SecureRandom;
import java.security.cert.X509Certificate;
import java.time.Duration;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/**
 * Home Assistant REST API 适配器。
 * 凭证仅在服务端使用 ApiKeyCryptoService 内存解密，绝不暴露至前端或日志。
 */
@Component
public class HomeAssistantAdapter implements SmartHomeAdapter {

    private final ApiKeyCryptoService cryptoService;
    private final ObjectMapper objectMapper;
    private final HttpClient strictHttpClient;
    private volatile HttpClient insecureHttpClient;

    public HomeAssistantAdapter(ApiKeyCryptoService cryptoService, ObjectMapper objectMapper) {
        this.cryptoService = cryptoService;
        this.objectMapper = objectMapper;
        this.strictHttpClient = HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(5))
                .build();
    }

    public HttpClient resolveHttpClient(SmartHomeHaConfigEntity haConfig) {
        if (haConfig != null && !haConfig.isVerifySsl()) {
            return getOrCreateInsecureHttpClient();
        }
        return strictHttpClient;
    }

    private HttpClient getOrCreateInsecureHttpClient() {
        HttpClient existing = this.insecureHttpClient;
        if (existing != null) {
            return existing;
        }
        synchronized (this) {
            if (this.insecureHttpClient == null) {
                try {
                    TrustManager[] trustAll = new TrustManager[]{
                            new X509ExtendedTrustManager() {
                                @Override
                                public void checkClientTrusted(X509Certificate[] chain, String authType, Socket socket) {}
                                @Override
                                public void checkServerTrusted(X509Certificate[] chain, String authType, Socket socket) {}
                                @Override
                                public void checkClientTrusted(X509Certificate[] chain, String authType, SSLEngine engine) {}
                                @Override
                                public void checkServerTrusted(X509Certificate[] chain, String authType, SSLEngine engine) {}
                                @Override
                                public void checkClientTrusted(X509Certificate[] chain, String authType) {}
                                @Override
                                public void checkServerTrusted(X509Certificate[] chain, String authType) {}
                                @Override
                                public X509Certificate[] getAcceptedIssuers() { return new X509Certificate[0]; }
                            }
                    };
                    SSLContext sslContext = SSLContext.getInstance("TLS");
                    sslContext.init(null, trustAll, new SecureRandom());
                    SSLParameters sslParams = new SSLParameters();
                    sslParams.setEndpointIdentificationAlgorithm(null);
                    this.insecureHttpClient = HttpClient.newBuilder()
                            .connectTimeout(Duration.ofSeconds(5))
                            .sslContext(sslContext)
                            .sslParameters(sslParams)
                            .build();
                } catch (Exception ex) {
                    throw new IllegalStateException("无法初始化 Home Assistant 非校验 SSL 客户端", ex);
                }
            }
            return this.insecureHttpClient;
        }
    }

    @Override
    public boolean supports(String adapterType) {
        return "HOME_ASSISTANT".equalsIgnoreCase(adapterType != null ? adapterType.trim() : "");
    }

    @Override
    public AdapterControlOutcome applyControl(
            SmartHomeDeviceEntity device,
            Map<String, Object> currentState,
            Map<String, Object> command,
            SmartHomeHaConfigEntity haConfig
    ) {
        if (haConfig == null || !haConfig.isEnabled() || haConfig.getBaseUrl() == null || haConfig.getBaseUrl().isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Home Assistant 尚未启用或未配置地址");
        }
        String entityId = device.getHaEntityId();
        if (entityId == null || !entityId.contains(".")) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "设备未绑定有效的 Home Assistant entity_id");
        }
        String token = decryptToken(haConfig);
        String baseUrl = normalizeHttpUrl(haConfig.getBaseUrl());
        String domain = entityId.substring(0, entityId.indexOf('.'));
        Map<String, Object> cmd = command != null ? command : Map.of();

        String service = resolveServiceName(domain, cmd);
        Map<String, Object> serviceBody = new LinkedHashMap<>();
        serviceBody.put("entity_id", entityId);
        if (cmd.containsKey("brightness") && "light".equals(domain)) {
            int pct = parseBoundedInt(cmd.get("brightness"), "brightness", 0, 100);
            serviceBody.put("brightness_pct", pct);
        }
        if (cmd.containsKey("targetTemp") && "climate".equals(domain)) {
            serviceBody.put("temperature", parseDoubleOrBadRequest(cmd.get("targetTemp"), "targetTemp"));
        }
        if (cmd.containsKey("mode") && "climate".equals(domain)) {
            serviceBody.put("hvac_mode", String.valueOf(cmd.get("mode")));
        }
        if (cmd.containsKey("position") && "cover".equals(domain)) {
            serviceBody.put("position", parseBoundedInt(cmd.get("position"), "position", 0, 100));
        }

        try {
            String jsonBody = objectMapper.writeValueAsString(serviceBody);
            HttpRequest req = HttpRequest.newBuilder()
                    .uri(URI.create(baseUrl + "/api/services/" + domain + "/" + service))
                    .timeout(Duration.ofSeconds(8))
                    .header("Authorization", "Bearer " + token)
                    .header("Content-Type", "application/json")
                    .POST(HttpRequest.BodyPublishers.ofString(jsonBody))
                    .build();
            HttpResponse<String> resp = resolveHttpClient(haConfig).send(req, HttpResponse.BodyHandlers.ofString());
            if (resp.statusCode() < 200 || resp.statusCode() >= 300) {
                throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "Home Assistant 控制返回状态码 " + resp.statusCode());
            }
            Map<String, Object> next = new LinkedHashMap<>(currentState != null ? currentState : Map.of());
            next.putAll(cmd);
            return new AdapterControlOutcome(next, device.getPowerWatts(), true, "已下发至 Home Assistant: " + domain + "." + service);
        } catch (ResponseStatusException ex) {
            throw ex;
        } catch (Exception ex) {
            throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "Home Assistant 请求异常：" + ex.getMessage());
        }
    }

    public ProbeResult probeConnection(SmartHomeHaConfigEntity haConfig) {
        if (haConfig == null || haConfig.getBaseUrl() == null || haConfig.getBaseUrl().isBlank()) {
            return new ProbeResult(false, "NOT_CONFIGURED", "尚未配置 Home Assistant 服务地址");
        }
        String token = decryptToken(haConfig);
        if (token == null || token.isBlank()) {
            return new ProbeResult(false, "AUTH_MISSING", "尚未配置 Home Assistant Access Token");
        }
        try {
            String baseUrl = normalizeHttpUrl(haConfig.getBaseUrl());
            HttpRequest req = HttpRequest.newBuilder()
                    .uri(URI.create(baseUrl + "/api/"))
                    .timeout(Duration.ofSeconds(5))
                    .header("Authorization", "Bearer " + token)
                    .GET()
                    .build();
            HttpResponse<String> resp = resolveHttpClient(haConfig).send(req, HttpResponse.BodyHandlers.ofString());
            if (resp.statusCode() == 200) {
                return new ProbeResult(true, "CONNECTED", "Home Assistant API 连通正常");
            }
            if (resp.statusCode() == 401 || resp.statusCode() == 403) {
                return new ProbeResult(false, "AUTH_FAILED", "Home Assistant Token 鉴权失败 (" + resp.statusCode() + ")");
            }
            return new ProbeResult(false, "UNREACHABLE", "Home Assistant 返回状态码 " + resp.statusCode());
        } catch (Exception ex) {
            return new ProbeResult(false, "UNREACHABLE", "无法连接 Home Assistant：" + ex.getMessage());
        }
    }

    public Map<String, Map<String, Object>> fetchStatesByEntityId(SmartHomeHaConfigEntity haConfig) {
        String baseUrl = normalizeHttpUrl(haConfig.getBaseUrl());
        String token = decryptToken(haConfig);
        if (token == null || token.isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "未配置 Home Assistant Token");
        }
        try {
            HttpRequest req = HttpRequest.newBuilder()
                    .uri(URI.create(baseUrl + "/api/states"))
                    .timeout(Duration.ofSeconds(8))
                    .header("Authorization", "Bearer " + token)
                    .GET()
                    .build();
            HttpResponse<String> resp = resolveHttpClient(haConfig).send(req, HttpResponse.BodyHandlers.ofString());
            if (resp.statusCode() != 200) {
                throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "同步 HA 状态失败，HTTP " + resp.statusCode());
            }
            List<Map<String, Object>> items = objectMapper.readValue(resp.body(), new TypeReference<>() {});
            Map<String, Map<String, Object>> result = new LinkedHashMap<>();
            for (Map<String, Object> item : items) {
                Object eid = item.get("entity_id");
                if (eid != null) {
                    result.put(String.valueOf(eid), item);
                }
            }
            return result;
        } catch (ResponseStatusException ex) {
            throw ex;
        } catch (Exception ex) {
            throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "读取 Home Assistant 状态失败：" + ex.getMessage());
        }
    }

    public static String normalizeHttpUrl(String rawUrl) {
        if (rawUrl == null || rawUrl.isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Home Assistant 地址不能为空");
        }
        String trimmed = rawUrl.trim();
        URI uri;
        try {
            uri = URI.create(trimmed);
        } catch (IllegalArgumentException ex) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Home Assistant URL 格式无效");
        }
        String scheme = uri.getScheme() != null ? uri.getScheme().toLowerCase(Locale.ROOT) : "";
        if (!"http".equals(scheme) && !"https".equals(scheme)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Home Assistant URL 仅支持 http 或 https 协议");
        }
        if (uri.getHost() == null || uri.getHost().isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Home Assistant URL 缺少主机地址");
        }
        return trimmed.endsWith("/") ? trimmed.substring(0, trimmed.length() - 1) : trimmed;
    }

    private String decryptToken(SmartHomeHaConfigEntity haConfig) {
        if (haConfig.getTokenEncrypted() == null || haConfig.getTokenEncrypted().isBlank()) {
            return null;
        }
        return cryptoService.decrypt(haConfig.getTokenEncrypted());
    }

    private static String resolveServiceName(String domain, Map<String, Object> cmd) {
        if (cmd.containsKey("power")) {
            boolean on = Boolean.TRUE.equals(cmd.get("power")) || "true".equalsIgnoreCase(String.valueOf(cmd.get("power")));
            return on ? "turn_on" : "turn_off";
        }
        if ("climate".equals(domain) && cmd.containsKey("targetTemp")) return "set_temperature";
        if ("cover".equals(domain) && cmd.containsKey("position")) return "set_cover_position";
        if ("lock".equals(domain) && Boolean.FALSE.equals(cmd.get("locked"))) return "unlock";
        if ("lock".equals(domain) && Boolean.TRUE.equals(cmd.get("locked"))) return "lock";
        return "turn_on";
    }

    public static int parseBoundedInt(Object raw, String fieldName, int min, int max) {
        double parsed = parseDoubleOrBadRequest(raw, fieldName);
        int rounded = (int) Math.round(parsed);
        return Math.max(min, Math.min(max, rounded));
    }

    public static double parseDoubleOrBadRequest(Object raw, String fieldName) {
        if (raw instanceof Number n) {
            double val = n.doubleValue();
            if (Double.isNaN(val) || Double.isInfinite(val)) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, fieldName + " 数值无效");
            }
            return val;
        }
        if (raw != null && !(raw instanceof Boolean)) {
            String s = String.valueOf(raw).trim();
            if (!s.isEmpty()) {
                try {
                    double val = Double.parseDouble(s);
                    if (Double.isNaN(val) || Double.isInfinite(val)) {
                        throw new ResponseStatusException(HttpStatus.BAD_REQUEST, fieldName + " 数值无效");
                    }
                    return val;
                } catch (NumberFormatException ignored) {
                    // fall through to BAD_REQUEST
                }
            }
        }
        throw new ResponseStatusException(HttpStatus.BAD_REQUEST, fieldName + " 必须为有效数字");
    }

    public record ProbeResult(boolean ok, String status, String message) {}
}
