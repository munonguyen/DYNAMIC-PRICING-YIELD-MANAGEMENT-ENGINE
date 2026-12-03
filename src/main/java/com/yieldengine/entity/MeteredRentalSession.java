package com.yieldengine.entity;

import com.yieldengine.enums.MeteredRentalStatus;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import jakarta.persistence.Version;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.UpdateTimestamp;

import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "metered_rental_sessions")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class MeteredRentalSession {

    @Id
    private UUID id;

    @Column(name = "tenant_id", nullable = false)
    private UUID tenantId;

    @Column(name = "group_id", nullable = false)
    private UUID groupId;

    @Column(name = "reservation_id", nullable = false)
    private UUID reservationId;

    @Column(name = "reservation_slot_start", nullable = false)
    private Instant reservationSlotStart;

    @Column(name = "unit_id", nullable = false)
    private UUID unitId;

    @Column(name = "customer_id")
    private UUID customerId;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 24)
    @Builder.Default
    private MeteredRentalStatus status = MeteredRentalStatus.READY;

    @Column(name = "hourly_rate_vnd", nullable = false)
    private Long hourlyRateVnd;

    @Column(name = "billing_increment_minutes", nullable = false)
    private Integer billingIncrementMinutes;

    @Column(name = "minimum_billable_minutes", nullable = false)
    private Integer minimumBillableMinutes;

    @Column(name = "hard_end_at", nullable = false)
    private Instant hardEndAt;

    @Column(name = "started_at")
    private Instant startedAt;

    @Column(name = "stopped_at")
    private Instant stoppedAt;

    @Column(name = "started_by")
    private UUID startedBy;

    @Column(name = "stopped_by")
    private UUID stoppedBy;

    @Column(name = "billable_minutes")
    private Integer billableMinutes;

    @Column(name = "gross_rental_amount_vnd")
    private Long grossRentalAmountVnd;

    @Column(name = "paid_amount_at_stop_vnd")
    private Long paidAmountAtStopVnd;

    @Column(name = "amount_due_vnd")
    private Long amountDueVnd;

    @Column(name = "refund_due_vnd")
    private Long refundDueVnd;

    @Column(name = "settlement_status", nullable = false, length = 24)
    @Builder.Default
    private String settlementStatus = "PENDING";

    @Version
    @Column(nullable = false)
    @Builder.Default
    private Long version = 0L;

    @CreationTimestamp
    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @UpdateTimestamp
    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;
}
