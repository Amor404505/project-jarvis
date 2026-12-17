package com.jarvis.core.service;

import com.jarvis.core.dto.ApiDtos.AuthResponse;
import com.jarvis.core.dto.ApiDtos.DeviceSessionView;
import com.jarvis.core.dto.ApiDtos.LoginRequest;
import com.jarvis.core.dto.ApiDtos.RefreshTokenRequest;
import com.jarvis.core.dto.ApiDtos.RegisterRequest;
import com.jarvis.core.dto.ApiDtos.UserInfo;
import com.jarvis.core.entity.AppUser;
import com.jarvis.core.entity.UserDeviceSessionEntity;
import com.jarvis.core.repository.AppUserRepository;
import com.jarvis.core.repository.UserDeviceSessionRepository;
import com.jarvis.core.security.JwtService;
import com.jarvis.core.security.UserPrincipal;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Base64;
import java.util.HexFormat;
import java.util.List;
import java.util.Locale;

@Service
public class AuthService {

    private static final SecureRandom SECURE_RANDOM = new SecureRandom();
    private static final long REFRESH_TTL_DAYS = 30L;

    private final AppUserRepository userRepository;
    private final UserDeviceSessionRepository deviceSessionRepository;
    private final PasswordEncoder passwordEncoder;
    private final JwtService jwtService;
    private final AuditService auditService;

    public AuthService(
            AppUserRepository userRepository,
            UserDeviceSessionRepository deviceSessionRepository,
            PasswordEncoder passwordEncoder,
            JwtService jwtService,
            AuditService auditService
    ) {
        this.userRepository = userRepository;
        this.deviceSessionRepository = deviceSessionRepository;
        this.passwordEncoder = passwordEncoder;
        this.jwtService = jwtService;
        this.auditService = auditService;
    }

    @Transactional
    public AuthResponse register(RegisterRequest req) {
        String username = req.username().trim();
        if (userRepository.existsByUsername(username)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "用户名已存在");
        }
        AppUser user = new AppUser();
        user.setUsername(username);
        user.setDisplayName(
                req.displayName() != null && !req.displayName().isBlank()
                        ? req.displayName().trim()
                        : username
        );
        user.setPasswordHash(passwordEncoder.encode(req.password()));
        // First registered user becomes family ADMIN; subsequent users start as MEMBER
        user.setRole(userRepository.count() == 0 ? "ADMIN" : "MEMBER");
        user = userRepository.save(user);

        auditService.record(user.getId(), user.getUsername(), "USER_REGISTER", "LOW", "注册账号，角色=" + user.getRole());
        String token = jwtService.generateToken(new UserPrincipal(user.getId(), user.getUsername(), user.getRole(), user.getFamilyId()));
        return new AuthResponse(token, toUserInfo(user));
    }

    @Transactional
    public AuthResponse login(LoginRequest req) {
        AppUser user = userRepository.findByUsername(req.username().trim())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "用户名或密码错误"));
        if (!passwordEncoder.matches(req.password(), user.getPasswordHash())) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "用户名或密码错误");
        }
        String platform = normalizePlatform(req.platform());
        auditService.record(user.getId(), user.getUsername(), "USER_LOGIN", "LOW", "登录客户端 platform=" + platform);
        String token = jwtService.generateToken(new UserPrincipal(user.getId(), user.getUsername(), user.getRole(), user.getFamilyId()));
        if (req.deviceId() == null || req.deviceId().isBlank()) {
            return new AuthResponse(token, toUserInfo(user));
        }

        String rawRefresh = generateRawRefreshToken();
        String deviceId = req.deviceId().trim();
        Instant now = Instant.now();
        UserDeviceSessionEntity session = deviceSessionRepository.findByUserIdAndDeviceId(user.getId(), deviceId)
                .orElseGet(UserDeviceSessionEntity::new);
        session.setUserId(user.getId());
        session.setFamilyId(user.getFamilyId() != null ? user.getFamilyId() : 1L);
        session.setDeviceId(deviceId);
        session.setDeviceName(req.deviceName() != null && !req.deviceName().isBlank() ? req.deviceName().trim() : platform + " Client");
        session.setPlatform(platform);
        session.setAppVersion(req.appVersion() != null && !req.appVersion().isBlank() ? req.appVersion().trim() : "1.0.0");
        session.setRefreshTokenHash(sha256Hex(rawRefresh));
        session.setRevoked(false);
        session.setLastSeenAt(now);
        session.setExpiresAt(now.plus(REFRESH_TTL_DAYS, ChronoUnit.DAYS));
        if (session.getCreatedAt() == null) {
            session.setCreatedAt(now);
        }
        session = deviceSessionRepository.save(session);
        return new AuthResponse(token, toUserInfo(user), rawRefresh, session.getId());
    }

    @Transactional
    public AuthResponse refreshToken(RefreshTokenRequest req) {
        String hash = sha256Hex(req.refreshToken().trim());
        UserDeviceSessionEntity session = deviceSessionRepository.findByRefreshTokenHash(hash)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "无效的刷新令牌"));
        if (session.isRevoked() || session.getExpiresAt().isBefore(Instant.now())) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "设备会话已失效或过期，请重新登录");
        }
        if (req.deviceId() != null && !req.deviceId().isBlank() && !session.getDeviceId().equals(req.deviceId().trim())) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "设备标识与会话不匹配");
        }
        AppUser user = userRepository.findById(session.getUserId())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "用户不存在"));

        String nextRawRefresh = generateRawRefreshToken();
        Instant now = Instant.now();
        session.setRefreshTokenHash(sha256Hex(nextRawRefresh));
        session.setLastSeenAt(now);
        session.setExpiresAt(now.plus(REFRESH_TTL_DAYS, ChronoUnit.DAYS));
        deviceSessionRepository.save(session);

        String token = jwtService.generateToken(new UserPrincipal(user.getId(), user.getUsername(), user.getRole(), user.getFamilyId()));
        auditService.record(user.getId(), user.getUsername(), "TOKEN_REFRESH", "LOW", "刷新设备会话 " + session.getPlatform());
        return new AuthResponse(token, toUserInfo(user), nextRawRefresh, session.getId());
    }

    public List<DeviceSessionView> listDeviceSessions(Long userId) {
        return deviceSessionRepository.findByUserIdOrderByLastSeenAtDesc(userId).stream()
                .map(s -> new DeviceSessionView(
                        s.getId(),
                        s.getDeviceId(),
                        s.getDeviceName(),
                        s.getPlatform(),
                        s.getAppVersion(),
                        s.isRevoked(),
                        s.getLastSeenAt(),
                        s.getExpiresAt()
                ))
                .toList();
    }

    @Transactional
    public void revokeDeviceSession(Long userId, Long sessionId) {
        UserDeviceSessionEntity session = deviceSessionRepository.findById(sessionId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "设备会话不存在"));
        if (!session.getUserId().equals(userId)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "无权吊销其他用户的设备会话");
        }
        session.setRevoked(true);
        deviceSessionRepository.save(session);
        auditService.record(userId, "user-" + userId, "SESSION_REVOKE", "MEDIUM", "吊销设备会话 sessionId=" + sessionId);
    }

    public UserInfo getUserInfo(Long userId) {
        AppUser user = userRepository.findById(userId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "用户不存在"));
        return toUserInfo(user);
    }

    private UserInfo toUserInfo(AppUser user) {
        return new UserInfo(user.getId(), user.getUsername(), user.getDisplayName(), user.getRole());
    }

    private String normalizePlatform(String raw) {
        if (raw == null || raw.isBlank()) return "WEB";
        String up = raw.trim().toUpperCase(Locale.ROOT);
        return List.of("WEB", "WINDOWS", "ANDROID", "IOS", "TABLET").contains(up) ? up : "WEB";
    }

    private String generateRawRefreshToken() {
        byte[] buf = new byte[32];
        SECURE_RANDOM.nextBytes(buf);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(buf);
    }

    private String sha256Hex(String input) {
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            return HexFormat.of().formatHex(md.digest(input.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("SHA-256 unavailable", e);
        }
    }
}
