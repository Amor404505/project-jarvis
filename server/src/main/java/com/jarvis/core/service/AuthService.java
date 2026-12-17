package com.jarvis.core.service;

import com.jarvis.core.dto.ApiDtos.AuthResponse;
import com.jarvis.core.dto.ApiDtos.LoginRequest;
import com.jarvis.core.dto.ApiDtos.RegisterRequest;
import com.jarvis.core.dto.ApiDtos.UserInfo;
import com.jarvis.core.entity.AppUser;
import com.jarvis.core.repository.AppUserRepository;
import com.jarvis.core.security.JwtService;
import com.jarvis.core.security.UserPrincipal;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

@Service
public class AuthService {

    private final AppUserRepository userRepository;
    private final PasswordEncoder passwordEncoder;
    private final JwtService jwtService;
    private final AuditService auditService;

    public AuthService(
            AppUserRepository userRepository,
            PasswordEncoder passwordEncoder,
            JwtService jwtService,
            AuditService auditService
    ) {
        this.userRepository = userRepository;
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

    public AuthResponse login(LoginRequest req) {
        AppUser user = userRepository.findByUsername(req.username().trim())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "用户名或密码错误"));
        if (!passwordEncoder.matches(req.password(), user.getPasswordHash())) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "用户名或密码错误");
        }
        auditService.record(user.getId(), user.getUsername(), "USER_LOGIN", "LOW", "登录 Web 控制台");
        String token = jwtService.generateToken(new UserPrincipal(user.getId(), user.getUsername(), user.getRole(), user.getFamilyId()));
        return new AuthResponse(token, toUserInfo(user));
    }

    public UserInfo getUserInfo(Long userId) {
        AppUser user = userRepository.findById(userId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "用户不存在"));
        return toUserInfo(user);
    }

    private UserInfo toUserInfo(AppUser user) {
        return new UserInfo(user.getId(), user.getUsername(), user.getDisplayName(), user.getRole());
    }
}
