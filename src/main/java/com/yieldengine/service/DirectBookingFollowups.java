package com.yieldengine.service;

import com.yieldengine.repository.PartnerSettlementRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.UUID;

@Service
@RequiredArgsConstructor
public class DirectBookingFollowups {
    private final PartnerSettlementRepository settlements;
    private final UserNotificationService notifications;

    @Scheduled(fixedDelayString = "PT5M")
    @Transactional
    public void requestAttendanceEvidence() {
        for (var rental : settlements.claimUnclosedDirectBookings()) {
            notifications.recordNotification(rental.userId(), "PAYMENT", "Ca thuê chưa có biên nhận",
                    "Nếu bạn đã chơi hoặc đã trả tiền, hãy phản hồi tại mục Khiếu nại quyết toán trong tài khoản.",
                    rental.reservationId(), "BOOKINGS", true);
            for (UUID manager : settlements.findActiveManagerIds(rental.tenantId())) {
                notifications.recordNotification(manager, "PAYMENT", "Đơn trả tại sân chưa chốt ca",
                        "Hãy kiểm tra việc nhận sân và số tiền thực thu với khách.", rental.reservationId(), "BOOKINGS", true);
            }
        }
    }
}
