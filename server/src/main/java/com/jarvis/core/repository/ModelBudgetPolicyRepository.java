package com.jarvis.core.repository;

import com.jarvis.core.entity.ModelBudgetPolicyEntity;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Optional;

public interface ModelBudgetPolicyRepository extends JpaRepository<ModelBudgetPolicyEntity, Long> {
    Optional<ModelBudgetPolicyEntity> findFirstByFamilyIdAndScopeKey(Long familyId, String scopeKey);
}
