package com.yieldengine.entity;

import jakarta.persistence.*;
import lombok.*;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.annotations.UpdateTimestamp;
import org.hibernate.type.SqlTypes;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@Entity
@Table(name = "tenants")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class Tenant {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Column(nullable = false, unique = true, length = 50)
    private String code;

    @Column(nullable = false, length = 150)
    private String name;

    @Column(length = 255)
    private String address;

    @Column(length = 25)
    private String phone;

    @Column(precision = 9, scale = 6)
    private BigDecimal latitude;

    @Column(precision = 9, scale = 6)
    private BigDecimal longitude;

    @Column(name = "checkin_mode", nullable = false)
    @Builder.Default
    private String checkinMode = "MANUAL";

    @Column(name = "is_staff_chat_enabled", nullable = false)
    @Builder.Default
    private Boolean isStaffChatEnabled = false;

    @Column(nullable = false)
    @Builder.Default
    private String status = "ACTIVE";

    @Column(name = "legal_entity_name", length = 200)
    private String legalEntityName;

    @Column(name = "tax_code", length = 20)
    private String taxCode;

    @Column(name = "bank_code", length = 40)
    private String bankCode;

    @Column(name = "bank_name", length = 120)
    private String bankName;

    @Column(name = "bank_account_number", length = 40)
    private String bankAccountNumber;

    @Column(name = "bank_account_holder", length = 160)
    private String bankAccountHolder;

    @Column(name = "bank_verified", nullable = false)
    @Builder.Default
    private Boolean bankVerified = false;

    @Column(name = "bank_verified_by")
    private UUID bankVerifiedBy;

    @Column(name = "bank_verified_at")
    private Instant bankVerifiedAt;

    @Column(name = "direct_transfer_enabled", nullable = false)
    @Builder.Default
    private Boolean directTransferEnabled = false;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "accepted_payment_providers", nullable = false, columnDefinition = "jsonb")
    @Builder.Default
    private List<String> acceptedPaymentProviders = new ArrayList<>(List.of("VIETQR_NAPAS", "MOMO_WALLET", "VNPAY_ESCROW"));

    public List<String> resolveAcceptedPaymentProviders() {
        if (acceptedPaymentProviders == null || acceptedPaymentProviders.isEmpty()) {
            return List.of("VIETQR_NAPAS", "MOMO_WALLET", "VNPAY_ESCROW");
        }
        return List.copyOf(acceptedPaymentProviders);
    }

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(nullable = false, columnDefinition = "jsonb")
    @Builder.Default
    private Map<String, Map<String, String>> translations = new HashMap<>();

    @CreationTimestamp
    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @UpdateTimestamp
    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;
}
