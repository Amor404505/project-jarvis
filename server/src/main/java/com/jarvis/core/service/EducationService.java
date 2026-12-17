package com.jarvis.core.service;

import com.jarvis.core.entity.EduExerciseEntity;
import com.jarvis.core.entity.EduMistakeEntity;
import com.jarvis.core.entity.EduProfileEntity;
import com.jarvis.core.repository.EduExerciseRepository;
import com.jarvis.core.repository.EduMistakeRepository;
import com.jarvis.core.repository.EduProfileRepository;
import com.jarvis.core.security.UserPrincipal;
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

    public record ProfileCreateRequest(String childName, Integer ageYears, String gradeLevel, Integer dailyLimitMinutes) {}
    public record GenerateExerciseRequest(Long profileId, String subject, String topic) {}
    public record SubmitAnswerRequest(String answer, Integer spentMinutes) {}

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
        p.setDailyLimitMinutes(req.dailyLimitMinutes() != null ? Math.max(10, Math.min(180, req.dailyLimitMinutes())) : 45);
        p.setSafeModeEnforced(true);
        p = profileRepository.save(p);
        auditService.record(user.userId(), user.username(), "EDU_PROFILE_CREATE", "LOW", p.getChildName() + " (" + p.getGradeLevel() + ")");
        return p;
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
