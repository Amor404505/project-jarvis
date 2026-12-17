package com.jarvis.core.controller;

import com.jarvis.core.dto.ApiDtos.AuthResponse;
import com.jarvis.core.dto.ApiDtos.DeviceSessionView;
import com.jarvis.core.dto.ApiDtos.LoginRequest;
import com.jarvis.core.dto.ApiDtos.RefreshTokenRequest;
import com.jarvis.core.dto.ApiDtos.RegisterRequest;
import com.jarvis.core.dto.ApiDtos.UserInfo;
import com.jarvis.core.dto.ApiDtos.WsTicketResponse;
import com.jarvis.core.security.UserPrincipal;
import com.jarvis.core.service.AuthService;
import com.jarvis.core.service.VoiceTicketService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;

@RestController
@RequestMapping("/api/auth")
public class AuthController {

    private final AuthService authService;
    private final VoiceTicketService voiceTicketService;

    public AuthController(AuthService authService, VoiceTicketService voiceTicketService) {
        this.authService = authService;
        this.voiceTicketService = voiceTicketService;
    }

    @PostMapping("/register")
    public AuthResponse register(@Valid @RequestBody RegisterRequest req) {
        return authService.register(req);
    }

    @PostMapping("/login")
    public AuthResponse login(@Valid @RequestBody LoginRequest req) {
        return authService.login(req);
    }

    @PostMapping("/refresh")
    public AuthResponse refresh(@Valid @RequestBody RefreshTokenRequest req) {
        return authService.refreshToken(req);
    }

    @GetMapping("/sessions")
    public List<DeviceSessionView> sessions(@AuthenticationPrincipal UserPrincipal user) {
        return authService.listDeviceSessions(user.userId());
    }

    @DeleteMapping("/sessions/{sessionId}")
    public void revokeSession(
            @AuthenticationPrincipal UserPrincipal user,
            @PathVariable Long sessionId
    ) {
        authService.revokeDeviceSession(user.userId(), sessionId);
    }

    @GetMapping("/me")
    public UserInfo me(@AuthenticationPrincipal UserPrincipal user) {
        return authService.getUserInfo(user.userId());
    }

    @PostMapping("/ws-ticket")
    public WsTicketResponse wsTicket(@AuthenticationPrincipal UserPrincipal user) {
        if (!voiceTicketService.validateInternalTokenConfigured()) {
            throw new ResponseStatusException(
                    HttpStatus.SERVICE_UNAVAILABLE,
                    "语音服务暂不可用：未配置有效的内部鉴权令牌"
            );
        }
        return voiceTicketService.issueTicket(user);
    }
}
