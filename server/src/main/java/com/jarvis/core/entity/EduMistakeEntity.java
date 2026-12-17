package com.jarvis.core.entity;

import jakarta.persistence.*;

import java.time.Instant;

@Entity
@Table(name = "edu_mistakes", indexes = {
        @Index(name = "idx_em_profile_mastered", columnList = "profile_id, mastered")
})
public class EduMistakeEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "family_id", nullable = false)
    private Long familyId = 1L;

    @Column(name = "profile_id", nullable = false)
    private Long profileId;

    @Column(name = "exercise_id", nullable = false)
    private Long exerciseId;

    @Column(name = "subject", nullable = false, length = 32)
    private String subject;

    @Column(name = "question", nullable = false, length = 500)
    private String question;

    @Column(name = "student_answer", nullable = false, length = 255)
    private String studentAnswer;

    @Column(name = "guidance_note", nullable = false, length = 500)
    private String guidanceNote;

    @Column(name = "mastered", nullable = false)
    private boolean mastered = false;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt = Instant.now();

    public Long getId() { return id; }
    public Long getFamilyId() { return familyId; }
    public void setFamilyId(Long familyId) { this.familyId = (familyId != null && familyId > 0) ? familyId : 1L; }
    public Long getProfileId() { return profileId; }
    public void setProfileId(Long profileId) { this.profileId = profileId; }
    public Long getExerciseId() { return exerciseId; }
    public void setExerciseId(Long exerciseId) { this.exerciseId = exerciseId; }
    public String getSubject() { return subject; }
    public void setSubject(String subject) { this.subject = subject; }
    public String getQuestion() { return question; }
    public void setQuestion(String question) { this.question = question; }
    public String getStudentAnswer() { return studentAnswer; }
    public void setStudentAnswer(String studentAnswer) { this.studentAnswer = studentAnswer; }
    public String getGuidanceNote() { return guidanceNote; }
    public void setGuidanceNote(String guidanceNote) { this.guidanceNote = guidanceNote; }
    public boolean isMastered() { return mastered; }
    public void setMastered(boolean mastered) { this.mastered = mastered; }
    public Instant getCreatedAt() { return createdAt; }
    public void setCreatedAt(Instant createdAt) { this.createdAt = createdAt; }
}
