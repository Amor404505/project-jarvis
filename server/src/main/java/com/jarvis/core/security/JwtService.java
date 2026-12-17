package com.jarvis.core.security;

import com.jarvis.core.config.JarvisProperties;
import io.jsonwebtoken.Claims;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;
import org.springframework.stereotype.Service;

import javax.crypto.SecretKey;
import java.nio.charset.StandardCharsets;
import java.util.Date;

@Service
public class JwtService {

    private final SecretKey key;
    private final long expirationMs;

    public JwtService(JarvisProperties props) {
        String rawSecret = props.jwtSecret();
        if (rawSecret == null || rawSecret.length() < 32) {
            rawSecret = "jarvis-default-dev-secret-key-please-override-32chars";
        }
        this.key = Keys.hmacShaKeyFor(rawSecret.getBytes(StandardCharsets.UTF_8));
        this.expirationMs = props.jwtExpirationMs() > 0 ? props.jwtExpirationMs() : 604800000L;
    }

    public String generateToken(UserPrincipal principal) {
        Date now = new Date();
        Date exp = new Date(now.getTime() + expirationMs);
        return Jwts.builder()
                .subject(String.valueOf(principal.userId()))
                .claim("username", principal.username())
                .claim("role", principal.role())
                .claim("familyId", principal.effectiveFamilyId())
                .issuedAt(now)
                .expiration(exp)
                .signWith(key)
                .compact();
    }

    public UserPrincipal parseToken(String token) {
        Claims claims = Jwts.parser()
                .verifyWith(key)
                .build()
                .parseSignedClaims(token)
                .getPayload();
        Long userId = Long.parseLong(claims.getSubject());
        String username = claims.get("username", String.class);
        String role = claims.get("role", String.class);
        Number familyNum = claims.get("familyId", Number.class);
        long familyId = familyNum != null && familyNum.longValue() > 0 ? familyNum.longValue() : 1L;
        return new UserPrincipal(userId, username, role != null ? role : "MEMBER", familyId);
    }
}
