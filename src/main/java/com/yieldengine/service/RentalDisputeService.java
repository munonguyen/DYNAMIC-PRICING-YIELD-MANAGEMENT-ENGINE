package com.yieldengine.service;

import com.yieldengine.exception.BusinessConflictException;
import com.yieldengine.exception.ResourceNotFoundException;
import com.yieldengine.repository.PartnerSettlementRepository;
import com.yieldengine.repository.ReservationRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class RentalDisputeService {
    private final ReservationRepository reservations;
    private final PartnerSettlementRepository settlements;

    @Transactional
    public void open(UUID id, UUID owner, String reason) {
        var booking = reservations.lockByReservationId(id)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy đơn."));
        BookingOrchestratorService.requireOwner(booking, owner);
        settlements.lockTenant(booking.getTenantId());
        if (!settlements.openSettlementDispute(id, owner, reason.trim())) {
            throw new BusinessConflictException("Đã có khiếu nại hoặc đơn đã hết thời hạn tiếp nhận.");
        }
    }

    public record Dispute(UUID reservationId, UUID tenantId, String reason, Instant openedAt) {}

    public List<Dispute> pending() {
        return settlements.findPendingDisputes().stream()
                .map(row -> new Dispute(row.reservationId(), row.tenantId(), row.reason(), row.openedAt()))
                .toList();
    }

    @Transactional
    public void release(UUID id, UUID accountant, String decision) {
        if (!settlements.resolveSettlementDispute(id, accountant, decision.trim())) {
            throw new BusinessConflictException("Không có khoản đang chờ xử lý.");
        }
    }
}
