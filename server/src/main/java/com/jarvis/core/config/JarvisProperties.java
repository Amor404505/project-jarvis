package com.jarvis.core.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties(prefix = "jarvis")
public record JarvisProperties(
        String jwtSecret,
        long jwtExpirationMs,
        String aiServiceUrl,
        String aiInternalToken
) {
}
