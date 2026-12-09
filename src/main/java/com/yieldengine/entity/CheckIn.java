package com.yieldengine.entity;

import com.yieldengine.id.UuidV7Generated;

import jakarta.persistence.*;
import lombok.*;
import org.hibernate.annotations.CreationTimestamp;

import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "check_ins")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class CheckIn {

    @Id
    @UuidV7Generated
    private UUID id;

    @Column(name = "tenant_id", nullable = false)
    private UUID tenantId;

    @Column(name = "reservation_id", nullable = false, unique = true)
    private UUID reservationId;

    @Column(name = "slot_start", nullable = false)
    private Instant slotStart;

    @Column(name = "qr_jti", unique = true)
    private UUID qrJti;

    @Column(name = "scanned_by", nullable = false)
    private UUID scannedBy;

    @Column(nullable = false)
    private String method;

    @CreationTimestamp
    @Column(name = "scanned_at", nullable = false, updatable = false)
    private Instant scannedAt;
}

