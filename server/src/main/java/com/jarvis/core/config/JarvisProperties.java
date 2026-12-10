package com.jarvis.core.config;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.ConstructorBinding;

@ConfigurationProperties(prefix = "jarvis")
public record JarvisProperties(
        String jwtSecret,
        long jwtExpirationMs,
        String aiServiceUrl,
        String aiInternalToken,
        String corsAllowedOrigins,
        String secretEncryptionKey
) {
    @ConstructorBinding
    public JarvisProperties {
    }

    public JarvisProperties(
            String jwtSecret,
            long jwtExpirationMs,
            String aiServiceUrl,
            String aiInternalToken
    ) {
        this(jwtSecret, jwtExpirationMs, aiServiceUrl, aiInternalToken, null, null);
    }

    public JarvisProperties(
            String jwtSecret,
            long jwtExpirationMs,
            String aiServiceUrl,
            String aiInternalToken,
            String corsAllowedOrigins
    ) {
        this(jwtSecret, jwtExpirationMs, aiServiceUrl, aiInternalToken, corsAllowedOrigins, null);
    }
}
