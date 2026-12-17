package com.jarvis.core.entity;

import jakarta.persistence.*;

import java.time.Instant;

@Entity
@Table(name = "edu_exercises", indexes = {
        @Index(name = "idx_ee_profile_status", columnList = "profile_id, status, created_at")
})
public class EduExerciseEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "family_id", nullable = false)
    private Long familyId = 1L;

    @Column(name = "profile_id", nullable = false)
    private Long profileId;

    @Column(name = "subject", nullable = false, length = 32)
    private String subject;

    @Column(name = "grade_level", nullable = false, length = 32)
    private String gradeLevel;

    @Column(name = "question", nullable = false, columnDefinition = "TEXT")
    private String question;

    @Column(name = "reference_hint", nullable = false, length = 500)
    private String referenceHint;

    @Column(name = "expected_answer", nullable = false, length = 255)
    private String expectedAnswer;

    @Column(name = "student_answer", length = 255)
    private String studentAnswer;

    @Column(name = "is_correct")
    private Boolean isCorrect;

    @Column(name = "feedback", length = 500)
    private String feedback;

    @Column(name = "status", nullable = false, length = 24)
    private String status = "ASSIGNED";

    @Column(name = "created_at", nullable = false)
    private Instant createdAt = Instant.now();

    @Column(name = "graded_at")
    private Instant gradedAt;

    public Long getId() { return id; }
    public Long getFamilyId() { return familyId; }
    public void setFamilyId(Long familyId) { this.familyId = (familyId != null && familyId > 0) ? familyId : 1L; }
    public Long getProfileId() { return profileId; }
    public void setProfileId(Long profileId) { this.profileId = profileId; }
    public String getSubject() { return subject; }
    public void setSubject(String subject) { this.subject = subject; }
    public String getGradeLevel() { return gradeLevel; }
    public void setGradeLevel(String gradeLevel) { this.gradeLevel = gradeLevel; }
    public String getQuestion() { return question; }
    public void setQuestion(String question) { this.question = question; }
    public String getReferenceHint() { return referenceHint; }
    public void setReferenceHint(String referenceHint) { this.referenceHint = referenceHint; }
    public String getExpectedAnswer() { return expectedAnswer; }
    public void setExpectedAnswer(String expectedAnswer) { this.expectedAnswer = expectedAnswer; }
    public String getStudentAnswer() { return studentAnswer; }
    public void setStudentAnswer(String studentAnswer) { this.studentAnswer = studentAnswer; }
    public Boolean getIsCorrect() { return isCorrect; }
    public void setIsCorrect(Boolean correct) { isCorrect = correct; }
    public String getFeedback() { return feedback; }
    public void setFeedback(String feedback) { this.feedback = feedback; }
    public String getStatus() { return status; }
    public void setStatus(String status) { this.status = status; }
    public Instant getCreatedAt() { return createdAt; }
    public void setCreatedAt(Instant createdAt) { this.createdAt = createdAt; }
    public Instant getGradedAt() { return gradedAt; }
    public void setGradedAt(Instant gradedAt) { this.gradedAt = gradedAt; }
}
