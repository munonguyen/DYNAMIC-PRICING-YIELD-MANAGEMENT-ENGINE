package com.yieldengine.service;

import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.UUID;

@Service
@RequiredArgsConstructor
public class DirectBookingFollowups {
    private final JdbcTemplate jdbc;
    private final UserNotificationService notifications;

    private record MissingReceipt(UUID id, UUID customer, UUID tenant) {}

    @Scheduled(fixedDelayString = "PT5M")
    @Transactional
    public void requestAttendanceEvidence() {
        var late = jdbc.query("""
                SELECT r.id,r.user_id,r.tenant_id FROM reservations r
                JOIN resource_groups g ON g.id=r.group_id
                WHERE r.status='CONFIRMED' AND r.policy_snapshot->>'payAtVenue'='true'
                  AND r.slot_end + make_interval(mins => COALESCE(g.noshow_grace_minutes,15)) < now()
                  AND NOT EXISTS (SELECT 1 FROM direct_booking_followups f WHERE f.reservation_id=r.id)
                ORDER BY r.slot_end,r.id LIMIT 100 FOR UPDATE OF r SKIP LOCKED
                """, (row, i) -> new MissingReceipt(row.getObject(1, UUID.class),
                row.getObject(2, UUID.class), row.getObject(3, UUID.class)));
        for (var rental : late) {
            jdbc.update("INSERT INTO direct_booking_followups(reservation_id) VALUES (?)", rental.id());
            notifications.recordNotification(rental.customer(), "PAYMENT", "Ca thuê chưa có biên nhận",
                    "Nếu bạn đã chơi hoặc đã trả tiền, hãy phản hồi tại mục Khiếu nại quyết toán trong tài khoản.",
                    rental.id(), "BOOKINGS", true);
            var managers = jdbc.queryForList("""
                    SELECT DISTINCT ur.user_id FROM user_roles ur JOIN roles r ON r.id=ur.role_id
                    WHERE ur.tenant_id=? AND r.code='MANAGER' AND ur.revoked_at IS NULL
                    """, UUID.class, rental.tenant());
            for (var manager : managers) {
                notifications.recordNotification(manager, "PAYMENT", "Đơn trả tại sân chưa chốt ca",
                        "Hãy kiểm tra việc nhận sân và số tiền thực thu với khách.", rental.id(), "BOOKINGS", true);
            }
        }
    }
}
