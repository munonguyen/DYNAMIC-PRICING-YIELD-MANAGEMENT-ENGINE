package com.yieldengine.validate;

import com.yieldengine.record.finance.SubmitPersonalIdentityKycRequest;
import com.yieldengine.record.finance.SubmitTenantBankKycRequest;
import org.springframework.stereotype.Component;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Pattern;

/**
 * Dedicated KYC validator for Lessor Bank Account verification & Personal CCCD verification.
 */
@Component
public class BankKycValidator {

    private static final Pattern BANK_CODE_PATTERN = Pattern.compile("^[A-Z0-9]{2,20}$");
    private static final Pattern BANK_ACC_PATTERN = Pattern.compile("^[0-9]{6,22}$");
    private static final Pattern CCCD_PATTERN = Pattern.compile("^\\d{12}$");

    public static final Map<String, String> SUPPORTED_BANK_NAMES = Map.ofEntries(
            Map.entry("VCB", "Vietcombank"),
            Map.entry("TCB", "Techcombank"),
            Map.entry("MB", "MB Bank"),
            Map.entry("BIDV", "BIDV"),
            Map.entry("CTG", "VietinBank"),
            Map.entry("ACB", "ACB"),
            Map.entry("VPB", "VPBank"),
            Map.entry("TPB", "TPBank"),
            Map.entry("VIB", "VIB"),
            Map.entry("STB", "Sacombank"),
            Map.entry("HDB", "HDBank"),
            Map.entry("SHB", "SHB"),
            Map.entry("OCB", "OCB")
    );

    public record BankCheckAssessment(int holderMatchScore, List<String> flags, String normalizedBankCode, String resolvedBankName, String normalizedHolder) {}

    public BankCheckAssessment validateAndAssessBankRequest(
            SubmitTenantBankKycRequest req,
            String tenantLegalEntityName,
            String tenantTaxCode
    ) {
        String bankCode = req.bankCode() != null ? req.bankCode().trim().toUpperCase(Locale.ROOT) : "";
        if (!BANK_CODE_PATTERN.matcher(bankCode).matches()) {
            throw new IllegalArgumentException("Mã ngân hàng không hợp lệ (chỉ gồm chữ in hoa và số 2-20 ký tự, VD: VCB, TCB, MB).");
        }

        String acc = req.bankAccountNumber() != null ? req.bankAccountNumber().replaceAll("\\s+", "") : "";
        if (!BANK_ACC_PATTERN.matcher(acc).matches()) {
            throw new IllegalArgumentException("Số tài khoản ngân hàng phải gồm 6 đến 22 chữ số.");
        }

        String holder = LessorComplianceValidator.normalizeVietnameseName(req.bankAccountHolder());
        if (holder.split(" ").length < 2 || holder.length() < 4) {
            throw new IllegalArgumentException("Tên chủ tài khoản ngân hàng phải đầy đủ và tối thiểu 4 ký tự.");
        }

        String cccd = req.representativeCccd() != null ? req.representativeCccd().trim() : "";
        if (!CCCD_PATTERN.matcher(cccd).matches()) {
            throw new IllegalArgumentException("Số CCCD người đại diện / chủ tài khoản phải gồm đúng 12 chữ số.");
        }

        String repName = LessorComplianceValidator.normalizeVietnameseName(req.representativeName());
        if (repName.split(" ").length < 2) {
            throw new IllegalArgumentException("Họ tên người đại diện trên CCCD không hợp lệ.");
        }

        String tax = req.taxCode() != null ? req.taxCode().trim() : "";
        List<String> flags = new ArrayList<>();
        flags.add("CCCD_12_DIGITS_OK");
        int score = 45;

        if (!tax.isBlank()) {
            if (LessorComplianceValidator.isValidVietnamTaxCode(tax)) {
                flags.add("TAX_CODE_MOD11_OK");
                score += 20;
                if (tenantTaxCode != null && !tenantTaxCode.isBlank() && tax.equals(tenantTaxCode.trim())) {
                    flags.add("TAX_CODE_MATCH_TENANT");
                    score += 10;
                }
            } else {
                flags.add("TAX_CODE_MOD11_MISMATCH");
            }
        }

        String entityNorm = LessorComplianceValidator.normalizeVietnameseName(tenantLegalEntityName);
        boolean matchesRep = holder.equals(repName) || (repName.length() >= 4 && holder.contains(repName));
        boolean matchesEntity = !entityNorm.isBlank() && (holder.equals(entityNorm) || holder.contains(entityNorm) || entityNorm.contains(holder));

        if (matchesEntity) {
            flags.add("HOLDER_MATCH_LEGAL_ENTITY");
            score += 25;
        } else if (matchesRep) {
            flags.add("HOLDER_MATCH_REPRESENTATIVE_CCCD");
            score += 22;
        } else {
            flags.add("HOLDER_NAME_MISMATCH_RISK");
        }

        String resolvedName = req.bankName() != null && !req.bankName().trim().isEmpty()
                ? req.bankName().trim()
                : SUPPORTED_BANK_NAMES.getOrDefault(bankCode, bankCode);

        return new BankCheckAssessment(Math.min(100, score), flags, bankCode, resolvedName, holder);
    }

    public List<String> validateAndAssessPersonalIdentity(SubmitPersonalIdentityKycRequest req) {
        String fullName = req.fullName() != null ? req.fullName().trim() : "";
        if (fullName.split("\\s+").length < 2 || fullName.length() < 4 || fullName.length() > 160) {
            throw new IllegalArgumentException("Họ tên trên CCCD phải đầy đủ họ và tên.");
        }
        String cccd = req.cccdNumber() != null ? req.cccdNumber().trim() : "";
        if (!CCCD_PATTERN.matcher(cccd).matches()) {
            throw new IllegalArgumentException("Số CCCD cá nhân phải gồm đúng 12 chữ số.");
        }

        List<String> flags = new ArrayList<>();
        flags.add("CCCD_12_DIGITS_OK");

        if (req.dateOfBirth() != null) {
            LocalDate minAgeDate = LocalDate.now().minusYears(14);
            if (req.dateOfBirth().isAfter(minAgeDate)) {
                throw new IllegalArgumentException("Người xác thực cá nhân phải từ 14 tuổi trở lên.");
            }
            String gender = req.gender() != null ? req.gender().trim().toUpperCase(Locale.ROOT) : "MALE";
            boolean consistent = LessorComplianceValidator.verifyCccdConsistency(cccd, req.dateOfBirth(), gender, "VN");
            flags.add(consistent ? "CCCD_DOB_GENDER_CONSISTENT" : "CCCD_DOB_GENDER_MISMATCH_RISK");
        }
        return flags;
    }
}
