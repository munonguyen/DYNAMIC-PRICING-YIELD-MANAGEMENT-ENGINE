package com.yieldengine.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import jakarta.persistence.UniqueConstraint;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "vietqr_bank_transfers", uniqueConstraints = {
        @UniqueConstraint(columnNames = {"mode", "transaction_id"}),
        @UniqueConstraint(columnNames = {"mode", "bank_account", "direction", "reference_number"})
})
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class VietQrBankTransfer {

    @Id
    private UUID id;

    @Column(nullable = false, length = 8)
    private String mode;

    @Column(name = "transaction_id", nullable = false, length = 128)
    private String transactionId;

    @Column(name = "reference_number", nullable = false, length = 128)
    private String referenceNumber;

    @Column(name = "bank_account", nullable = false, length = 40)
    private String bankAccount;

    @JdbcTypeCode(SqlTypes.CHAR)
    @Column(columnDefinition = "bpchar(1)", nullable = false, length = 1)
    private String direction;

    @Column(nullable = false)
    private Long amount;

    @Column(nullable = false, length = 255)
    private String content;

    @Column(name = "order_code", nullable = false, length = 13)
    private String orderCode;

    @Column(name = "transaction_time", nullable = false)
    private Instant transactionTime;

    @Column(name = "reservation_id")
    private UUID reservationId;

    @Column(nullable = false, length = 20)
    @Builder.Default
    private String status = "REVIEW_REQUIRED";

    @Column(length = 40)
    private String reason;

    @Column(name = "received_at", nullable = false)
    @Builder.Default
    private Instant receivedAt = Instant.now();

    @Column(name = "resolution_note", length = 500)
    private String resolutionNote;

    @Column(name = "resolved_by")
    private UUID resolvedBy;

    @Column(name = "resolved_at")
    private Instant resolvedAt;
}

