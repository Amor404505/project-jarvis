package com.jarvis.core.controller;

import com.jarvis.core.security.UserPrincipal;
import com.jarvis.core.service.FamilyManagementService;
import com.jarvis.core.service.FamilyManagementService.CreateFamilyResult;
import com.jarvis.core.service.FamilyManagementService.FamilyOverviewView;
import com.jarvis.core.service.FamilyManagementService.InviteView;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/families")
public class FamilyManagementController {

    private final FamilyManagementService familyService;

    public FamilyManagementController(FamilyManagementService familyService) {
        this.familyService = familyService;
    }

    public record CreateFamilyRequest(String familyName, String deploymentTier) {}
    public record CreateInviteRequest(String targetRole, Integer ttlHours) {}
    public record JoinFamilyRequest(String inviteCode) {}
    public record UpdateMemberRoleRequest(String role) {}

    @GetMapping("/current")
    public FamilyOverviewView current(@AuthenticationPrincipal UserPrincipal user) {
        return familyService.getCurrentFamily(user);
    }

    @PostMapping
    public CreateFamilyResult create(
            @AuthenticationPrincipal UserPrincipal user,
            @RequestBody CreateFamilyRequest req
    ) {
        return familyService.createFamily(user, req.familyName(), req.deploymentTier());
    }

    @PostMapping("/invites")
    public InviteView createInvite(
            @AuthenticationPrincipal UserPrincipal user,
            @RequestBody(required = false) CreateInviteRequest req
    ) {
        String role = req != null ? req.targetRole() : "MEMBER";
        Integer ttl = req != null ? req.ttlHours() : 72;
        return familyService.createInvite(user, role, ttl);
    }

    @PostMapping("/join")
    public CreateFamilyResult join(
            @AuthenticationPrincipal UserPrincipal user,
            @RequestBody JoinFamilyRequest req
    ) {
        return familyService.joinByInvite(user, req.inviteCode());
    }

    @PatchMapping("/members/{userId}/role")
    public FamilyOverviewView updateRole(
            @AuthenticationPrincipal UserPrincipal user,
            @PathVariable Long userId,
            @RequestBody UpdateMemberRoleRequest req
    ) {
        return familyService.updateMemberRole(user, userId, req.role());
    }
}
