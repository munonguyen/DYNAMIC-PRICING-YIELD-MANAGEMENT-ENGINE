package com.yieldengine.service;

import com.yieldengine.i18n.Messages;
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
            notifications.recordNotification(
                    rental.userId(),
                    "PAYMENT",
                    Messages.vi("notif.direct_followup.customer.title"),
                    Messages.en("notif.direct_followup.customer.title"),
                    Messages.vi("notif.direct_followup.customer.body"),
                    Messages.en("notif.direct_followup.customer.body"),
                    rental.reservationId(),
                    "BOOKINGS",
                    true);
            for (UUID manager : settlements.findActiveManagerIds(rental.tenantId())) {
                notifications.recordNotification(
                        manager,
                        "PAYMENT",
                        Messages.vi("notif.direct_followup.manager.title"),
                        Messages.en("notif.direct_followup.manager.title"),
                        Messages.vi("notif.direct_followup.manager.body"),
                        Messages.en("notif.direct_followup.manager.body"),
                        rental.reservationId(),
                        "BOOKINGS",
                        true);
            }
        }
    }
}
