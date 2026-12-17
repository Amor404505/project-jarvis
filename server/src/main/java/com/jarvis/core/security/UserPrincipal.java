package com.jarvis.core.security;

public record UserPrincipal(Long userId, String username, String role, Long familyId) {

    public UserPrincipal(Long userId, String username, String role) {
        this(userId, username, role, 1L);
    }

    public Long effectiveFamilyId() {
        return familyId != null && familyId > 0 ? familyId : 1L;
    }
}
