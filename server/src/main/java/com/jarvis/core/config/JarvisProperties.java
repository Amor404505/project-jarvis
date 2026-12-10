package com.jarvis.core.config;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.ConstructorBinding;

@ConfigurationProperties(prefix = "jarvis")
public record JarvisProperties(
        String jwtSecret,
        long jwtExpirationMs,
        String aiServiceUrl,
        String aiInternalToken,
        String corsAllowedOrigins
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
        this(jwtSecret, jwtExpirationMs, aiServiceUrl, aiInternalToken, null);
    }
}
