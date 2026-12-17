package com.jarvis.core.repository;

import com.jarvis.core.entity.FamilyMemberEntity;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface FamilyMemberRepository extends JpaRepository<FamilyMemberEntity, Long> {
    List<FamilyMemberEntity> findByFamilyIdOrderByIdAsc(Long familyId);
    Optional<FamilyMemberEntity> findByFamilyIdAndUserId(Long familyId, Long userId);
    long countByFamilyIdAndRole(Long familyId, String role);
}
