package com.yieldengine.service;

import com.yieldengine.exception.AppException;
import com.yieldengine.config.VietQrProperties;
import com.yieldengine.exception.BusinessConflictException;
import com.yieldengine.exception.ResourceNotFoundException;
import com.yieldengine.record.ops.BookingPaymentStatus.BankTransfer;
import com.yieldengine.record.ops.CreateQrPaymentRequest;
import com.yieldengine.record.ops.PaymentWebhookRequest;
import com.yieldengine.record.ops.VietQrBankNotice;
import com.yieldengine.repository.PaymentRepository;
import com.yieldengine.repository.ReservationRepository;
import com.yieldengine.repository.TenantRepository;
import com.yieldengine.repository.VietQrBankTransferRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;

@Slf4j
@Service
@RequiredArgsConstructor
public class VietQrTransferService {
    public static final String PROVIDER = "VIETQR_NAPAS";

    private final VietQrProperties properties;
    private final VietQrGatewayClient gateway;
    private final BookingOrchestratorService bookings;
    private final VietQrBalanceService balances;
    private final ReservationRepository reservations;
    private final PaymentRepository payments;
    private final CommissionDebtService debtService;
    private final TenantRepository tenants;
    private final VietQrBankTransferRepository bankTransfers;

    public void create(CreateQrPaymentRequest request, UUID userId) {
        requireConfigured();
        String order = newOrderCode();
        bookings.beginQrPayment(request, userId, PROVIDER, order);
        issueQr(request.reservationId(), order, request.amount());
    }

    public void createBalance(UUID reservationId, UUID userId) {
        requireConfigured();
        var attempt = balances.prepare(reservationId, userId, newOrderCode());
        if (attempt.created()) {
            issueQr(reservationId, attempt.order(), attempt.amount());
        }
    }

    private void requireConfigured() {
        if (!properties.isConfigured()) {
            throw new AppException("VietQR chưa được cấu hình.", HttpStatus.SERVICE_UNAVAILABLE);
        }
    }

    static BankTransfer bankTransfer(Map<String, Object> data) {
        boolean verified = Boolean.TRUE.equals(data.get("lessorBankVerified"));
        return new BankTransfer(
                field(data, "bankCode"),
                field(data, "bankName"),
                field(data, "bankAccount"),
                field(data, "virtualAccount"),
                field(data, "accountName"),
                field(data, "content"),
                verified,
                "PLATFORM_ESCROW",
                field(data, "lessorBankCode"),
                field(data, "lessorBankName"),
                field(data, "lessorBankAccount"),
                field(data, "lessorBankHolder"));
    }

    static String field(Map<String, Object> data, String key) {
        return data.get(key) instanceof String value ? value : "";
    }

    private String newOrderCode() {
        return "AP" + UUID.randomUUID().toString().replace("-", "").substring(0, 11).toUpperCase(Locale.ROOT);
    }

    private void issueQr(UUID reservationId, String order, long amount) {
        var resOpt = reservations.findByReservationId(reservationId);
        var tenantOpt = resOpt.flatMap(r -> tenants.findById(r.getTenantId()));
        boolean lessorBankVerified = tenantOpt
                .map(t -> Boolean.TRUE.equals(t.getBankVerified())
                        && t.getBankCode() != null && !t.getBankCode().isBlank()
                        && t.getBankAccountNumber() != null && !t.getBankAccountNumber().isBlank())
                .orElse(false);

        try {
            // Shopee-style Escrow guarantee: user transfers ALWAYS route into Platform Escrow account.
            // Lessor's KYC-verified bank is strictly used by Accountant Payouts after check-in / settlement.
            var qr = gateway.createDynamicQr(order, amount);

            Map<String, Object> payloadMap = new LinkedHashMap<>();
            payloadMap.put("mode", properties.getMode().name());
            payloadMap.put("content", qr.content());
            payloadMap.put("bankCode", qr.bankCode());
            payloadMap.put("bankName", qr.bankName());
            payloadMap.put("bankAccount", qr.bankAccount());
            payloadMap.put("virtualAccount", qr.virtualAccount());
            payloadMap.put("accountName", qr.accountName());
            payloadMap.put("lessorBankVerified", lessorBankVerified);
            payloadMap.put("transferMode", "PLATFORM_ESCROW");
            if (lessorBankVerified && tenantOpt.isPresent()) {
                var t = tenantOpt.get();
                payloadMap.put("lessorBankCode", t.getBankCode());
                payloadMap.put("lessorBankName", t.getBankName() != null ? t.getBankName() : t.getBankCode());
            }

            bookings.savePaymentQr(reservationId, PROVIDER, order, qr.payload(), properties.isSandbox(), payloadMap);
        } catch (VietQrGatewayClient.RequestRejected ex) {
            bookings.markQrCreateRejected(reservationId, PROVIDER, order);
            throw ex;
        }
    }

    @Transactional
    public UUID receive(VietQrBankNotice notice) {
        String mode = properties.getMode().name();
        String account = notice.bankaccount();
        String direction = notice.transType();
        String content = notice.content().strip();
        String order = notice.orderId() == null ? "" : notice.orderId().strip();
        long amount = notice.amount().longValueExact();
        UUID eventId = UUID.randomUUID();
        Instant transactionTime = Instant.ofEpochMilli(notice.transactiontime());
        boolean inserted = bankTransfers.insertPendingIfAbsent(
                eventId, mode, notice.transactionid(), notice.referencenumber(),
                account, direction, amount, content, order, transactionTime);
        if (!inserted) {
            return findDuplicate(notice, mode, content, amount);
        }
        if ("D".equals(direction)) {
            updateOutcome(eventId, null, "IGNORED", "OUTGOING_TRANSFER");
            return eventId;
        }

        String debtResult = debtService.applyIfDebt(mode, order, account, content, amount, transactionTime);
        if (debtResult != null) {
            updateOutcome(eventId, null, debtResult, "APPLIED".equals(debtResult) ? null : "DEBT_TRANSFER_MISMATCH");
            return eventId;
        }

        var candidates = bankTransfers.findAttemptCandidates(mode, order, account, content);
        if (candidates.size() != 1) {
            String reason = candidates.isEmpty() ? "UNMATCHED_TRANSFER" : "AMBIGUOUS_TRANSFER";
            log.warn("VietQR transfer {} queued for review (mode={}, order={}, reason={})", eventId, mode, order, reason);
            updateOutcome(eventId, null, "REVIEW_REQUIRED", reason);
            return eventId;
        }
        var candidate = candidates.get(0);
        // All providers acquire the reservation lock before reading or changing a
        // payment attempt.
        var reservation = reservations.lockByReservationId(candidate.reservationId()).orElseThrow();
        var payment = payments.findByProviderAndProviderRef(PROVIDER, candidate.orderCode()).orElseThrow();
        var data = payment.getRawPayload();
        String mismatch = null;
        if (!account.equals(data.get("bankAccount")) && !account.equals(data.get("virtualAccount"))) {
            mismatch = "ACCOUNT_MISMATCH";
        } else if (!content.equals(data.get("content"))) {
            mismatch = "CONTENT_MISMATCH";
        } else if (amount != payment.getAmount()) {
            mismatch = "AMOUNT_MISMATCH";
        } else if (!"PENDING".equals(payment.getStatus())) {
            mismatch = "ADDITIONAL_TRANSFER";
        }
        if (mismatch != null) {
            log.warn("VietQR transfer {} failed reconciliation for reservation {} (order={}, reason={})",
                    eventId, candidate.reservationId(), candidate.orderCode(), mismatch);
            updateOutcome(eventId, candidate.reservationId(), "REVIEW_REQUIRED", mismatch);
            return eventId;
        }

        if (VietQrBalanceService.isBalanceAttempt(payment)) {
            String reason = balances.apply(reservation, payment, transactionTime);
            updateOutcome(eventId, candidate.reservationId(), reason == null ? "APPLIED" : "REVIEW_REQUIRED", reason);
            log.info("VietQR balance transfer {} processed for reservation {} (order={}, outcome={})",
                    eventId, candidate.reservationId(), candidate.orderCode(), reason == null ? "APPLIED" : reason);
            return eventId;
        }

        var result = bookings.processPaymentWebhook(new PaymentWebhookRequest(
                PROVIDER, candidate.orderCode(), candidate.reservationId(), null, amount, "SUCCESS"));
        boolean confirmed = "CONFIRMED".equals(result.getStatus()) && "SUCCESS".equals(payment.getStatus());
        updateOutcome(eventId, candidate.reservationId(), confirmed ? "APPLIED" : "REVIEW_REQUIRED",
                confirmed ? null : "BOOKING_NOT_AVAILABLE");
        log.info("VietQR deposit transfer {} reconciled for reservation {} (order={}, confirmed={})",
                eventId, candidate.reservationId(), candidate.orderCode(), confirmed);
        return eventId;
    }

    private UUID findDuplicate(VietQrBankNotice notice, String mode, String content, long amount) {
        var matches = bankTransfers.findDuplicateMatches(
                mode, notice.transactionid(), notice.bankaccount(), notice.transType(), notice.referencenumber());
        if (matches.size() == 1) {
            var match = matches.get(0);
            if (match.getReferenceNumber().equals(notice.referencenumber())
                    && match.getBankAccount().equals(notice.bankaccount())
                    && match.getDirection().equals(notice.transType())
                    && match.getAmount() == amount
                    && match.getContent().equals(content)) {
                return match.getId();
            }
        }
        throw new BusinessConflictException("Mã giao dịch VietQR trùng nhưng dữ liệu không khớp.");
    }

    private void updateOutcome(UUID id, UUID reservationId, String status, String reason) {
        bankTransfers.updateOutcome(id, reservationId, status, reason);
    }

    @Transactional(readOnly = true)
    public List<ReviewItem> reviewQueue() {
        return bankTransfers.findTop100ByModeAndStatusOrderByReceivedAtDescIdAsc(
                properties.getMode().name(), "REVIEW_REQUIRED")
                .stream()
                .map(t -> new ReviewItem(
                        t.getId(), t.getReservationId(), t.getReferenceNumber(),
                        t.getAmount(), t.getContent(), t.getReason(), t.getReceivedAt()))
                .toList();
    }

    public boolean hasPendingReview(UUID reservationId, String mode) {
        return bankTransfers.existsByReservationIdAndModeAndStatus(reservationId, mode, "REVIEW_REQUIRED");
    }

    @Transactional
    public void closeReview(UUID id, UUID userId, String note) {
        int changed = bankTransfers.closePendingReview(id, userId, note.strip(), properties.getMode().name());
        if (changed == 0) {
            throw new ResourceNotFoundException("Không tìm thấy giao dịch VietQR đang chờ đối soát.");
        }
    }

    public record ReviewItem(UUID id, UUID reservationId, String reference, long amount,
            String content, String reason, Instant receivedAt) {
    }
}
