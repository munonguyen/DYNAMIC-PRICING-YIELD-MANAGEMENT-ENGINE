package com.yieldengine.service;

import com.yieldengine.config.VietQrProperties;
import com.yieldengine.exception.BusinessConflictException;
import com.yieldengine.record.finance.JournalLeg;
import com.yieldengine.repository.PartnerSettlementRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.time.Instant;
import java.sql.Timestamp;
import java.util.List;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class CommissionDebtService {
    private final JdbcTemplate jdbc;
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
        var existing = jdbc.query("""
                SELECT reference,payload,expires_at FROM commission_debt_transfers WHERE tenant_id=? AND mode=?
                AND amount=? AND applied_at IS NULL AND expires_at>now() ORDER BY expires_at DESC LIMIT 1
                """, (r,i) -> new DebtQr(r.getString(1), r.getString(2), amount, r.getTimestamp(3).toInstant(),config.isSandbox()),tenant,mode,amount);
        if (!existing.isEmpty()) return existing.get(0);
        String ref = "FEE" + UUID.randomUUID().toString().replace("-","").substring(0,10).toUpperCase(java.util.Locale.ROOT);
        var qr = gateway.createDynamicQr(ref,amount);
        Instant expiry = jdbc.queryForObject("""
                INSERT INTO commission_debt_transfers(reference,tenant_id,mode,amount,payload,bank_account,virtual_account,content,expires_at)
                VALUES (?,?,?,?,?,?,?,?,clock_timestamp()+interval '10 minutes') RETURNING expires_at
                """,Timestamp.class,ref,tenant,mode,amount,qr.payload(),qr.bankAccount(),qr.virtualAccount(),qr.content()).toInstant();
        return new DebtQr(ref,qr.payload(),amount,expiry,config.isSandbox());
    }

    /** Returns null for booking transfers, otherwise the persisted callback outcome. */
    String applyIfDebt(String mode,String order,String account,String content,long amount,Instant bankTime) {
        record Attempt(String ref,UUID tenant,long expected,boolean matches) {}
        var attempts = jdbc.query("""
                SELECT reference,tenant_id,amount,(applied_at IS NULL AND ? BETWEEN date_trunc('second',created_at) AND expires_at AND content=?
                      AND (bank_account=? OR virtual_account=?) AND (?='' OR reference=?)) AS matches
                FROM commission_debt_transfers WHERE mode=? AND (reference=? OR content=?) FOR UPDATE
                """, (r,i)->new Attempt(r.getString(1),r.getObject(2,UUID.class),r.getLong(3),r.getBoolean(4)),
                Timestamp.from(bankTime),content,account,account,order,order,mode,order,content);
        if (attempts.isEmpty()) return null;
        var a = attempts.get(0);
        if (attempts.size()!=1 || !a.matches() || a.expected()!=amount) return "REVIEW_REQUIRED";
        jdbc.queryForObject("SELECT id FROM tenants WHERE id=? FOR UPDATE",UUID.class,a.tenant());
        if (settlements.balance(a.tenant()).debt()<amount) return "REVIEW_REQUIRED";
        ledger.postBalancedJournal("COMMISSION_DEBT:"+a.ref(),a.tenant(),null,null,"MANUAL_ADJUSTMENT",
                "Bank confirmed commission repayment "+a.ref(), List.of(
                        new JournalLeg("GATEWAY_CLEARING","ADJUSTMENT","DEBIT",amount),
                        new JournalLeg("VENUE_PAYABLE","ADJUSTMENT","CREDIT",amount)));
        jdbc.update("UPDATE commission_debt_transfers SET applied_at=now() WHERE reference=?",a.ref());
        return "APPLIED";
    }
}
