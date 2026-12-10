package com.jarvis.core.service;

import com.jarvis.core.config.JarvisProperties;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

import javax.crypto.Cipher;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.util.Base64;

/**
 * AES-256-GCM API Key 托管加解密与脱敏服务。
 * 绝不记录或输出原始 API Key 与密钥材料。
 */
@Service
public class ApiKeyCryptoService {

    static final String DEV_FALLBACK_JWT_SECRET = "dev-fallback-secret-key-please-override-in-dot-env-32chars";
    static final String EXAMPLE_JWT_SECRET = "change-this-to-a-long-random-secret-key-at-least-32-chars";
    static final String EXAMPLE_ENC_KEY = "change-this-to-a-32-char-aes-secret-key";
    private static final String CIPHER_TRANSFORMATION = "AES/GCM/NoPadding";
    private static final String PREFIX_V1 = "v1:";
    private static final int IV_LENGTH_BYTES = 12;
    private static final int TAG_LENGTH_BITS = 128;

    private final SecretKey aesKey;
    private final SecureRandom secureRandom = new SecureRandom();

    public ApiKeyCryptoService(JarvisProperties props) {
        this.aesKey = resolveKey(props);
    }

    private SecretKey resolveKey(JarvisProperties props) {
        if (props == null) {
            return null;
        }
        String encKey = props.secretEncryptionKey();
        if (encKey != null && !encKey.isBlank() && !EXAMPLE_ENC_KEY.equals(encKey.trim())) {
            return new SecretKeySpec(sha256(encKey.trim()), "AES");
        }
        String jwtSecret = props.jwtSecret();
        if (jwtSecret != null
                && !jwtSecret.isBlank()
                && !DEV_FALLBACK_JWT_SECRET.equals(jwtSecret.trim())
                && !EXAMPLE_JWT_SECRET.equals(jwtSecret.trim())) {
            return new SecretKeySpec(sha256("jarvis-api-key-enc:" + jwtSecret.trim()), "AES");
        }
        return null;
    }

    private static byte[] sha256(String input) {
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            return digest.digest(input.getBytes(StandardCharsets.UTF_8));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("SHA-256 algorithm unavailable", e);
        }
    }

    private SecretKey requireKey() {
        if (aesKey == null) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "服务端未配置 SECRET_ENCRYPTION_KEY，无法安全加密保存 API Key"
            );
        }
        return aesKey;
    }

    public String encrypt(String plain) {
        if (plain == null || plain.isBlank()) {
            return null;
        }
        SecretKey key = requireKey();
        byte[] iv = new byte[IV_LENGTH_BYTES];
        secureRandom.nextBytes(iv);
        try {
            Cipher cipher = Cipher.getInstance(CIPHER_TRANSFORMATION);
            cipher.init(Cipher.ENCRYPT_MODE, key, new GCMParameterSpec(TAG_LENGTH_BITS, iv));
            byte[] cipherBytes = cipher.doFinal(plain.getBytes(StandardCharsets.UTF_8));
            Base64.Encoder encoder = Base64.getEncoder();
            return PREFIX_V1 + encoder.encodeToString(iv) + ":" + encoder.encodeToString(cipherBytes);
        } catch (GeneralSecurityException e) {
            throw new ResponseStatusException(HttpStatus.INTERNAL_SERVER_ERROR, "API Key 加密失败");
        }
    }

    public String decrypt(String encrypted) {
        if (encrypted == null || encrypted.isBlank()) {
            return null;
        }
        SecretKey key = requireKey();
        if (!encrypted.startsWith(PREFIX_V1)) {
            throw new ResponseStatusException(HttpStatus.INTERNAL_SERVER_ERROR, "API Key 密文格式无效");
        }
        String[] parts = encrypted.split(":", 3);
        if (parts.length != 3) {
            throw new ResponseStatusException(HttpStatus.INTERNAL_SERVER_ERROR, "API Key 密文格式无效");
        }
        try {
            Base64.Decoder decoder = Base64.getDecoder();
            byte[] iv = decoder.decode(parts[1]);
            byte[] cipherBytes = decoder.decode(parts[2]);
            if (iv.length != IV_LENGTH_BYTES) {
                throw new ResponseStatusException(HttpStatus.INTERNAL_SERVER_ERROR, "API Key 密文向量长度无效");
            }
            Cipher cipher = Cipher.getInstance(CIPHER_TRANSFORMATION);
            cipher.init(Cipher.DECRYPT_MODE, key, new GCMParameterSpec(TAG_LENGTH_BITS, iv));
            byte[] plainBytes = cipher.doFinal(cipherBytes);
            return new String(plainBytes, StandardCharsets.UTF_8);
        } catch (ResponseStatusException e) {
            throw e;
        } catch (IllegalArgumentException | GeneralSecurityException e) {
            throw new ResponseStatusException(HttpStatus.INTERNAL_SERVER_ERROR, "API Key 解密失败，请检查密钥配置");
        }
    }

    public String mask(String plain) {
        if (plain == null) {
            return "";
        }
        String trimmed = plain.trim();
        if (trimmed.isEmpty()) {
            return "";
        }
        if (trimmed.length() <= 8) {
            return "****";
        }
        int prefixLen = Math.min(3, trimmed.length() - 4);
        return trimmed.substring(0, prefixLen) + "****" + trimmed.substring(trimmed.length() - 4);
    }
}
