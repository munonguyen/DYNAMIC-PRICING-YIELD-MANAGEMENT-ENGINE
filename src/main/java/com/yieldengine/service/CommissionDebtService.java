package com.yieldengine.service;

import com.yieldengine.config.VietQrProperties;
import com.yieldengine.exception.BusinessConflictException;
import com.yieldengine.record.finance.JournalLeg;
import com.yieldengine.repository.PartnerSettlementRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.List;
import java.util.Locale;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class CommissionDebtService {
    private final PartnerSettlementRepository settlements;
    private final FinanceLedgerService ledger;
    private final VietQrGatewayClient gateway;
    private final VietQrProperties config;

    public record DebtQr(String reference, String payload, long amount, Instant expiresAt, boolean sandbox) {}

    @Transactional
    public DebtQr issue(UUID tenant) {
        if (!config.isConfigured()) throw new BusinessConflictException("VietQR chưa sẵn sàng.");
        settlements.requireVerifiedBankAndLock(tenant);
        long amount = settlements.balance(tenant).debt();
        if (amount <= 0) throw new BusinessConflictException("Cơ sở đã hết nợ phí.");
        String mode = config.getMode().name();
        var existing = settlements.findActiveDebtQr(tenant, mode, amount);
        if (existing.isPresent()) {
            var row = existing.get();
            return new DebtQr(row.reference(), row.payload(), amount, row.expiresAt(), config.isSandbox());
        }
        String ref = "FEE" + UUID.randomUUID().toString().replace("-", "").substring(0, 10).toUpperCase(Locale.ROOT);
        var qr = gateway.createDynamicQr(ref, amount);
        Instant expiry = settlements.insertDebtQr(
                ref, tenant, mode, amount, qr.payload(), qr.bankAccount(), qr.virtualAccount(), qr.content());
        return new DebtQr(ref, qr.payload(), amount, expiry, config.isSandbox());
    }

    /** Returns null for booking transfers, otherwise the persisted callback outcome. */
    String applyIfDebt(String mode, String order, String account, String content, long amount, Instant bankTime) {
        var attempts = settlements.findMatchingDebtAttemptsForUpdate(mode, order, account, content, bankTime);
        if (attempts.isEmpty()) return null;
        var a = attempts.get(0);
        if (attempts.size() != 1 || !a.matches() || a.expectedAmount() != amount) return "REVIEW_REQUIRED";
        settlements.lockTenant(a.tenantId());
        if (settlements.balance(a.tenantId()).debt() < amount) return "REVIEW_REQUIRED";
        ledger.postBalancedJournal("COMMISSION_DEBT:" + a.reference(), a.tenantId(), null, null, "MANUAL_ADJUSTMENT",
                "Bank confirmed commission repayment " + a.reference(), List.of(
                        new JournalLeg("GATEWAY_CLEARING", "ADJUSTMENT", "DEBIT", amount),
                        new JournalLeg("VENUE_PAYABLE", "ADJUSTMENT", "CREDIT", amount)));
        settlements.markDebtTransferApplied(a.reference());
        return "APPLIED";
    }
}
