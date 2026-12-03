package com.yieldengine.entity;

import jakarta.persistence.*;
import com.yieldengine.record.marketplace.CourtAddOn;
import com.yieldengine.record.marketplace.CourtSpecsDto;
import com.yieldengine.record.marketplace.OperatingHoursWindow;
import com.yieldengine.enums.RentalMode;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import lombok.*;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

import java.time.Instant;

@Entity
@Table(name = "resource_groups", uniqueConstraints = {
        @UniqueConstraint(name = "uq_group_tenant_code", columnNames = {"tenant_id", "code"}),
        @UniqueConstraint(name = "uq_group_tenant_id", columnNames = {"tenant_id", "id"})
})
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class ResourceGroup extends BaseEntity {

    @ManyToOne(fetch = FetchType.EAGER, optional = false)
    @JoinColumn(name = "tenant_id", nullable = false)
    private Tenant tenant;

    @ManyToOne(fetch = FetchType.EAGER, optional = false)
    @JoinColumn(name = "sport_type_id", nullable = false)
    private SportType sportType;

    @Column(nullable = false, length = 50)
    private String code;

    @Column(nullable = false, length = 150)
    private String name;

    @Column(nullable = false, length = 64)
    @Builder.Default
    private String timezone = "Asia/Ho_Chi_Minh";

    @JdbcTypeCode(SqlTypes.CHAR)
    @Column(columnDefinition = "bpchar(3)", nullable = false, length = 3)
    @Builder.Default
    private String currency = "VND";

    @Column(name = "slot_minutes", nullable = false)
    @Builder.Default
    private Integer slotMinutes = 60;

    @Enumerated(EnumType.STRING)
    @Column(name = "rental_mode", nullable = false, length = 20)
    @Builder.Default
    private RentalMode rentalMode = RentalMode.FIXED_SLOT;

    @Column(name = "metered_hourly_rate_vnd")
    private Long meteredHourlyRateVnd;

    @Column(name = "metered_billing_increment_minutes")
    private Integer meteredBillingIncrementMinutes;

    @Column(name = "metered_minimum_billable_minutes")
    private Integer meteredMinimumBillableMinutes;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "operating_hours", nullable = false, columnDefinition = "jsonb")
    @Builder.Default
    private List<OperatingHoursWindow> operatingHours = OperatingHoursWindow.standardWeeklySchedule();

    @Column(name = "hold_ttl_seconds", nullable = false)
    @Builder.Default
    private Integer holdTtlSeconds = 600;

    @Column(name = "base_price", nullable = false)
    private Long basePrice;

    @Column(name = "min_price", nullable = false)
    private Long minPrice;

    @Column(name = "max_price", nullable = false)
    private Long maxPrice;

    @Column(name = "publish_status", nullable = false)
    @Builder.Default
    private String publishStatus = "DRAFT";

    @Column(name = "deposit_percent", nullable = false)
    @Builder.Default
    private Short depositPercent = 0;

    @ManyToOne(fetch = FetchType.EAGER)
    @JoinColumn(name = "cancellation_policy_id")
    private CancellationPolicy cancellationPolicy;

    @Column(name = "noshow_grace_minutes", nullable = false)
    @Builder.Default
    private Integer noshowGraceMinutes = 15;

    @Column(name = "balance_payment_mode", nullable = false)
    @Builder.Default
    private String balancePaymentMode = "AT_VENUE";

    @Column(name = "checkin_mode", nullable = false)
    @Builder.Default
    private String checkinMode = "QR_STAFF";

    @Column(nullable = false)
    @Builder.Default
    private String status = "ACTIVE";

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "add_on_services", nullable = false, columnDefinition = "jsonb")
    @Builder.Default
    private List<CourtAddOn> addOnServices = List.of();

    @Column(columnDefinition = "text")
    private String description;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "court_specs", nullable = false, columnDefinition = "jsonb")
    private CourtSpecsDto courtSpecs;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(nullable = false, columnDefinition = "jsonb")
    @Builder.Default
    private Map<String, Map<String, String>> translations = new HashMap<>();

    @Version
    @Column(nullable = false)
    @Builder.Default
    private Long version = 0L;

    @Column(name = "deleted_at")
    private Instant deletedAt;

    @Column(name = "max_advance_days", nullable = false)
    @Builder.Default
    private Integer maxAdvanceDays = 3;

    @Column(name = "allow_next_month_booking", nullable = false)
    @Builder.Default
    private Boolean allowNextMonthBooking = false;

    @Column(name = "max_duration_hours", nullable = false)
    @Builder.Default
    private Short maxDurationHours = 5;

    public int resolvedMaxAdvanceDays() {
        int base = maxAdvanceDays != null && maxAdvanceDays > 0 ? maxAdvanceDays : 3;
        return Boolean.TRUE.equals(allowNextMonthBooking) ? Math.min(62, Math.max(base, 30)) : Math.min(30, base);
    }

    public int resolvedMaxDurationHours() {
        return maxDurationHours != null && maxDurationHours >= 1 ? Math.min(8, maxDurationHours) : 5;
    }

    /**
     * Resolves the effective venue check-in mode for this court group, inheriting from tenant when unset.
     */
    public String resolveEffectiveCheckinMode() {
        if (checkinMode != null && !checkinMode.isBlank()) {
            return checkinMode;
        }
        return tenant != null && tenant.getCheckinMode() != null
                ? tenant.getCheckinMode()
                : "QR_STAFF";
    }
}
