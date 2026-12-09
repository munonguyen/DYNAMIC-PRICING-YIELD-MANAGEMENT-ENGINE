package com.yieldengine.record.complaint;

import jakarta.validation.constraints.*;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

public final class ComplaintRecords {
    private ComplaintRecords() {}

    public record CreateComplaint(
            @NotNull UUID reservationId,
            @NotBlank
                    @Pattern(
                            regexp = "VENUE_UNAVAILABLE|SERVICE_QUALITY|PAYMENT|REFUND_DELAY|OTHER")
                    String category,
            @NotBlank @Size(max = 160) String subject,
            @NotBlank @Size(min = 10, max = 4000) String description,
            @NotNull @DecimalMin("0") @Digits(integer = 15, fraction = 0)
                    BigDecimal requestedAmount,
            @Size(max = 20) String bankCode,
            @Size(max = 64) String recipientAccount,
            @Size(max = 160) String recipientName) {
        public long amountVnd() {
            return requestedAmount.longValueExact();
        }
    }

    public record Message(@NotBlank @Size(max = 4000) String message) {}

    public record Decision(
            @NotBlank
                    @Pattern(
                            regexp =
                                    "START_REVIEW|REQUEST_INFORMATION|APPROVE_REFUND|REJECT|RESOLVE")
                    String action,
            @NotBlank @Size(min = 10, max = 4000) String note,
            @DecimalMin("0") @Digits(integer = 15, fraction = 0) BigDecimal approvedAmount,
            @Min(0) int version) {
        public long amountVnd() {
            return approvedAmount.longValueExact();
        }
    }

    public record ComplaintCase(
            UUID id,
            UUID reservationId,
            UUID tenantId,
            String venueName,
            String groupName,
            Instant slotStart,
            String status,
            String category,
            String subject,
            String description,
            long requestedAmount,
            long approvedAmount,
            long paidAmount,
            long refundedAmount,
            long minimumRefundAmount,
            UUID refundObligationId,
            String bankCode,
            String recipientAccount,
            String recipientName,
            Instant createdAt,
            Instant updatedAt,
            int version) {}

    public record ComplaintEvent(
            UUID id, String actorRole, String action, String message, Instant createdAt) {}

    public record Evidence(
            UUID id,
            String filename,
            String contentType,
            long size,
            String sha256,
            Instant createdAt) {}

    public record Detail(
            ComplaintCase complaint, List<ComplaintEvent> events, List<Evidence> evidence) {}

    public record EvidenceContent(String filename, String contentType, byte[] content) {}
}
