package com.jarvis.core.service;

import com.jarvis.core.dto.ApiDtos.AuthResponse;
import com.jarvis.core.dto.ApiDtos.UserInfo;
import com.jarvis.core.entity.AppUser;
import com.jarvis.core.entity.FamilyEntity;
import com.jarvis.core.entity.FamilyInviteEntity;
import com.jarvis.core.entity.FamilyMemberEntity;
import com.jarvis.core.repository.AppUserRepository;
import com.jarvis.core.repository.FamilyInviteRepository;
import com.jarvis.core.repository.FamilyMemberRepository;
import com.jarvis.core.repository.FamilyRepository;
import com.jarvis.core.security.JwtService;
import com.jarvis.core.security.UserPrincipal;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.security.SecureRandom;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.*;

@Service
public class FamilyManagementService {

    private static final SecureRandom RANDOM = new SecureRandom();
    private static final Set<String> ALLOWED_ROLES = Set.of("ADMIN", "MEMBER", "CHILD");

    private final FamilyRepository familyRepository;
    private final FamilyMemberRepository memberRepository;
    private final FamilyInviteRepository inviteRepository;
    private final AppUserRepository userRepository;
    private final JwtService jwtService;
    private final AuditService auditService;

    public FamilyManagementService(
            FamilyRepository familyRepository,
            FamilyMemberRepository memberRepository,
            FamilyInviteRepository inviteRepository,
            AppUserRepository userRepository,
            JwtService jwtService,
            AuditService auditService
    ) {
        this.familyRepository = familyRepository;
        this.memberRepository = memberRepository;
        this.inviteRepository = inviteRepository;
        this.userRepository = userRepository;
        this.jwtService = jwtService;
        this.auditService = auditService;
    }

    public record FamilyMemberView(
            Long userId,
            String username,
            String displayName,
            String role,
            Instant joinedAt
    ) {}

    public record FamilyOverviewView(
            Long familyId,
            String familyName,
            String deploymentTier,
            Long ownerUserId,
            List<FamilyMemberView> members
    ) {}

    public record CreateFamilyResult(
            FamilyOverviewView family,
            AuthResponse auth
    ) {}

    public record InviteView(
            Long id,
            Long familyId,
            String inviteCode,
            String targetRole,
            boolean used,
            Instant expiresAt
    ) {}

    @Transactional
    public void ensureDefaultFamilySeeded() {
        if (familyRepository.count() == 0) {
            FamilyEntity def = new FamilyEntity();
            def.setFamilyName("默认家庭");
            def.setDeploymentTier("HOME_PRIVATE");
            def.setCreatedAt(Instant.now());
            familyRepository.save(def);
        }
    }

    @Transactional
    public FamilyOverviewView getCurrentFamily(UserPrincipal principal) {
        ensureDefaultFamilySeeded();
        Long fid = principal.effectiveFamilyId();
        FamilyEntity family = familyRepository.findById(fid)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "家庭空间不存在"));
        return buildOverview(family);
    }

    @Transactional
    public CreateFamilyResult createFamily(UserPrincipal principal, String familyName, String deploymentTier) {
        ensureDefaultFamilySeeded();
        String cleanedName = familyName != null ? familyName.trim() : "";
        if (cleanedName.length() < 2 || cleanedName.length() > 80) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "家庭名称长度需在 2 到 80 个字符之间");
        }
        AppUser caller = userRepository.findById(principal.userId())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "用户不存在"));

        FamilyEntity family = new FamilyEntity();
        family.setFamilyName(cleanedName);
        family.setOwnerUserId(caller.getId());
        family.setDeploymentTier(normalizeTier(deploymentTier));
        family.setCreatedAt(Instant.now());
        family = familyRepository.save(family);

        caller.setFamilyId(family.getId());
        caller.setRole("ADMIN");
        userRepository.save(caller);

        upsertMember(family.getId(), caller.getId(), "ADMIN", caller.getDisplayName());
        auditService.record(caller.getId(), caller.getUsername(), "FAMILY_CREATE", "MEDIUM", "创建隔离家庭空间 familyId=" + family.getId());

        String token = jwtService.generateToken(new UserPrincipal(caller.getId(), caller.getUsername(), caller.getRole(), caller.getFamilyId()));
        AuthResponse auth = new AuthResponse(token, new UserInfo(caller.getId(), caller.getUsername(), caller.getDisplayName(), caller.getRole()));
        return new CreateFamilyResult(buildOverview(family), auth);
    }

    @Transactional
    public InviteView createInvite(UserPrincipal principal, String targetRole, Integer ttlHours) {
        requireAdmin(principal);
        ensureDefaultFamilySeeded();
        String role = normalizeInviteRole(targetRole);
        int hours = (ttlHours == null || ttlHours < 1) ? 72 : Math.min(ttlHours, 24 * 30);

        byte[] bytes = new byte[12];
        RANDOM.nextBytes(bytes);
        String code = "JRV-" + HexFormat.of().formatHex(bytes).toUpperCase(Locale.ROOT).substring(0, 12);

        FamilyInviteEntity inv = new FamilyInviteEntity();
        inv.setFamilyId(principal.effectiveFamilyId());
        inv.setInviteCode(code);
        inv.setTargetRole(role);
        inv.setCreatedByUserId(principal.userId());
        inv.setUsed(false);
        inv.setCreatedAt(Instant.now());
        inv.setExpiresAt(Instant.now().plus(hours, ChronoUnit.HOURS));
        inv = inviteRepository.save(inv);

        auditService.record(principal.userId(), principal.username(), "FAMILY_INVITE_CREATE", "MEDIUM",
                "生成家庭邀请码 role=" + role + " familyId=" + principal.effectiveFamilyId());
        return new InviteView(inv.getId(), inv.getFamilyId(), inv.getInviteCode(), inv.getTargetRole(), inv.isUsed(), inv.getExpiresAt());
    }

    @Transactional
    public CreateFamilyResult joinByInvite(UserPrincipal principal, String inviteCode) {
        ensureDefaultFamilySeeded();
        String code = inviteCode != null ? inviteCode.trim().toUpperCase(Locale.ROOT) : "";
        if (code.isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "邀请码不能为空");
        }
        FamilyInviteEntity inv = inviteRepository.findByInviteCode(code)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "邀请码无效"));
        if (inv.isUsed()) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "该邀请码已被使用");
        }
        if (inv.getExpiresAt().isBefore(Instant.now())) {
            throw new ResponseStatusException(HttpStatus.GONE, "邀请码已过期");
        }

        AppUser user = userRepository.findById(principal.userId())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "用户不存在"));
        FamilyEntity targetFamily = familyRepository.findById(inv.getFamilyId())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "目标家庭不存在"));

        inv.setUsed(true);
        inv.setUsedByUserId(user.getId());
        inviteRepository.save(inv);

        user.setFamilyId(targetFamily.getId());
        user.setRole(inv.getTargetRole());
        userRepository.save(user);

        upsertMember(targetFamily.getId(), user.getId(), inv.getTargetRole(), user.getDisplayName());
        auditService.record(user.getId(), user.getUsername(), "FAMILY_JOIN", "MEDIUM",
                "通过邀请码加入家庭 familyId=" + targetFamily.getId() + " role=" + inv.getTargetRole());

        String token = jwtService.generateToken(new UserPrincipal(user.getId(), user.getUsername(), user.getRole(), user.getFamilyId()));
        AuthResponse auth = new AuthResponse(token, new UserInfo(user.getId(), user.getUsername(), user.getDisplayName(), user.getRole()));
        return new CreateFamilyResult(buildOverview(targetFamily), auth);
    }

    @Transactional
    public FamilyOverviewView updateMemberRole(UserPrincipal principal, Long targetUserId, String newRoleRaw) {
        requireAdmin(principal);
        Long familyId = principal.effectiveFamilyId();
        String newRole = normalizeMemberRole(newRoleRaw);

        AppUser targetUser = userRepository.findById(targetUserId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "成员用户不存在"));
        if (!targetUser.getFamilyId().equals(familyId)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "跨家庭隔离保护：无权修改其他家庭成员权限");
        }
        if ("ADMIN".equalsIgnoreCase(targetUser.getRole()) && !"ADMIN".equals(newRole)) {
            long adminCount = userRepository.findByFamilyIdOrderByIdAsc(familyId).stream()
                    .filter(u -> "ADMIN".equalsIgnoreCase(u.getRole()))
                    .count();
            if (adminCount <= 1) {
                throw new ResponseStatusException(HttpStatus.CONFLICT, "家庭至少保留一位管理员（ADMIN）");
            }
        }
        targetUser.setRole(newRole);
        userRepository.save(targetUser);
        upsertMember(familyId, targetUser.getId(), newRole, targetUser.getDisplayName());
        auditService.record(principal.userId(), principal.username(), "FAMILY_MEMBER_ROLE_UPDATE", "MEDIUM",
                "调整同家庭成员 userId=" + targetUserId + " role=" + newRole);
        return getCurrentFamily(principal);
    }

    private FamilyOverviewView buildOverview(FamilyEntity family) {
        List<AppUser> users = userRepository.findByFamilyIdOrderByIdAsc(family.getId());
        Map<Long, FamilyMemberEntity> memberMap = new HashMap<>();
        for (FamilyMemberEntity m : memberRepository.findByFamilyIdOrderByIdAsc(family.getId())) {
            memberMap.put(m.getUserId(), m);
        }
        List<FamilyMemberView> views = users.stream()
                .map(u -> {
                    FamilyMemberEntity m = memberMap.get(u.getId());
                    return new FamilyMemberView(
                            u.getId(),
                            u.getUsername(),
                            u.getDisplayName(),
                            u.getRole(),
                            m != null ? m.getJoinedAt() : u.getCreatedAt()
                    );
                })
                .toList();
        return new FamilyOverviewView(family.getId(), family.getFamilyName(), family.getDeploymentTier(), family.getOwnerUserId(), views);
    }

    private void upsertMember(Long familyId, Long userId, String role, String nickname) {
        FamilyMemberEntity member = memberRepository.findByFamilyIdAndUserId(familyId, userId)
                .orElseGet(FamilyMemberEntity::new);
        member.setFamilyId(familyId);
        member.setUserId(userId);
        member.setRole(role);
        member.setNickname(nickname != null ? nickname : "");
        if (member.getJoinedAt() == null) {
            member.setJoinedAt(Instant.now());
        }
        memberRepository.save(member);
    }

    private void requireAdmin(UserPrincipal user) {
        if (user == null || !"ADMIN".equalsIgnoreCase(user.role())) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "仅家庭管理员（ADMIN）可执行此操作");
        }
    }

    private String normalizeInviteRole(String raw) {
        if (raw == null || raw.isBlank()) return "MEMBER";
        String up = raw.trim().toUpperCase(Locale.ROOT);
        if ("MEMBER".equals(up) || "CHILD".equals(up)) return up;
        throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "邀请角色仅支持 MEMBER 或 CHILD");
    }

    private String normalizeMemberRole(String raw) {
        String up = raw != null ? raw.trim().toUpperCase(Locale.ROOT) : "";
        if (!ALLOWED_ROLES.contains(up)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "非法角色：" + raw);
        }
        return up;
    }

    private String normalizeTier(String raw) {
        if (raw == null || raw.isBlank()) return "HOME_PRIVATE";
        String up = raw.trim().toUpperCase(Locale.ROOT);
        return List.of("HOME_PRIVATE", "MULTI_HOME_LAN", "CLOUD_READY").contains(up) ? up : "HOME_PRIVATE";
    }
}
