package com.yieldengine.repository.custom;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.yieldengine.builder.FinanceAndRevenueBuilder;
import com.yieldengine.record.finance.PersonalIdentityKycDto;
import com.yieldengine.record.finance.TenantBankKycRequestDto;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import java.sql.Date;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
@RequiredArgsConstructor
public class BankAndIdentityKycRepositoryCustomImpl implements BankAndIdentityKycRepositoryCustom {

    private final JdbcTemplate jdbcTemplate;
    private final ObjectMapper objectMapper;

    @Override
    public long countPendingBankKycForTenant(UUID tenantId) {
        Long val = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM tenant_bank_kyc_requests WHERE tenant_id = ? AND status = 'PENDING_KYC_VERIFY'",
                Long.class, tenantId
        );
        return val != null ? val : 0L;
    }

    @Override
    public void insertBankKycRequest(
            UUID id,
            String requestCode,
            UUID tenantId,
            UUID submittedBy,
            String bankCode,
            String bankName,
            String bankAccountNumber,
            String bankAccountHolder,
            String branchName,
            String representativeCccd,
            String representativeName,
            String taxCode,
            String proofNote,
            int holderMatchScore,
            String autoCheckFlagsJson
    ) {
        jdbcTemplate.update("""
                INSERT INTO tenant_bank_kyc_requests (
                    id, request_code, tenant_id, submitted_by, bank_code, bank_name,
                    bank_account_number, bank_account_holder, branch_name,
                    representative_cccd, representative_name, tax_code, proof_note,
                    holder_match_score, auto_check_flags, status
                ) VALUES (
                    ?, ?, ?, ?, ?, ?,
                    ?, ?, ?,
                    ?, ?, ?, ?,
                    ?, CAST(? AS jsonb), 'PENDING_KYC_VERIFY'
                )
                """,
                id, requestCode, tenantId, submittedBy, bankCode, bankName,
                bankAccountNumber, bankAccountHolder, branchName,
                representativeCccd, representativeName, taxCode, proofNote,
                holderMatchScore, autoCheckFlagsJson
        );
    }

    @Override
    public List<TenantBankKycRequestDto> findBankKycRequestsByTenant(UUID tenantId, int limit) {
        return jdbcTemplate.query("""
                SELECT r.*, t.name AS tenant_name,
                       COALESCE(NULLIF(trim(concat_ws(' ', u.first_name, u.last_name)), ''), u.username::text) AS submitted_by_name
                FROM tenant_bank_kyc_requests r
                JOIN tenants t ON t.id = r.tenant_id
                JOIN users u ON u.id = r.submitted_by
                WHERE r.tenant_id = ?
                ORDER BY r.created_at DESC
                LIMIT ?
                """, this::mapBankRequestRow, tenantId, limit);
    }

    @Override
    public Optional<BankDecisionTarget> findBankKycDecisionTarget(UUID requestId) {
        return jdbcTemplate.query("""
                SELECT id, tenant_id, submitted_by, bank_code, bank_name, bank_account_number, bank_account_holder, status, request_code
                FROM tenant_bank_kyc_requests
                WHERE id = ?
                """, (rs, rowNum) -> new BankDecisionTarget(
                rs.getObject("id", UUID.class),
                rs.getObject("tenant_id", UUID.class),
                rs.getObject("submitted_by", UUID.class),
                rs.getString("bank_code"),
                rs.getString("bank_name"),
                rs.getString("bank_account_number"),
                rs.getString("bank_account_holder"),
                rs.getString("status"),
                rs.getString("request_code")
        ), requestId).stream().findFirst();
    }

    @Override
    public void updateBankKycDecision(UUID requestId, String status, UUID reviewedBy, String reviewNote) {
        jdbcTemplate.update("""
                UPDATE tenant_bank_kyc_requests
                SET status = ?, reviewed_by = ?, review_note = ?, reviewed_at = now()
                WHERE id = ?
                """, status, reviewedBy, reviewNote, requestId);
    }

    @Override
    public Optional<TenantBankKycRequestDto> findBankKycRequestById(UUID id) {
        return jdbcTemplate.query("""
                SELECT r.*, t.name AS tenant_name,
                       COALESCE(NULLIF(trim(concat_ws(' ', u.first_name, u.last_name)), ''), u.username::text) AS submitted_by_name
                FROM tenant_bank_kyc_requests r
                JOIN tenants t ON t.id = r.tenant_id
                JOIN users u ON u.id = r.submitted_by
                WHERE r.id = ?
                """, this::mapBankRequestRow, id).stream().findFirst();
    }

    @Override
    public long countPendingIdentityKycForUser(UUID userId) {
        Long val = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM user_identity_kyc_submissions WHERE user_id = ? AND status = 'PENDING_KYC_VERIFY'",
                Long.class, userId
        );
        return val != null ? val : 0L;
    }

    @Override
    public void insertPersonalIdentityKyc(
            UUID id,
            String submissionCode,
            UUID userId,
            String fullName,
            String cccdNumber,
            LocalDate dateOfBirth,
            String gender,
            String permanentAddress,
            String verificationNote,
            String riskFlagsJson
    ) {
        jdbcTemplate.update("""
                INSERT INTO user_identity_kyc_submissions (
                    id, submission_code, user_id, full_name, cccd_number, date_of_birth, gender,
                    permanent_address, verification_note, risk_flags, status
                ) VALUES (
                    ?, ?, ?, ?, ?, ?, ?,
                    ?, ?, CAST(? AS jsonb), 'PENDING_KYC_VERIFY'
                )
                """,
                id, submissionCode, userId, fullName, cccdNumber,
                dateOfBirth != null ? Date.valueOf(dateOfBirth) : null,
                gender, permanentAddress, verificationNote, riskFlagsJson
        );
    }

    @Override
    public List<PersonalIdentityKycDto> findPersonalIdentityKycByUser(UUID userId, int limit) {
        return jdbcTemplate.query("""
                SELECT s.*, u.username::text AS username
                FROM user_identity_kyc_submissions s
                JOIN users u ON u.id = s.user_id
                WHERE s.user_id = ?
                ORDER BY s.created_at DESC
                LIMIT ?
                """, this::mapIdentityRow, userId, limit);
    }

    @Override
    public Optional<IdentityDecisionTarget> findIdentityKycDecisionTarget(UUID submissionId) {
        return jdbcTemplate.query("""
                SELECT id, user_id, submission_code, status
                FROM user_identity_kyc_submissions
                WHERE id = ?
                """, (rs, rowNum) -> new IdentityDecisionTarget(
                rs.getObject("id", UUID.class),
                rs.getObject("user_id", UUID.class),
                rs.getString("submission_code"),
                rs.getString("status")
        ), submissionId).stream().findFirst();
    }

    @Override
    public void updateIdentityKycDecision(UUID submissionId, String status, UUID verifiedBy, String reviewNote) {
        jdbcTemplate.update("""
                UPDATE user_identity_kyc_submissions
                SET status = ?, verified_by = ?, review_note = ?, verified_at = now()
                WHERE id = ?
                """, status, verifiedBy, reviewNote, submissionId);
    }

    @Override
    public Optional<PersonalIdentityKycDto> findIdentityKycById(UUID id) {
        return jdbcTemplate.query("""
                SELECT s.*, u.username::text AS username
                FROM user_identity_kyc_submissions s
                JOIN users u ON u.id = s.user_id
                WHERE s.id = ?
                """, this::mapIdentityRow, id).stream().findFirst();
    }

    @Override
    public long countPendingBankKycAll() {
        return queryCount("SELECT COUNT(*) FROM tenant_bank_kyc_requests WHERE status = 'PENDING_KYC_VERIFY'");
    }

    @Override
    public long countPendingIdentityKycAll() {
        return queryCount("SELECT COUNT(*) FROM user_identity_kyc_submissions WHERE status = 'PENDING_KYC_VERIFY'");
    }

    @Override
    public long countPendingLessorApplications() {
        return queryCount("SELECT COUNT(*) FROM lessor_applications WHERE status = 'PENDING_REVIEW'");
    }

    @Override
    public List<TenantBankKycRequestDto> findAllBankKycRequests(int limit) {
        return jdbcTemplate.query("""
                SELECT r.*, t.name AS tenant_name,
                       COALESCE(NULLIF(trim(concat_ws(' ', u.first_name, u.last_name)), ''), u.username::text) AS submitted_by_name
                FROM tenant_bank_kyc_requests r
                JOIN tenants t ON t.id = r.tenant_id
                JOIN users u ON u.id = r.submitted_by
                ORDER BY (r.status = 'PENDING_KYC_VERIFY') DESC, r.created_at DESC
                LIMIT ?
                """, this::mapBankRequestRow, limit);
    }

    @Override
    public List<PersonalIdentityKycDto> findAllIdentityKycSubmissions(int limit) {
        return jdbcTemplate.query("""
                SELECT s.*, u.username::text AS username
                FROM user_identity_kyc_submissions s
                JOIN users u ON u.id = s.user_id
                ORDER BY (s.status = 'PENDING_KYC_VERIFY') DESC, s.created_at DESC
                LIMIT ?
                """, this::mapIdentityRow, limit);
    }

    private long queryCount(String sql) {
        Long val = jdbcTemplate.queryForObject(sql, Long.class);
        return val != null ? val : 0L;
    }

    private TenantBankKycRequestDto mapBankRequestRow(ResultSet rs, int rowNum) throws SQLException {
        return FinanceAndRevenueBuilder.bankKycRequestFromResultSet(rs, objectMapper);
    }

    private PersonalIdentityKycDto mapIdentityRow(ResultSet rs, int rowNum) throws SQLException {
        return FinanceAndRevenueBuilder.personalIdentityKycFromResultSet(rs, objectMapper);
    }
}

