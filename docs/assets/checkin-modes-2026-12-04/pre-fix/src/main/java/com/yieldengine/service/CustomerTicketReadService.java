package com.yieldengine.service;

import com.yieldengine.builder.TicketAndCheckInBuilder;
import com.yieldengine.record.ops.MyTicketResponse;
import com.yieldengine.repository.ReservationRepository;
import com.yieldengine.repository.custom.ReservationRepositoryCustom.CustomerTicketRow;
import com.yieldengine.utils.CommonTextAndPageUtils;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Duration;
import java.util.List;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class CustomerTicketReadService {

        private final ReservationRepository reservationRepository;
        private final TicketPassService ticketPassService;
        private final PriceLockTokenService priceLockTokenService;

        @Transactional(readOnly = true)
        public List<MyTicketResponse> listTickets(UUID userId, UUID reservationId, int page, int size) {
                if (reservationId != null) {
                        return reservationRepository.findCustomerTicketRows(userId, reservationId, false, 0, 1).stream()
                                        .map(this::toTicket)
                                        .toList();
                }
                var bounds = CommonTextAndPageUtils.boundedPageable(page, size, 100);
                return reservationRepository
                                .findCustomerTicketRows(userId, null, false, bounds.getOffset(), bounds.getPageSize())
                                .stream()
                                .map(this::toTicket)
                                .toList();
        }

        @Transactional(readOnly = true)
        public List<MyTicketResponse> listPaymentHistory(UUID userId, int page, int size) {
                var bounds = CommonTextAndPageUtils.boundedPageable(page, size, 100);
                return reservationRepository
                                .findCustomerTicketRows(userId, null, true, bounds.getOffset(), bounds.getPageSize())
                                .stream()
                                .map(this::toTicket)
                                .toList();
        }

        private MyTicketResponse toTicket(CustomerTicketRow row) {
                var start = row.slotStart();
                var end = row.storedSlotEnd() != null
                                ? row.storedSlotEnd()
                                : start.plus(Duration.ofMinutes((long) row.slotMinutes() * row.durationSlots()));
                var expires = end.plus(Duration.ofMinutes(row.noshowGraceMinutes()));
                boolean canIssuePass = row.qrJti() != null && "CONFIRMED".equals(row.status())
                                && (row.depositAmount() == 0 || row.escrowAmount() > 0);
                boolean pinOnly = "PIN_COUNTER".equalsIgnoreCase(row.checkinMode())
                                || "MANUAL".equalsIgnoreCase(row.checkinMode());
                String token = canIssuePass && !pinOnly
                                ? ticketPassService.signQrToken(row.qrJti(), row.tenantId(), row.id(), start, expires)
                                : null;
                String pin = canIssuePass && row.pinConsumedAt() == null
                                ? priceLockTokenService.deriveCheckInPin(row.id(), row.qrJti())
                                : null;

                return TicketAndCheckInBuilder.myTicket(row, start, end, expires, token, pin);
        }
}
