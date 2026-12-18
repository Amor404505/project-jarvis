package com.jarvis.core.controller;

import com.jarvis.core.entity.EduChatMessageEntity;
import com.jarvis.core.entity.EduMistakeEntity;
import com.jarvis.core.entity.EduProfileEntity;
import com.jarvis.core.security.UserPrincipal;
import com.jarvis.core.service.EduCurriculumCatalog.KnowledgeCardView;
import com.jarvis.core.service.EducationService;
import com.jarvis.core.service.EducationService.EduQaRequest;
import com.jarvis.core.service.EducationService.ExercisePublicView;
import com.jarvis.core.service.EducationService.GenerateExerciseRequest;
import com.jarvis.core.service.EducationService.KnowledgeCardCheckRequest;
import com.jarvis.core.service.EducationService.PetInteractRequest;
import com.jarvis.core.service.EducationService.ProfileCreateRequest;
import com.jarvis.core.service.EducationService.ProfileUpdateRequest;
import com.jarvis.core.service.EducationService.SubmitAnswerRequest;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/education")
public class EducationController {

    private final EducationService educationService;

    public EducationController(EducationService educationService) {
        this.educationService = educationService;
    }

    @GetMapping("/profiles")
    public List<EduProfileEntity> listProfiles(@AuthenticationPrincipal UserPrincipal user) {
        return educationService.listProfiles(user);
    }

    @PostMapping("/profiles")
    public EduProfileEntity createProfile(
            @AuthenticationPrincipal UserPrincipal user,
            @RequestBody ProfileCreateRequest req
    ) {
        return educationService.createProfile(user, req);
    }

    @PutMapping("/profiles/{id}")
    public EduProfileEntity updateProfile(
            @AuthenticationPrincipal UserPrincipal user,
            @PathVariable Long id,
            @RequestBody ProfileUpdateRequest req
    ) {
        return educationService.updateProfile(user, id, req);
    }

    @GetMapping("/knowledge-cards")
    public List<KnowledgeCardView> listKnowledgeCards(
            @AuthenticationPrincipal UserPrincipal user,
            @RequestParam("profileId") Long profileId,
            @RequestParam(value = "subject", required = false) String subject
    ) {
        return educationService.listKnowledgeCards(user, profileId, subject);
    }

    @PostMapping("/knowledge-cards/check")
    public Map<String, Object> checkKnowledgeCard(
            @AuthenticationPrincipal UserPrincipal user,
            @RequestBody KnowledgeCardCheckRequest req
    ) {
        return educationService.checkKnowledgeCard(user, req);
    }

    @PostMapping("/pet/interact")
    public Map<String, Object> interactWithPet(
            @AuthenticationPrincipal UserPrincipal user,
            @RequestBody PetInteractRequest req
    ) {
        return educationService.interactWithPet(user, req);
    }

    @GetMapping("/qa")
    public List<EduChatMessageEntity> listQaHistory(
            @AuthenticationPrincipal UserPrincipal user,
            @RequestParam("profileId") Long profileId
    ) {
        return educationService.listQaHistory(user, profileId);
    }

    @PostMapping("/qa")
    public Map<String, Object> askChildQa(
            @AuthenticationPrincipal UserPrincipal user,
            @RequestBody EduQaRequest req
    ) {
        return educationService.askChildQa(user, req);
    }

    @GetMapping("/exercises")
    public List<ExercisePublicView> listExercises(
            @AuthenticationPrincipal UserPrincipal user,
            @RequestParam("profileId") Long profileId
    ) {
        return educationService.listExercises(user, profileId);
    }

    @PostMapping("/exercises/generate")
    public ExercisePublicView generateExercise(
            @AuthenticationPrincipal UserPrincipal user,
            @RequestBody GenerateExerciseRequest req
    ) {
        return educationService.generateExercise(user, req);
    }

    @PostMapping("/exercises/{id}/submit")
    public ExercisePublicView submitAnswer(
            @AuthenticationPrincipal UserPrincipal user,
            @PathVariable Long id,
            @RequestBody SubmitAnswerRequest req
    ) {
        return educationService.submitAnswer(user, id, req);
    }

    @GetMapping("/mistakes")
    public List<EduMistakeEntity> listMistakes(
            @AuthenticationPrincipal UserPrincipal user,
            @RequestParam("profileId") Long profileId
    ) {
        return educationService.listMistakes(user, profileId);
    }

    @PostMapping("/mistakes/{id}/mastered")
    public EduMistakeEntity markMastered(
            @AuthenticationPrincipal UserPrincipal user,
            @PathVariable Long id
    ) {
        return educationService.markMistakeMastered(user, id);
    }

    @GetMapping("/progress")
    public Map<String, Object> parentProgress(
            @AuthenticationPrincipal UserPrincipal user,
            @RequestParam("profileId") Long profileId
    ) {
        return educationService.getParentProgress(user, profileId);
    }
}
