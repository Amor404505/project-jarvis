package com.jarvis.core.service;

import com.jarvis.core.entity.EduChatMessageEntity;
import com.jarvis.core.entity.EduExerciseEntity;
import com.jarvis.core.entity.EduMistakeEntity;
import com.jarvis.core.entity.EduProfileEntity;
import com.jarvis.core.repository.EduChatMessageRepository;
import com.jarvis.core.repository.EduExerciseRepository;
import com.jarvis.core.repository.EduMistakeRepository;
import com.jarvis.core.repository.EduProfileRepository;
import com.jarvis.core.security.UserPrincipal;
import com.jarvis.core.service.EduCurriculumCatalog.KnowledgeCardView;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

@Service
public class EducationService {

    private static final Set<String> UNSAFE_KEYWORDS = Set.of(
            "暴力", "赌博", "色情", "自残", "武器", "毒品"
    );

    private final EduProfileRepository profileRepository;
    private final EduExerciseRepository exerciseRepository;
    private final EduMistakeRepository mistakeRepository;
    private final AuditService auditService;
    private EduChatMessageRepository chatMessageRepository;
    private AiClientService aiClientService;
    private ModelRoutingService modelRoutingService;

    public EducationService(
            EduProfileRepository profileRepository,
            EduExerciseRepository exerciseRepository,
            EduMistakeRepository mistakeRepository,
            AuditService auditService
    ) {
        this.profileRepository = profileRepository;
        this.exerciseRepository = exerciseRepository;
        this.mistakeRepository = mistakeRepository;
        this.auditService = auditService;
    }

    @Autowired(required = false)
    public void setChatMessageRepository(EduChatMessageRepository chatMessageRepository) {
        this.chatMessageRepository = chatMessageRepository;
    }

    @Autowired(required = false)
    public void setAiClientService(AiClientService aiClientService) {
        this.aiClientService = aiClientService;
    }

    @Autowired(required = false)
    public void setModelRoutingService(ModelRoutingService modelRoutingService) {
        this.modelRoutingService = modelRoutingService;
    }

    public record ProfileCreateRequest(String childName, Integer ageYears, String gradeLevel, String semester, Integer dailyLimitMinutes) {}
    public record ProfileUpdateRequest(String childName, Integer ageYears, String gradeLevel, String semester, Integer dailyLimitMinutes) {}
    public record GenerateExerciseRequest(Long profileId, String subject, String topic) {}
    public record SubmitAnswerRequest(String answer, Integer spentMinutes) {}
    public record KnowledgeCardCheckRequest(Long profileId, String cardKey, String answer, Boolean completedTry) {}
    public record PetInteractRequest(Long profileId, String action) {}
    public record EduQaRequest(Long profileId, String question) {}

    public record ExercisePublicView(
            Long id,
            Long profileId,
            String subject,
            String gradeLevel,
            String question,
            String referenceHint,
            String studentAnswer,
            Boolean isCorrect,
            String feedback,
            String status,
            Instant createdAt
    ) {}

    @Transactional(readOnly = true)
    public List<EduProfileEntity> listProfiles(UserPrincipal user) {
        return profileRepository.findByFamilyIdOrderByIdAsc(user.effectiveFamilyId());
    }

    @Transactional
    public EduProfileEntity createProfile(UserPrincipal user, ProfileCreateRequest req) {
        String name = req.childName() != null ? req.childName().trim() : "";
        if (name.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "儿童姓名/昵称不能为空");
        }
        checkSafeContent(name);
        EduProfileEntity p = new EduProfileEntity();
        p.setFamilyId(user.effectiveFamilyId());
        p.setUserId(user.userId());
        p.setChildName(name);
        p.setAgeYears(req.ageYears() != null ? Math.max(4, Math.min(18, req.ageYears())) : 8);
        p.setGradeLevel(req.gradeLevel() != null && !req.gradeLevel().isBlank() ? req.gradeLevel().trim() : "三年级");
        p.setSemester(EduCurriculumCatalog.normalizeSemester(req.semester()));
        p.setDailyLimitMinutes(req.dailyLimitMinutes() != null ? Math.max(10, Math.min(180, req.dailyLimitMinutes())) : 45);
        p.setSafeModeEnforced(true);
        p = profileRepository.save(p);
        auditService.record(user.userId(), user.username(), "EDU_PROFILE_CREATE", "LOW",
                p.getChildName() + " (" + p.getGradeLevel() + " " + EduCurriculumCatalog.semesterLabel(p.getSemester()) + ")");
        return p;
    }

    @Transactional
    public EduProfileEntity updateProfile(UserPrincipal user, Long profileId, ProfileUpdateRequest req) {
        EduProfileEntity p = profileRepository.findById(profileId)
                .filter(item -> item.getFamilyId().equals(user.effectiveFamilyId()))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "学习档案不存在"));
        if (req.childName() != null && !req.childName().isBlank()) {
            String trimmed = req.childName().trim();
            checkSafeContent(trimmed);
            p.setChildName(trimmed);
        }
        if (req.ageYears() != null) {
            p.setAgeYears(Math.max(4, Math.min(18, req.ageYears())));
        }
        if (req.gradeLevel() != null && !req.gradeLevel().isBlank()) {
            p.setGradeLevel(req.gradeLevel().trim());
        }
        if (req.semester() != null && !req.semester().isBlank()) {
            p.setSemester(EduCurriculumCatalog.normalizeSemester(req.semester()));
        }
        if (req.dailyLimitMinutes() != null) {
            p.setDailyLimitMinutes(Math.max(10, Math.min(180, req.dailyLimitMinutes())));
        }
        p = profileRepository.save(p);
        auditService.record(user.userId(), user.username(), "EDU_PROFILE_UPDATE", "LOW",
                p.getChildName() + " (" + p.getGradeLevel() + " " + EduCurriculumCatalog.semesterLabel(p.getSemester()) + ")");
        return p;
    }

    @Transactional(readOnly = true)
    public List<KnowledgeCardView> listKnowledgeCards(UserPrincipal user, Long profileId, String subject) {
        EduProfileEntity p = findOwnedProfile(user, profileId);
        return EduCurriculumCatalog.listCards(p.getGradeLevel(), p.getAgeYears(), p.getSemester(), subject);
    }

    @Transactional
    public Map<String, Object> checkKnowledgeCard(UserPrincipal user, KnowledgeCardCheckRequest req) {
        EduProfileEntity p = findOwnedProfile(user, req.profileId());
        KnowledgeCardView card = EduCurriculumCatalog.findCard(p.getGradeLevel(), p.getAgeYears(), p.getSemester(), req.cardKey());
        if (card == null) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "知识点卡片不存在：" + req.cardKey());
        }
        if (Boolean.TRUE.equals(req.completedTry())) {
            int bonus = 1;
            p.setPetStars(p.getPetStars() + bonus);
            p = profileRepository.save(p);
            return Map.of(
                    "correct", true,
                    "completedTry", true,
                    "starsEarned", bonus,
                    "petStars", p.getPetStars(),
                    "petReaction", "HAPPY",
                    "feedback", "太棒啦！" + p.getChildName() + "完成了动手小尝试「" + card.funTryTitle() + "」，3D 小狗开心地转圈圈并送你 " + bonus + " 颗小星星！"
            );
        }

        String ans = req.answer() != null ? req.answer().trim() : "";
        if (ans.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "请先选择一个答案哦");
        }
        checkSafeContent(ans);
        boolean correct = ans.equalsIgnoreCase(card.expectedAnswer());
        int starsEarned = 0;
        if (correct) {
            starsEarned = card.starReward();
            p.setPetStars(p.getPetStars() + starsEarned);
            p.setUsedTodayMinutes(p.getUsedTodayMinutes() + 1);
            p = profileRepository.save(p);
        }
        return Map.of(
                "correct", correct,
                "completedTry", false,
                "starsEarned", starsEarned,
                "petStars", p.getPetStars(),
                "petReaction", correct ? "CELEBRATE" : "ENCOURAGE",
                "feedback", correct
                        ? "答对啦！真厉害，小狗为你鼓掌欢呼，奖励 +" + starsEarned + " 颗星星！"
                        : "再想一想哦～小提示：" + card.quizHint()
        );
    }

    @Transactional
    public Map<String, Object> interactWithPet(UserPrincipal user, PetInteractRequest req) {
        EduProfileEntity p = findOwnedProfile(user, req.profileId());
        String action = req.action() != null ? req.action().trim().toUpperCase(Locale.ROOT) : "PET_HEAD";
        String speech;
        String reaction;
        switch (action) {
            case "THROW_BALL" -> {
                reaction = "CHASE_BALL";
                speech = "汪汪！" + p.getChildName() + "扔的球我接到啦，再来一次！";
            }
            case "FEED_TREAT" -> {
                if (p.getPetStars() <= 0) {
                    return Map.of(
                            "ok", false,
                            "petStars", p.getPetStars(),
                            "petReaction", "SIT_LISTEN",
                            "speech", "小碗空空的～答对知识点小挑战或完成小尝试就能赚小星星换零食哦！"
                    );
                }
                p.setPetStars(p.getPetStars() - 1);
                p = profileRepository.save(p);
                reaction = "EAT_TREAT";
                speech = "啊呜～小饼干真香！谢谢" + p.getChildName() + "，我们继续加油探索知识吧！";
            }
            case "TRICK_JUMP" -> {
                reaction = "HAPPY";
                speech = "嘿咻！看我高高跳起转圈圈，厉害吧！";
            }
            default -> {
                reaction = "HAPPY";
                speech = "呼噜噜～被" + p.getChildName() + "摸摸头好开心，今天想学哪个小知识呀？";
            }
        }
        return Map.of(
                "ok", true,
                "action", action,
                "petStars", p.getPetStars(),
                "petReaction", reaction,
                "speech", speech
        );
    }

    @Transactional(readOnly = true)
    public List<EduChatMessageEntity> listQaHistory(UserPrincipal user, Long profileId) {
        findOwnedProfile(user, profileId);
        if (chatMessageRepository == null) return List.of();
        return chatMessageRepository.findTop40ByProfileIdOrderByCreatedAtAscIdAsc(profileId);
    }

    @Transactional
    public Map<String, Object> askChildQa(UserPrincipal user, EduQaRequest req) {
        EduProfileEntity p = findOwnedProfile(user, req.profileId());
        if (p.getUsedTodayMinutes() >= p.getDailyLimitMinutes()) {
            throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS,
                    "今日学习时长已达家长设定上限（" + p.getDailyLimitMinutes() + " 分钟），先休息一下眼睛和小狗玩一会儿吧");
        }
        String question = req.question() != null ? req.question().trim() : "";
        if (question.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "请先输入你想问的问题");
        }
        checkSafeContent(question);

        List<EduChatMessageEntity> prevMsgs = chatMessageRepository != null
                ? chatMessageRepository.findTop40ByProfileIdOrderByCreatedAtAscIdAsc(p.getId())
                : List.of();
        int skipCount = Math.max(0, prevMsgs.size() - 10);
        List<Map<String, String>> historyList = prevMsgs.stream()
                .skip(skipCount)
                .map(m -> Map.of("role", m.getRole(), "content", m.getContent()))
                .toList();

        EduChatMessageEntity userMsg = new EduChatMessageEntity();
        userMsg.setFamilyId(user.effectiveFamilyId());
        userMsg.setProfileId(p.getId());
        userMsg.setRole("user");
        userMsg.setContent(question);
        if (chatMessageRepository != null) {
            userMsg = chatMessageRepository.save(userMsg);
        }

        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("child_name", p.getChildName());
        payload.put("age_years", p.getAgeYears());
        payload.put("grade_level", p.getGradeLevel());
        payload.put("semester", EduCurriculumCatalog.semesterLabel(p.getSemester()));
        payload.put("question", question);
        payload.put("history", historyList);
        if (modelRoutingService != null) {
            try {
                var route = modelRoutingService.resolveSceneRoute(user.userId(), null, null, "chat_default");
                if (route.providerConfig() != null) payload.put("provider_config", route.providerConfig());
                if (route.fallbackProviderConfig() != null) payload.put("fallback_provider_config", route.fallbackProviderConfig());
            } catch (Exception ignored) {
                // ignore routing resolution errors and let ai-service or local fallback handle
            }
        }

        String replyText = null;
        String usedProvider = "local-tutor";
        String usedModel = "jarvis-kid-guide";
        String petReaction = "HAPPY";

        if (aiClientService != null) {
            Map<String, Object> aiResp = aiClientService.educationChat(payload);
            if (aiResp != null && aiResp.get("reply") != null && !String.valueOf(aiResp.get("reply")).isBlank()) {
                replyText = String.valueOf(aiResp.get("reply"));
                usedProvider = String.valueOf(aiResp.getOrDefault("provider", "ai-service"));
                usedModel = String.valueOf(aiResp.getOrDefault("model", "kid-tutor"));
                petReaction = String.valueOf(aiResp.getOrDefault("pet_reaction", "HAPPY"));
            }
        }
        if (replyText == null || replyText.isBlank()) {
            replyText = buildLocalChildTutorReply(p, question);
        }

        EduChatMessageEntity assistantMsg = new EduChatMessageEntity();
        assistantMsg.setFamilyId(user.effectiveFamilyId());
        assistantMsg.setProfileId(p.getId());
        assistantMsg.setRole("assistant");
        assistantMsg.setContent(replyText);
        assistantMsg.setProvider(usedProvider);
        assistantMsg.setModel(usedModel);
        if (chatMessageRepository != null) {
            assistantMsg = chatMessageRepository.save(assistantMsg);
        }

        p.setUsedTodayMinutes(p.getUsedTodayMinutes() + 1);
        p = profileRepository.save(p);

        Map<String, Object> res = new LinkedHashMap<>();
        res.put("userMessage", userMsg);
        res.put("assistantMessage", assistantMsg);
        res.put("petReaction", petReaction);
        res.put("usedTodayMinutes", p.getUsedTodayMinutes());
        res.put("dailyLimitMinutes", p.getDailyLimitMinutes());
        return res;
    }

    private EduProfileEntity findOwnedProfile(UserPrincipal user, Long profileId) {
        if (profileId == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "请先选择儿童学习档案");
        }
        return profileRepository.findById(profileId)
                .filter(item -> item.getFamilyId().equals(user.effectiveFamilyId()))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "学习档案不存在"));
    }

    private static String buildLocalChildTutorReply(EduProfileEntity p, String question) {
        String sem = EduCurriculumCatalog.semesterLabel(p.getSemester());
        return String.format(
                "你好呀，%s！这个问题真棒（很符合%s%s的好奇心）！\n"
                        + "我们先一起拆解一下：\n"
                        + "1）想想你在生活里或课本里有没有见过类似的现象？\n"
                        + "2）关于「%s」，试着先用自己的话猜一个原因，再告诉我你的猜测，我和旁边的小狗一起帮你揭晓答案并送你小星星哦！",
                p.getChildName(),
                p.getGradeLevel(),
                sem,
                question.length() > 36 ? question.substring(0, 36) + "..." : question
        );
    }

    @Transactional
    public ExercisePublicView generateExercise(UserPrincipal user, GenerateExerciseRequest req) {
        EduProfileEntity profile = profileRepository.findById(req.profileId())
                .filter(p -> p.getFamilyId().equals(user.effectiveFamilyId()))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "学习档案不存在"));

        if (profile.getUsedTodayMinutes() >= profile.getDailyLimitMinutes()) {
            throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS, "今日学习时长已达家长设定上限（" + profile.getDailyLimitMinutes() + " 分钟），请先休息眼睛");
        }

        String subject = req.subject() != null && !req.subject().isBlank()
                ? req.subject().trim().toUpperCase(Locale.ROOT)
                : "MATH";
        String topic = req.topic() != null ? req.topic().trim() : "";
        checkSafeContent(topic);

        int seed = (int) ((System.currentTimeMillis() % 15) + Math.max(3, profile.getAgeYears()));
        String question;
        String hint;
        String expected;

        switch (subject) {
            case "ENGLISH" -> {
                question = "请写出英文单词「apple」的中文意思，或用它造一个简单句子：";
                hint = "提示：这是一种常见的红色或绿色水果，每天吃一个对身体很好。";
                expected = "苹果";
            }
            case "CHINESE" -> {
                question = "请写出「春眠不觉晓」的下一句古诗：";
                hint = "提示：作者是孟浩然，描写春天早晨听到鸟儿叫声。";
                expected = "处处闻啼鸟";
            }
            default -> {
                subject = "MATH";
                int a = seed + 12;
                int b = Math.max(4, profile.getAgeYears());
                question = String.format("计算：%d × %d + %d = ？", a, b, 6);
                hint = String.format("引导思路：先算乘法 %d × %d，再把结果加上 6 哦（先自己动脑算一算）。", a, b);
                expected = String.valueOf(a * b + 6);
            }
        }

        EduExerciseEntity ex = new EduExerciseEntity();
        ex.setFamilyId(user.effectiveFamilyId());
        ex.setProfileId(profile.getId());
        ex.setSubject(subject);
        ex.setGradeLevel(profile.getGradeLevel());
        ex.setQuestion(question);
        ex.setReferenceHint(hint);
        ex.setExpectedAnswer(expected);
        ex.setStatus("ASSIGNED");
        ex = exerciseRepository.save(ex);
        return toPublicView(ex);
    }

    @Transactional
    public ExercisePublicView submitAnswer(UserPrincipal user, Long exerciseId, SubmitAnswerRequest req) {
        EduExerciseEntity ex = exerciseRepository.findById(exerciseId)
                .filter(e -> e.getFamilyId().equals(user.effectiveFamilyId()))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "练习题不存在"));
        EduProfileEntity profile = profileRepository.findById(ex.getProfileId())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "学习档案不存在"));

        String ans = req.answer() != null ? req.answer().trim() : "";
        if (ans.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "请先填写你的答案再提交");
        }
        checkSafeContent(ans);

        boolean correct = ans.equalsIgnoreCase(ex.getExpectedAnswer()) || ans.contains(ex.getExpectedAnswer());
        ex.setStudentAnswer(ans);
        ex.setIsCorrect(correct);
        ex.setStatus("GRADED");
        ex.setGradedAt(Instant.now());
        ex.setFeedback(correct
                ? "回答正确！思路清晰，继续保持。"
                : "这次还差一点点～请回看引导提示：" + ex.getReferenceHint() + "（已自动加入错题本）");
        ex = exerciseRepository.save(ex);

        int mins = req.spentMinutes() != null ? Math.max(1, Math.min(60, req.spentMinutes())) : 3;
        profile.setUsedTodayMinutes(profile.getUsedTodayMinutes() + mins);
        profileRepository.save(profile);

        if (!correct) {
            EduMistakeEntity mistake = new EduMistakeEntity();
            mistake.setFamilyId(user.effectiveFamilyId());
            mistake.setProfileId(profile.getId());
            mistake.setExerciseId(ex.getId());
            mistake.setSubject(ex.getSubject());
            mistake.setQuestion(ex.getQuestion());
            mistake.setStudentAnswer(ans);
            mistake.setGuidanceNote(ex.getReferenceHint());
            mistake.setMastered(false);
            mistakeRepository.save(mistake);
        }

        return toPublicView(ex);
    }

    @Transactional(readOnly = true)
    public List<ExercisePublicView> listExercises(UserPrincipal user, Long profileId) {
        return exerciseRepository.findByProfileIdOrderByCreatedAtDescIdDesc(profileId).stream()
                .filter(e -> e.getFamilyId().equals(user.effectiveFamilyId()))
                .map(this::toPublicView)
                .toList();
    }

    @Transactional(readOnly = true)
    public List<EduMistakeEntity> listMistakes(UserPrincipal user, Long profileId) {
        return mistakeRepository.findByProfileIdOrderByCreatedAtDescIdDesc(profileId).stream()
                .filter(m -> m.getFamilyId().equals(user.effectiveFamilyId()))
                .toList();
    }

    @Transactional
    public EduMistakeEntity markMistakeMastered(UserPrincipal user, Long mistakeId) {
        EduMistakeEntity m = mistakeRepository.findById(mistakeId)
                .filter(item -> item.getFamilyId().equals(user.effectiveFamilyId()))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "错题记录不存在"));
        m.setMastered(true);
        return mistakeRepository.save(m);
    }

    @Transactional(readOnly = true)
    public Map<String, Object> getParentProgress(UserPrincipal user, Long profileId) {
        if ("CHILD".equalsIgnoreCase(user.role())) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "家长学习总览仅限成人家庭成员或管理员查看");
        }
        EduProfileEntity profile = profileRepository.findById(profileId)
                .filter(p -> p.getFamilyId().equals(user.effectiveFamilyId()))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "学习档案不存在"));
        List<EduExerciseEntity> all = exerciseRepository.findByProfileIdOrderByCreatedAtDescIdDesc(profileId);
        long graded = all.stream().filter(e -> e.getIsCorrect() != null).count();
        long correct = all.stream().filter(e -> Boolean.TRUE.equals(e.getIsCorrect())).count();
        long unmasteredMistakes = mistakeRepository.findByProfileIdOrderByCreatedAtDescIdDesc(profileId).stream()
                .filter(m -> !m.isMastered())
                .count();
        Map<String, Object> res = new LinkedHashMap<>();
        res.put("profile", profile);
        res.put("totalExercises", all.size());
        res.put("gradedCount", graded);
        res.put("correctCount", correct);
        res.put("accuracyPct", graded > 0 ? Math.round((correct * 100.0) / graded) : 0);
        res.put("unmasteredMistakes", unmasteredMistakes);
        return res;
    }

    private static void checkSafeContent(String text) {
        if (text == null || text.isBlank()) return;
        for (String kw : UNSAFE_KEYWORDS) {
            if (text.contains(kw)) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "内容安全拦截：检测到不适合儿童学习的内容");
            }
        }
    }

    private ExercisePublicView toPublicView(EduExerciseEntity e) {
        return new ExercisePublicView(
                e.getId(),
                e.getProfileId(),
                e.getSubject(),
                e.getGradeLevel(),
                e.getQuestion(),
                e.getReferenceHint(),
                e.getStudentAnswer(),
                e.getIsCorrect(),
                e.getFeedback(),
                e.getStatus(),
                e.getCreatedAt()
        );
    }
}
