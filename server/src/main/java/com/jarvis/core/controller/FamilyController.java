package com.jarvis.core.controller;

import com.jarvis.core.entity.FamilyEventEntity;
import com.jarvis.core.entity.FamilyNotificationEntity;
import com.jarvis.core.security.UserPrincipal;
import com.jarvis.core.service.FamilyScheduleService;
import com.jarvis.core.service.FamilyScheduleService.EventCreateRequest;
import com.jarvis.core.service.FamilyScheduleService.NotificationCreateRequest;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/family")
public class FamilyController {

    private final FamilyScheduleService familyScheduleService;

    public FamilyController(FamilyScheduleService familyScheduleService) {
        this.familyScheduleService = familyScheduleService;
    }

    @GetMapping("/events")
    public List<FamilyEventEntity> listEvents(@AuthenticationPrincipal UserPrincipal user) {
        return familyScheduleService.listEvents(user);
    }

    @PostMapping("/events")
    public FamilyEventEntity createEvent(
            @AuthenticationPrincipal UserPrincipal user,
            @RequestBody EventCreateRequest req
    ) {
        return familyScheduleService.createEvent(user, req);
    }

    @PostMapping("/events/{id}/complete")
    public FamilyEventEntity completeEvent(
            @AuthenticationPrincipal UserPrincipal user,
            @PathVariable Long id
    ) {
        return familyScheduleService.completeEvent(user, id);
    }

    @DeleteMapping("/events/{id}")
    public Map<String, String> deleteEvent(
            @AuthenticationPrincipal UserPrincipal user,
            @PathVariable Long id
    ) {
        familyScheduleService.deleteEvent(user, id);
        return Map.of("status", "deleted");
    }

    @GetMapping("/notifications")
    public List<FamilyNotificationEntity> listNotifications(@AuthenticationPrincipal UserPrincipal user) {
        return familyScheduleService.listNotifications(user);
    }

    @PostMapping("/notifications")
    public FamilyNotificationEntity publishNotification(
            @AuthenticationPrincipal UserPrincipal user,
            @RequestBody NotificationCreateRequest req
    ) {
        return familyScheduleService.publishNotification(user, req);
    }

    @PostMapping("/notifications/{id}/read")
    public FamilyNotificationEntity markRead(
            @AuthenticationPrincipal UserPrincipal user,
            @PathVariable Long id
    ) {
        return familyScheduleService.markNotificationRead(user, id);
    }
}
