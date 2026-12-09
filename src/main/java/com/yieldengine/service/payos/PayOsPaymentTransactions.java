package com.yieldengine.service.payos;

import com.yieldengine.id.UuidV7;

import com.yieldengine.exception.ErrorCode;
import com.fasterxml.jackson.databind.JsonNode;
import com.yieldengine.config.PayOsProperties;
import com.yieldengine.entity.Payment;
import com.yieldengine.entity.Reservation;
import com.yieldengine.exception.BusinessConflictException;
import com.yieldengine.exception.ForbiddenAccessException;
import com.yieldengine.exception.ResourceNotFoundException;
import com.yieldengine.record.ops.CreateQrPaymentRequest;
import com.yieldengine.record.ops.PaymentWebhookRequest;
import com.yieldengine.repository.PayOsPaymentRepository;
import com.yieldengine.repository.PayOsPaymentRepository.Link;
import com.yieldengine.repository.PaymentRepository;
import com.yieldengine.repository.PartnerSettlementRepository;
import com.yieldengine.record.finance.JournalLeg;
import com.yieldengine.service.FinanceLedgerService;
import com.yieldengine.repository.ReservationRepository;
import com.yieldengine.repository.custom.DbClockRepositoryCustom;
import com.yieldengine.service.BookingOrchestratorService;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;

/** Short DB transactions only: no bank HTTP while holding a reservation lock. */
@Service
@RequiredArgsConstructor
public class PayOsPaymentTransactions {
    private final PayOsProperties properties;
    private final PayOsPaymentRepository links;
    private final PaymentRepository payments;
    private final ReservationRepository reservations;
    private final BookingOrchestratorService bookings;
    private final PayOsBalanceService balances;
    private final DbClockRepositoryCustom clock;
    private final PartnerSettlementRepository settlements;
    private final FinanceLedgerService ledger;
    private final com.yieldengine.service.saga.PaymentSagaSettings sagaSettings;
    private final com.yieldengine.repository.saga.PaymentSagaRepository sagas;

    @Transactional
    public Link prepare(CreateQrPaymentRequest request, UUID owner) {
        Reservation reservation = owned(request.reservationId(), owner);
        if(sagas.blocksNewAttempt(request.reservationId(),false)) throw conflict("The prior collection must be resolved before another attempt.");
        var pending = links.pending(request.reservationId(), false);
        if (pending.isPresent()) {
            Link link = pending.get();
            requireChannel(link);
            if (!Objects.equals(request.amount(), link.amount()) || !"HELD".equals(reservation.getStatus())
                    || !link.expiresAt().isAfter(clock.now())) throw conflict("The existing payOS attempt must be reconciled first.");
            bookings.validateTenantPaymentPolicy(reservation, PayOsCollectionService.PROVIDER, request.amount());
            bookings.updateBookingContactDetails(request.reservationId(), owner, request.customerName(), request.customerPhone(),
                    request.customerEmail(), request.needVatInvoice(), request.vatCompanyName(), request.vatTaxCode(), request.bookingNote());
            return link;
        }
        long order = links.nextOrderCode();
        String reference = "PY" + order;
        bookings.beginQrPayment(request, owner, PayOsCollectionService.PROVIDER, reference);
        Payment payment = payments.findByProviderAndProviderRef(PayOsCollectionService.PROVIDER, reference).orElseThrow();
        Instant expiry = minimum(reservation.getHoldExpiresAt(), reservation.getSlotStart(), clock.now().plusSeconds(600));
        return insert(order, reservation, payment, expiry);
    }

    @Transactional
    public Link prepareBalance(UUID reservationId, UUID owner) {
        Reservation reservation = owned(reservationId, owner);
        if(sagas.blocksNewAttempt(reservationId,true)) throw conflict("The prior collection must be resolved before another attempt.");
        // Local expiry cannot prove that an ambiguous remote link collected nothing.
        var prior = links.pending(reservationId, true);
        if (prior.isPresent() && !prior.get().expiresAt().isAfter(clock.now())) {
            throw conflict("The expired payOS balance must be reconciled before another link is created.");
        }
        long order = links.nextOrderCode();
        var attempt = balances.prepare(reservationId, owner, "PY" + order);
        Payment payment = payments.findByProviderAndProviderRef(PayOsCollectionService.PROVIDER, attempt.order()).orElseThrow();
        if (!attempt.created()) {
            Link link = links.pending(reservationId, true)
                    .filter(existing -> existing.paymentId().equals(payment.getId()))
                    .orElseThrow(() -> conflict("Another bank-transfer attempt is still pending."));
            requireChannel(link);
            return link;
        }
        return insert(order, reservation, payment, payment.getCheckoutQrExpiresAt());
    }

    @Transactional
    public void releaseExpired(long order, PayOsGatewayClient.GatewayLink remote) {
        Link link = links.find(order).orElseThrow();
        if (link.debtTenantId()!=null) settlements.lockTenant(link.debtTenantId());
        else reservations.lockByReservationId(link.reservationId()).orElseThrow();
        link = links.find(order).orElseThrow();
        requireChannel(link);
        if (link.expiresAt().isAfter(clock.now()) || (link.linkId() != null && !link.linkId().equals(remote.id()))) {
            throw conflict("The payment attempt has not expired or its identity changed.");
        }
        JsonNode data = remote.data();
        if (!("EXPIRED".equals(data.path("status").asText()) || "CANCELLED".equals(data.path("status").asText()))
                || PayOsSignature.integer(data, "amountPaid") != 0) throw PayOsGatewayClient.uncertain();
        if (sagas.owns(order)) {
            boolean received=Boolean.TRUE.equals(sagas.jdbc().queryForObject("""
                    SELECT EXISTS(SELECT 1 FROM payment_collection_receipts WHERE order_code=?)
                      OR EXISTS(SELECT 1 FROM payos_webhook_events WHERE order_code=? AND verified_payload IS NOT NULL AND outcome='RECEIVED')
                    """,Boolean.class,order,order));
            if (received) throw PayOsGatewayClient.uncertain();
            links.retireUnpaid(order);
            sagas.state(order,"EXPIRED_UNPAID",null);
        }
        if (link.debtTenantId()!=null) { links.retireUnpaid(order); return; }
        Payment payment = payments.findById(link.paymentId()).orElseThrow();
        if ("PENDING".equals(payment.getStatus())) {
            payment.setStatus("FAILED"); payment.setCheckoutQrPayload(null); payments.save(payment);
        }
    }

    private Link insert(long order, Reservation reservation, Payment payment, Instant expiry) {
        expiry = expiry.truncatedTo(ChronoUnit.SECONDS);
        if (!expiry.isAfter(clock.now())) throw conflict("The payment window has expired.");
        payment.setCheckoutQrExpiresAt(expiry);
        // Mark the authenticated collection transport explicitly.
        payment.setRawPayload(new LinkedHashMap<>(Map.of("gateway", "PAYOS", "mode", "PAYOS")));
        payments.flush();
        Link created=links.insert(order, payment.getId(), reservation.getReservationId(), properties.channelFingerprint(), payment.getAmount(),
                "AP" + String.format(java.util.Locale.ROOT, "%07d", order % 10_000_000),
                properties.getReturnUrl(), properties.getCancelUrl(), expiry);
        if(sagaSettings.enabled()) sagas.enroll(order);
        return created;
    }

    @Transactional
    public void attach(long order, PayOsGatewayClient.GatewayLink response) {
        Link link = links.find(order).orElseThrow();
        if (link.debtTenantId()!=null) settlements.lockTenant(link.debtTenantId());
        else reservations.lockByReservationId(link.reservationId()).orElseThrow();
        link = links.find(order).orElseThrow();
        requireChannel(link);
        if ((link.linkId() != null && !link.linkId().equals(response.id()))
                || (link.account() != null && response.account() != null && !link.account().equals(response.account()))) {
            throw conflict("payOS link identity changed; reconciliation is required.");
        }
        links.ready(order, response.id(), response.account(), response.checkoutUrl(), response.qrCode());
        if (link.debtTenantId()!=null) return;
        Payment payment = payments.findById(link.paymentId()).orElseThrow();
        if (!"PENDING".equals(payment.getStatus())) return;
        var metadata = new LinkedHashMap<String, Object>();
        if (payment.getRawPayload() != null) metadata.putAll(payment.getRawPayload());
        metadata.put("gateway", "PAYOS"); metadata.put("mode", "PAYOS");
        metadata.put("payosOrderCode", Long.toString(order)); metadata.put("payosPaymentLinkId", response.id());
        metadata.put("checkoutUrl", response.checkoutUrl()); metadata.put("transferMode", "PLATFORM_COLLECTION");
        put(metadata, "bankCode", response.bin()); put(metadata, "bankAccount", response.account());
        put(metadata, "accountName", response.accountName()); put(metadata, "content", response.description());
        payment.setRawPayload(metadata);
        payment.setCheckoutQrPayload(response.qrCode()); payment.setCheckoutQrSandbox(false);
        payments.save(payment);
    }

    @Transactional
    public void creationFailed(long order, boolean definitive) {
        Link link = links.find(order).orElseThrow();
        if (link.debtTenantId()!=null) settlements.lockTenant(link.debtTenantId());
        else reservations.lockByReservationId(link.reservationId()).orElseThrow();
        links.creationOutcome(order, definitive);
        if (definitive && link.paymentId()!=null) {
            Payment payment = payments.findById(link.paymentId()).orElseThrow();
            if ("PENDING".equals(payment.getStatus())) {
                payment.setStatus("FAILED"); payment.setCheckoutQrPayload(null); payments.save(payment);
            }
        }
    }

    @Transactional
    public String receive(JsonNode event, String digest, Instant bankTime) {
        return applyIncoming(event,digest,bankTime,null);
    }

    @Transactional
    public String applySagaEvent(JsonNode event,String digest,Instant bankTime,UUID inbox) {
        return applyIncoming(event,digest,bankTime,inbox);
    }

    private String applyIncoming(JsonNode event,String digest,Instant bankTime,UUID inbox) {
        long order = PayOsSignature.integer(event, "orderCode"), amount = PayOsSignature.integer(event, "amount");
        String reference = PayOsSignature.text(event, "reference"), channel = properties.channelFingerprint();
        Link link = links.find(order).orElse(null);
        Reservation reservation = null;
        if (link != null) {
            if (link.debtTenantId()!=null) settlements.lockTenant(link.debtTenantId());
            else reservation = reservations.lockByReservationId(link.reservationId()).orElseThrow();
            link = links.find(order).orElseThrow();
            requireChannel(link);
            if (link.linkId() == null || link.account() == null) throw PayOsGatewayClient.uncertain();
        }
        UUID eventId = inbox==null?UuidV7.next():inbox;
        if (inbox==null && !links.insertEvent(eventId, channel, reference, order, reservation == null ? null : reservation.getReservationId(), amount, digest)) {
            var prior = links.findEvent(channel, reference);
            if (!prior.digest().equals(digest)) throw conflict("A payOS reference was replayed with different data.");
            return prior.outcome();
        }
        if (link == null) return review(eventId, "UNMATCHED_ORDER");
        if (!link.linkId().equals(PayOsSignature.text(event, "paymentLinkId"))) return review(eventId, "LINK_MISMATCH");
        if (!link.account().equals(PayOsSignature.text(event, "accountNumber"))) return review(eventId, "ACCOUNT_MISMATCH");
        if (!"VND".equals(PayOsSignature.text(event, "currency"))) return review(eventId, "CURRENCY_MISMATCH");
        if (link.amount() != amount) return review(eventId, "AMOUNT_MISMATCH");
        if (link.debtTenantId()!=null) {
            if (link.appliedReference()!=null) return review(eventId,"ADDITIONAL_TRANSFER");
            Instant now=clock.now();
            if (bankTime.isAfter(now.plusSeconds(300)) || bankTime.isBefore(link.createdAt().minusSeconds(5))
                    || !bankTime.isBefore(link.expiresAt())) return review(eventId,"PAYMENT_EXPIRED");
            if (settlements.balance(link.debtTenantId()).debt()<amount) return review(eventId,"DEBT_AMOUNT_CHANGED");
            ledger.postBalancedJournal("COMMISSION_DEBT:"+link.reference(),link.debtTenantId(),null,null,"MANUAL_ADJUSTMENT",
                    "payOS confirmed commission repayment "+link.reference(),java.util.List.of(
                            new JournalLeg(inbox!=null?"CUSTOMER_UNALLOCATED_FUNDS":"GATEWAY_CLEARING","ADJUSTMENT","DEBIT",amount),
                            new JournalLeg("VENUE_PAYABLE","ADJUSTMENT","CREDIT",amount)));
            links.applied(order,reference); links.outcome(eventId,"APPLIED",null); return "APPLIED";
        }
        Payment payment = payments.findById(link.paymentId()).orElseThrow();
        if (!PayOsCollectionService.PROVIDER.equals(payment.getProvider()) || !Objects.equals(payment.getAmount(), amount)
                || !"VND".equals(payment.getCurrency()) || !payment.getBooking().getId().equals(reservation.getBookingId())) {
            return review(eventId, "PAYMENT_BINDING_MISMATCH");
        }
        if (!"PENDING".equals(payment.getStatus()) || link.appliedReference() != null) return review(eventId, "ADDITIONAL_TRANSFER");
        Instant now = clock.now();
        if (bankTime.isAfter(now.plusSeconds(300)) || bankTime.isBefore(link.createdAt().minusSeconds(5))) return review(eventId, "INVALID_BANK_TIME");
        if (!bankTime.isBefore(link.expiresAt())) {
            payment.setGatewayVerifiedAt(now); payment.setStatus("REVIEW_REQUIRED"); payment.setCheckoutQrPayload(null);
            payments.save(payment);
            return review(eventId, "PAYMENT_EXPIRED");
        }
        // Existing service preserves hold/inventory, contact proof, balance, ledger and ticket invariants.
        bookings.processPaymentWebhook(new PaymentWebhookRequest(PayOsCollectionService.PROVIDER,
                link.reference(), link.reservationId(), null, amount, "SUCCESS"));
        if ("SUCCESS".equals(payment.getStatus())) {
            links.applied(order, reference); links.outcome(eventId, "APPLIED", null); return "APPLIED";
        }
        return review(eventId, "BOOKING_NOT_AVAILABLE");
    }

    private String review(UUID id, String reason) {
        links.outcome(id, "REVIEW_REQUIRED", reason); return "REVIEW_REQUIRED";
    }

    private Reservation owned(UUID id, UUID owner) {
        Reservation reservation = reservations.lockByReservationId(id)
                .orElseThrow(() -> new ResourceNotFoundException("Booking not found."));
        if (!owner.equals(reservation.getUserId())) throw new ForbiddenAccessException("Only the booking owner can pay.");
        return reservation;
    }

    @Transactional
    public Link prepareDebt(UUID tenant) {
        settlements.requireVerifiedBankAndLock(tenant);
        long amount=settlements.balance(tenant).debt();
        if (amount<=0) throw conflict("No commission debt remains.");
        var pending=links.pendingDebt(tenant);
        if (pending.isPresent()) {
            Link link=pending.get(); requireChannel(link);
            if (link.amount()!=amount || !link.expiresAt().isAfter(clock.now())) throw conflict("Reconcile the existing commission payment first.");
            return link;
        }
        long order=links.nextOrderCode();
        Link created=links.insertDebt(order,tenant,properties.channelFingerprint(),amount,
                "AP"+String.format(java.util.Locale.ROOT,"%07d",order%10_000_000),properties.getReturnUrl(),properties.getCancelUrl(),
                clock.now().plusSeconds(600).truncatedTo(ChronoUnit.SECONDS));
        if(sagaSettings.enabled()) sagas.enroll(order);
        return created;
    }

    @Transactional(readOnly = true)
    public void requireOwner(UUID id, UUID owner) {
        Reservation reservation = reservations.findByReservationId(id)
                .orElseThrow(() -> new ResourceNotFoundException("Booking not found."));
        if (!owner.equals(reservation.getUserId())) throw new ForbiddenAccessException("Only the booking owner can pay.");
    }

    private void requireChannel(Link link) {
        if (!properties.channelFingerprint().equals(link.channel())) throw conflict("The existing payment belongs to another payOS channel.");
    }

    private static void put(Map<String, Object> data, String name, String value) {
        if (value != null) data.put(name, value);
    }

    private static Instant minimum(Instant first, Instant second, Instant third) {
        return first.isBefore(second) ? (first.isBefore(third) ? first : third) : (second.isBefore(third) ? second : third);
    }

    private static BusinessConflictException conflict(String message) {
        return new BusinessConflictException(ErrorCode.PAYOS_PAYMENT_CONFLICT, message);
    }
}
