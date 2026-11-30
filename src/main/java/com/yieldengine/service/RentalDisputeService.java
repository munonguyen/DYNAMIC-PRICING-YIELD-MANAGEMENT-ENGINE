package com.yieldengine.service;

import com.yieldengine.exception.BusinessConflictException;
import com.yieldengine.repository.ReservationRepository;
import com.yieldengine.exception.ResourceNotFoundException;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.util.UUID;
import java.util.List;
import java.time.Instant;

@Service
@RequiredArgsConstructor
public class RentalDisputeService {
    private final ReservationRepository reservations;
    private final JdbcTemplate jdbc;

    @Transactional
    public void open(UUID id, UUID owner, String reason) {
        var booking = reservations.lockByReservationId(id).orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy đơn."));
        BookingOrchestratorService.requireOwner(booking, owner);
        jdbc.queryForObject("SELECT id FROM tenants WHERE id=? FOR UPDATE", UUID.class, booking.getTenantId());
        int rows = jdbc.update("""
            INSERT INTO rental_settlement_disputes(reservation_id,tenant_id,opened_by,reason)
            SELECT id,tenant_id,user_id,? FROM reservations WHERE id=? AND user_id=?
              AND policy_snapshot->>'rentalCommissionPct' IS NOT NULL AND (
              (status IN ('COMPLETED','NO_SHOW','CANCELLED')
              AND COALESCE(no_show_marked_at,cancelled_at,GREATEST(checked_in_at,slot_end),slot_start)+INTERVAL '24 hours' > clock_timestamp())
              OR (status='CONFIRMED' AND EXISTS (SELECT 1 FROM direct_booking_followups f WHERE f.reservation_id=reservations.id)))
            ON CONFLICT DO NOTHING
            """, reason.trim(), id, owner);
        if (rows == 0) throw new BusinessConflictException("Đã có khiếu nại hoặc đơn đã hết thời hạn tiếp nhận.");
    }

    public record Dispute(UUID reservationId, UUID tenantId, String reason, Instant openedAt) {}

    public List<Dispute> pending() {
        return jdbc.query("""
                SELECT reservation_id,tenant_id,reason,opened_at FROM rental_settlement_disputes
                WHERE resolved_at IS NULL ORDER BY opened_at LIMIT 100
                """, (r,i) -> new Dispute(r.getObject(1,UUID.class),r.getObject(2,UUID.class),r.getString(3),r.getTimestamp(4).toInstant()));
    }

    @Transactional
    public void release(UUID id, UUID accountant, String decision) {
        int rows = jdbc.update("""
            UPDATE rental_settlement_disputes SET resolved_at=now(),resolved_by=?,resolution=?
            WHERE reservation_id=? AND resolved_at IS NULL
            """, accountant, decision.trim(), id);
        if (rows != 1) throw new BusinessConflictException("Không có khoản đang chờ xử lý.");
    }
}
