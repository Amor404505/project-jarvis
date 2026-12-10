package com.jarvis.core.controller;

import com.jarvis.core.dto.ApiDtos.AuthResponse;
import com.jarvis.core.dto.ApiDtos.LoginRequest;
import com.jarvis.core.dto.ApiDtos.RegisterRequest;
import com.jarvis.core.dto.ApiDtos.UserInfo;
import com.jarvis.core.security.UserPrincipal;
import com.jarvis.core.service.AuthService;
import jakarta.validation.Valid;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/auth")
public class AuthController {

    private final AuthService authService;

    public AuthController(AuthService authService) {
        this.authService = authService;
    }

    @PostMapping("/register")
    public AuthResponse register(@Valid @RequestBody RegisterRequest req) {
        return authService.register(req);
    }

    @PostMapping("/login")
    public AuthResponse login(@Valid @RequestBody LoginRequest req) {
        return authService.login(req);
    }

    @GetMapping("/me")
    public UserInfo me(@AuthenticationPrincipal UserPrincipal user) {
        return authService.getUserInfo(user.userId());
    }
}
