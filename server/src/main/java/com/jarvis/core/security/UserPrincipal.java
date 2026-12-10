package com.jarvis.core.security;

public record UserPrincipal(Long userId, String username, String role) {
}
