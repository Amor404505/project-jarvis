package com.jarvis.core.service;

import com.jarvis.core.entity.FamilyEventEntity;
import com.jarvis.core.entity.FamilyNotificationEntity;
import com.jarvis.core.repository.FamilyEventRepository;
import com.jarvis.core.repository.FamilyNotificationRepository;
import com.jarvis.core.security.UserPrincipal;
import com.jarvis.core.smarthome.service.SmartHomeEventBroker;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Map;

@Service
public class FamilyScheduleService {

    private final FamilyEventRepository eventRepository;
    private final FamilyNotificationRepository notificationRepository;
    private final AuditService auditService;
    private SmartHomeEventBroker eventBroker;

    public FamilyScheduleService(
            FamilyEventRepository eventRepository,
            FamilyNotificationRepository notificationRepository,
            AuditService auditService
    ) {
        this.eventRepository = eventRepository;
        this.notificationRepository = notificationRepository;
        this.auditService = auditService;
    }

    @Autowired(required = false)
    public void setEventBroker(SmartHomeEventBroker eventBroker) {
        this.eventBroker = eventBroker;
    }

    public record EventCreateRequest(
            String title,
            String category,
            Instant eventTime,
            Instant remindAt,
            String repeatRule,
            String notes
    ) {}

    public record NotificationCreateRequest(String title, String content, String level, String channel) {}

    @Transactional(readOnly = true)
    public List<FamilyEventEntity> listEvents(UserPrincipal user) {
        return eventRepository.findByFamilyIdOrderByEventTimeAscIdAsc(user.effectiveFamilyId());
    }

    @Transactional
    public FamilyEventEntity createEvent(UserPrincipal user, EventCreateRequest req) {
        String title = req.title() != null ? req.title().trim() : "";
        if (title.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "日程标题不能为空");
        }
        Instant evTime = req.eventTime() != null ? req.eventTime() : Instant.now().plus(1, ChronoUnit.HOURS);
        FamilyEventEntity entity = new FamilyEventEntity();
        entity.setFamilyId(user.effectiveFamilyId());
        entity.setCreatorUserId(user.userId());
        entity.setTitle(title);
        entity.setCategory(req.category() != null && !req.category().isBlank() ? req.category().trim().toUpperCase() : "GENERAL");
        entity.setEventTime(evTime);
        entity.setRemindAt(req.remindAt() != null ? req.remindAt() : evTime.minus(15, ChronoUnit.MINUTES));
        entity.setRepeatRule(req.repeatRule() != null && !req.repeatRule().isBlank() ? req.repeatRule().trim().toUpperCase() : "NONE");
        entity.setNotes(req.notes() != null ? req.notes().trim() : null);
        entity.setStatus("SCHEDULED");
        entity = eventRepository.save(entity);
        auditService.record(user.userId(), user.username(), "FAMILY_EVENT_CREATE", "LOW", entity.getTitle());
        return entity;
    }

    @Transactional
    public FamilyEventEntity completeEvent(UserPrincipal user, Long eventId) {
        FamilyEventEntity ev = eventRepository.findById(eventId)
                .filter(e -> e.getFamilyId().equals(user.effectiveFamilyId()))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "家庭日程不存在"));
        ev.setStatus("COMPLETED");
        return eventRepository.save(ev);
    }

    @Transactional
    public void deleteEvent(UserPrincipal user, Long eventId) {
        FamilyEventEntity ev = eventRepository.findById(eventId)
                .filter(e -> e.getFamilyId().equals(user.effectiveFamilyId()))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "家庭日程不存在"));
        eventRepository.delete(ev);
    }

    @Transactional(readOnly = true)
    public List<FamilyNotificationEntity> listNotifications(UserPrincipal user) {
        return notificationRepository.findTop50ByFamilyIdOrderByCreatedAtDescIdDesc(user.effectiveFamilyId());
    }

    @Transactional
    public FamilyNotificationEntity publishNotification(UserPrincipal user, NotificationCreateRequest req) {
        String title = req.title() != null ? req.title().trim() : "";
        String content = req.content() != null ? req.content().trim() : "";
        if (title.isEmpty() || content.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "通知标题和内容不能为空");
        }
        return saveAndBroadcastNotification(
                user.effectiveFamilyId(),
                null,
                title,
                content,
                req.level() != null ? req.level().trim().toUpperCase() : "INFO",
                req.channel() != null ? req.channel().trim().toUpperCase() : "MULTI_DEVICE"
        );
    }

    @Transactional
    public FamilyNotificationEntity markNotificationRead(UserPrincipal user, Long id) {
        FamilyNotificationEntity n = notificationRepository.findById(id)
                .filter(item -> item.getFamilyId().equals(user.effectiveFamilyId()))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "通知不存在"));
        n.setReadFlag(true);
        return notificationRepository.save(n);
    }

    @Scheduled(fixedDelay = 30000)
    @Transactional
    public int dispatchDueReminders() {
        Instant now = Instant.now();
        List<FamilyEventEntity> due = eventRepository.findByRemindedFalseAndStatusAndRemindAtLessThanEqual("SCHEDULED", now);
        int sent = 0;
        for (FamilyEventEntity ev : due) {
            saveAndBroadcastNotification(
                    ev.getFamilyId(),
                    ev.getCreatorUserId(),
                    "日程提醒：" + ev.getTitle(),
                    "家庭日程「" + ev.getTitle() + "」即将开始（" + ev.getCategory() + "）",
                    "REMINDER",
                    "MULTI_DEVICE"
            );
            ev.setReminded(true);
            eventRepository.save(ev);
            sent++;
        }
        return sent;
    }

    private FamilyNotificationEntity saveAndBroadcastNotification(
            Long familyId,
            Long targetUserId,
            String title,
            String content,
            String level,
            String channel
    ) {
        FamilyNotificationEntity n = new FamilyNotificationEntity();
        n.setFamilyId(familyId);
        n.setTargetUserId(targetUserId);
        n.setTitle(title);
        n.setContent(content);
        n.setLevel(level);
        n.setChannel(channel);
        n.setReadFlag(false);
        n = notificationRepository.save(n);
        if (eventBroker != null) {
            eventBroker.publish("family_notification", Map.of(
                    "id", n.getId(),
                    "title", n.getTitle(),
                    "content", n.getContent(),
                    "level", n.getLevel()
            ));
        }
        return n;
    }
}
