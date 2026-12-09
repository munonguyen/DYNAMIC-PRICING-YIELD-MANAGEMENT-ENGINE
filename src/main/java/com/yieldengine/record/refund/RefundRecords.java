package com.yieldengine.record.refund;

import jakarta.validation.constraints.*;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

public final class RefundRecords {
    private RefundRecords() {}

    public record RecordBankRefund(
            @NotNull @DecimalMin("1") @Digits(integer = 15, fraction = 0) BigDecimal amount,
            @NotBlank @Pattern(regexp = "[A-Za-z0-9_-]{2,20}") String bankCode,
            @NotBlank @Pattern(regexp = "[A-Za-z0-9][A-Za-z0-9._:/-]{2,99}")
                    String transferReference,
            @NotBlank @Pattern(regexp = "[A-Za-z0-9-]{4,64}") String recipientAccount,
            @NotBlank @Size(max = 160) String recipientName,
            @NotBlank @Size(max = 240) String evidenceReference,
            @NotBlank @Pattern(regexp = "[a-fA-F0-9]{64}") String evidenceSha256,
            @NotNull @PastOrPresent Instant transferredAt,
            @NotBlank @Size(max = 500) String reconciliationNote) {
        public long amountVnd() {
            return amount.longValueExact();
        }
    }

    public record RefundObligation(
            UUID id,
            UUID reservationId,
            UUID tenantId,
            long amount,
            long recordedAmount,
            long remainingAmount,
            String status,
            Instant createdAt) {}

    public record BankRefundReceipt(
            UUID id,
            UUID obligationId,
            UUID paymentId,
            UUID reservationId,
            UUID tenantId,
            long amount,
            String bankCode,
            String transferReference,
            String recipientAccount,
            String recipientName,
            String evidenceReference,
            String evidenceSha256,
            Instant transferredAt,
            UUID reconciledBy,
            Instant reconciledAt,
            String reconciliationNote,
            String confirmationSource) {}
}
