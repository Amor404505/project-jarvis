package com.jarvis.core.service;

import com.jarvis.core.entity.ModelBudgetPolicyEntity;
import com.jarvis.core.repository.ModelBudgetPolicyRepository;
import com.jarvis.core.repository.ModelUsageLogRepository;
import com.jarvis.core.security.UserPrincipal;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.Locale;
import java.util.Set;

@Service
public class ModelBudgetService {

    private static final Set<String> ALLOWED_ACTIONS = Set.of("WARN", "FALLBACK", "BLOCK");
    private static final double EST_RMB_PER_1K_TOKENS = 0.004;

    private final ModelBudgetPolicyRepository policyRepository;
    private final ModelUsageLogRepository usageLogRepository;
    private final AuditService auditService;

    public ModelBudgetService(
            ModelBudgetPolicyRepository policyRepository,
            ModelUsageLogRepository usageLogRepository,
            AuditService auditService
    ) {
        this.policyRepository = policyRepository;
        this.usageLogRepository = usageLogRepository;
        this.auditService = auditService;
    }

    public record BudgetUpdateRequest(
            Long dailyTokenLimit,
            Long monthlyTokenLimit,
            Double dailyCostLimit,
            Double monthlyCostLimit,
            String exceedAction,
            Boolean enabled
    ) {}

    public record BudgetStatusView(
            Long familyId,
            long dailyTokenLimit,
            long monthlyTokenLimit,
            long dailyTokensUsed,
            long monthlyTokensUsed,
            double dailyCostEstimated,
            double monthlyCostEstimated,
            double dailyCostLimit,
            double monthlyCostLimit,
            String exceedAction,
            boolean enabled,
            boolean exceeded,
            String statusMessage
    ) {}

    @Transactional(readOnly = true)
    public BudgetStatusView getBudgetStatus(UserPrincipal user) {
        Long familyId = user.effectiveFamilyId();
        ModelBudgetPolicyEntity policy = policyRepository.findFirstByFamilyIdAndScopeKey(familyId, "global")
                .orElseGet(ModelBudgetPolicyEntity::new);
        Instant startOfDay = LocalDate.now(ZoneId.systemDefault()).atStartOfDay(ZoneId.systemDefault()).toInstant();
        Instant startOfMonth = LocalDate.now(ZoneId.systemDefault()).withDayOfMonth(1).atStartOfDay(ZoneId.systemDefault()).toInstant();
        Long dailyRaw = usageLogRepository.sumFamilyTotalTokensSince(familyId, startOfDay);
        Long monthlyRaw = usageLogRepository.sumFamilyTotalTokensSince(familyId, startOfMonth);
        long dailyUsed = dailyRaw != null ? dailyRaw : 0L;
        long monthlyUsed = monthlyRaw != null ? monthlyRaw : 0L;
        double dailyCost = round4((dailyUsed / 1000.0) * EST_RMB_PER_1K_TOKENS);
        double monthlyCost = round4((monthlyUsed / 1000.0) * EST_RMB_PER_1K_TOKENS);

        boolean exceeded = policy.isEnabled() && (
                dailyUsed >= policy.getDailyTokenLimit()
                        || monthlyUsed >= policy.getMonthlyTokenLimit()
                        || dailyCost >= policy.getDailyCostLimit()
                        || monthlyCost >= policy.getMonthlyCostLimit()
        );
        String msg = !policy.isEnabled()
                ? "预算熔断检查未启用"
                : exceeded
                    ? "已触发预算阈值（策略：" + policy.getExceedAction() + "）"
                    : "用量处于预算安全范围内";
        return new BudgetStatusView(
                familyId,
                policy.getDailyTokenLimit(),
                policy.getMonthlyTokenLimit(),
                dailyUsed,
                monthlyUsed,
                dailyCost,
                monthlyCost,
                policy.getDailyCostLimit(),
                policy.getMonthlyCostLimit(),
                policy.getExceedAction(),
                policy.isEnabled(),
                exceeded,
                msg
        );
    }

    @Transactional
    public BudgetStatusView updateBudgetPolicy(UserPrincipal user, BudgetUpdateRequest req) {
        if (!"ADMIN".equalsIgnoreCase(user.role())) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "仅管理员可修改模型预算与熔断策略");
        }
        Long familyId = user.effectiveFamilyId();
        ModelBudgetPolicyEntity policy = policyRepository.findFirstByFamilyIdAndScopeKey(familyId, "global")
                .orElseGet(() -> {
                    ModelBudgetPolicyEntity e = new ModelBudgetPolicyEntity();
                    e.setFamilyId(familyId);
                    e.setScopeKey("global");
                    return e;
                });
        if (req.dailyTokenLimit() != null) {
            policy.setDailyTokenLimit(Math.max(100L, req.dailyTokenLimit()));
        }
        if (req.monthlyTokenLimit() != null) {
            policy.setMonthlyTokenLimit(Math.max(1000L, req.monthlyTokenLimit()));
        }
        if (req.dailyCostLimit() != null) {
            policy.setDailyCostLimit(Math.max(0.01, req.dailyCostLimit()));
        }
        if (req.monthlyCostLimit() != null) {
            policy.setMonthlyCostLimit(Math.max(0.1, req.monthlyCostLimit()));
        }
        if (req.exceedAction() != null && !req.exceedAction().isBlank()) {
            String act = req.exceedAction().trim().toUpperCase(Locale.ROOT);
            if (!ALLOWED_ACTIONS.contains(act)) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "exceedAction 仅支持 WARN、FALLBACK 或 BLOCK");
            }
            policy.setExceedAction(act);
        }
        if (req.enabled() != null) {
            policy.setEnabled(req.enabled());
        }
        policy.setUpdatedByUserId(user.userId());
        policyRepository.save(policy);
        auditService.record(user.userId(), user.username(), "MODEL_BUDGET_UPDATE", "LOW",
                "daily=" + policy.getDailyTokenLimit() + ", action=" + policy.getExceedAction());
        return getBudgetStatus(user);
    }

    /**
     * Evaluate budget before invoking external models.
     * Returns true when FALLBACK to local/mock is requested, throws 429 when BLOCK is configured.
     */
    public boolean checkBeforeModelCall(UserPrincipal user) {
        BudgetStatusView st = getBudgetStatus(user);
        if (!st.enabled() || !st.exceeded()) {
            return false;
        }
        if ("BLOCK".equalsIgnoreCase(st.exceedAction())) {
            auditService.record(user.userId(), user.username(), "MODEL_BUDGET_BLOCKED", "SENSITIVE",
                    "dailyUsed=" + st.dailyTokensUsed() + ", limit=" + st.dailyTokenLimit());
            throw new ResponseStatusException(
                    HttpStatus.TOO_MANY_REQUESTS,
                    "已超出模型 Token 预算上限（今日已用 " + st.dailyTokensUsed() + " / " + st.dailyTokenLimit() + "），已触发熔断保护"
            );
        }
        if ("FALLBACK".equalsIgnoreCase(st.exceedAction())) {
            auditService.record(user.userId(), user.username(), "MODEL_BUDGET_FALLBACK", "LOW",
                    "超限自动降级至低成本/本地模型");
            return true;
        }
        auditService.record(user.userId(), user.username(), "MODEL_BUDGET_WARN", "LOW",
                "已达模型预算警告阈值");
        return false;
    }

    private static double round4(double v) {
        return Math.round(v * 10000.0) / 10000.0;
    }
}
