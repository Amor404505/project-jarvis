package com.jarvis.core.repository;

import com.jarvis.core.entity.FamilyInviteEntity;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface FamilyInviteRepository extends JpaRepository<FamilyInviteEntity, Long> {
    Optional<FamilyInviteEntity> findByInviteCode(String inviteCode);
    List<FamilyInviteEntity> findByFamilyIdOrderByCreatedAtDesc(Long familyId);
}
