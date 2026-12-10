package com.jarvis.core.service;

import com.jarvis.core.config.JarvisProperties;
import com.jarvis.core.dto.ApiDtos.WsTicketResponse;
import com.jarvis.core.security.UserPrincipal;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.core.env.Environment;
import org.springframework.core.env.Profiles;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

import java.security.SecureRandom;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Base64;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;

/**
 * 语音 WebSocket 一次性短效票据管理服务。
 */
@Service
public class VoiceTicketService {

    public static final Duration DEFAULT_TTL = Duration.ofSeconds(30);
    public static final int DEFAULT_MAX_CAPACITY = 1024;
    public static final String PLACEHOLDER_INTERNAL_TOKEN = "jarvis-local-internal-token";
    public static final int MIN_NON_TEST_INTERNAL_TOKEN_LENGTH = 16;
    private static final int TICKET_RANDOM_BYTES = 32;

    private final JarvisProperties props;
    private final Environment environment;
    private final Clock clock;
    private final Duration ttl;
    private final int maxCapacity;
    private final SecureRandom secureRandom = new SecureRandom();
    private final ConcurrentHashMap<String, TicketEntry> tickets = new ConcurrentHashMap<>();
    private final Object capacityLock = new Object();

    @Autowired
    public VoiceTicketService(JarvisProperties props, Environment environment) {
        this(props, environment, Clock.systemUTC(), DEFAULT_TTL, DEFAULT_MAX_CAPACITY);
    }

    public VoiceTicketService(JarvisProperties props, Environment environment, Clock clock, Duration ttl) {
        this(props, environment, clock, ttl, DEFAULT_MAX_CAPACITY);
    }

    public VoiceTicketService(
            JarvisProperties props,
            Environment environment,
            Clock clock,
            Duration ttl,
            int maxCapacity
    ) {
        if (clock == null) {
            throw new IllegalArgumentException("clock 不能为空");
        }
        if (ttl == null || ttl.isZero() || ttl.isNegative()) {
            throw new IllegalArgumentException("ttl 必须大于 0");
        }
        if (maxCapacity <= 0) {
            throw new IllegalArgumentException("maxCapacity 必须大于 0");
        }
        this.props = props;
        this.environment = environment;
        this.clock = clock;
        this.ttl = ttl;
        this.maxCapacity = maxCapacity;
    }

    /**
     * 校验内部鉴权令牌是否已配置且满足安全强度要求（fail-closed）。
     */
    public boolean validateInternalTokenConfigured() {
        String token = props != null ? props.aiInternalToken() : null;
        return isValidInternalToken(token, isTestProfile());
    }

    public static boolean isValidInternalToken(String token, boolean testProfile) {
        if (token == null || token.isBlank()) {
            return false;
        }
        String trimmed = token.trim();
        if (!testProfile) {
            if (PLACEHOLDER_INTERNAL_TOKEN.equals(trimmed)
                    || trimmed.length() < MIN_NON_TEST_INTERNAL_TOKEN_LENGTH) {
                return false;
            }
        }
        return true;
    }

    private boolean isTestProfile() {
        return environment != null && environment.acceptsProfiles(Profiles.of("test"));
    }

    /**
     * 签发一次性短效 WebSocket Ticket。
     */
    public WsTicketResponse issueTicket(UserPrincipal principal) {
        if (principal == null) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "未登录或登录已失效");
        }
        Instant now = clock.instant();
        Instant expiresAt = now.plus(ttl);
        byte[] randomBytes = new byte[TICKET_RANDOM_BYTES];

        synchronized (capacityLock) {
            purgeExpired(now);
            if (tickets.size() >= maxCapacity) {
                throw new ResponseStatusException(
                        HttpStatus.TOO_MANY_REQUESTS,
                        "当前语音连接票据数量已达上限，请稍后重试"
                );
            }
            String ticket;
            do {
                secureRandom.nextBytes(randomBytes);
                ticket = Base64.getUrlEncoder().withoutPadding().encodeToString(randomBytes);
            } while (tickets.containsKey(ticket));
            tickets.put(ticket, new TicketEntry(principal, expiresAt));
            return new WsTicketResponse(ticket, ttl.toSeconds());
        }
    }

    /**
     * 原子消费一次性 Ticket；空值、不存在、已过期或重复消费一律返回 empty。
     */
    public Optional<UserPrincipal> consumeTicket(String ticket) {
        if (ticket == null || ticket.isBlank()) {
            return Optional.empty();
        }
        TicketEntry entry = tickets.remove(ticket);
        if (entry == null) {
            return Optional.empty();
        }
        Instant now = clock.instant();
        if (!now.isBefore(entry.expiresAt())) {
            return Optional.empty();
        }
        return Optional.of(entry.principal());
    }

    private void purgeExpired(Instant now) {
        tickets.entrySet().removeIf(entry -> !now.isBefore(entry.getValue().expiresAt()));
    }

    private record TicketEntry(UserPrincipal principal, Instant expiresAt) {}
}
