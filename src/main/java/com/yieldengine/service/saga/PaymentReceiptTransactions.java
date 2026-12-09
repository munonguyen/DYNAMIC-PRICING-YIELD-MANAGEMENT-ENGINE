package com.yieldengine.service.saga;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.yieldengine.config.PayOsProperties;
import com.yieldengine.entity.Payment;
import com.yieldengine.id.UuidV7;
import com.yieldengine.record.finance.JournalLeg;
import com.yieldengine.repository.*;
import com.yieldengine.repository.saga.PaymentSagaRepository;
import com.yieldengine.service.FinanceLedgerService;
import com.yieldengine.service.payos.PayOsPaymentTransactions;
import com.yieldengine.service.payos.PayOsSignature;
import jakarta.persistence.EntityManager;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.*;

/** Receipt, allocation and compensation each commit in separate, replayable local transactions. */
@Service
@RequiredArgsConstructor
public class PaymentReceiptTransactions {
    private final PaymentSagaRepository sagas;
    private final PayOsPaymentRepository links;
    private final PayOsProperties config;
    private final ReservationRepository reservations;
    private final PaymentRepository payments;
    private final PartnerSettlementRepository settlements;
    private final FinanceLedgerService ledger;
    private final PayOsPaymentTransactions paymentTransactions;
    private final ObjectMapper json;
    private final EntityManager entities;
    private final com.yieldengine.service.ContactVerificationService contacts;

    @Transactional
    public void verify(long order,UUID inbox) {
        var link=links.find(order).orElseThrow();
        if(link.debtTenantId()!=null) settlements.lockTenant(link.debtTenantId());
        else reservations.lockByReservationId(link.reservationId()).orElseThrow();
        var event=sagas.inbox(inbox);
        if(sagas.receipt(inbox).isPresent()) return;
        JsonNode payload=parse((String)event.get("payload_text"));
        String reason=null;
        if(!config.channelFingerprint().equals(link.channel())) reason="CHANNEL_MISMATCH";
        else if(!Objects.equals(link.linkId(),payload.path("paymentLinkId").asText())) reason="LINK_MISMATCH";
        else if(!Objects.equals(link.account(),payload.path("accountNumber").asText())) reason="ACCOUNT_MISMATCH";
        else if(!"VND".equals(payload.path("currency").asText())) reason="CURRENCY_MISMATCH";
        Instant bankTime=((Timestamp)event.get("bank_time")).toInstant();
        if(reason==null && (bankTime.isAfter(Instant.now().plusSeconds(300)) || bankTime.isBefore(link.createdAt().minusSeconds(5)))) reason="INVALID_BANK_TIME";
        if(reason!=null) { links.outcome(inbox,"REVIEW_REQUIRED",reason);sagas.state(order,"MANUAL_REVIEW",reason);return; }
        long amount=PayOsSignature.integer(payload,"amount");
        if(amount<=0) { links.outcome(inbox,"REVIEW_REQUIRED","INVALID_AMOUNT");sagas.state(order,"MANUAL_REVIEW","INVALID_AMOUNT");return; }
        Payment payment=link.paymentId()==null?null:payments.findById(link.paymentId()).orElseThrow();
        String review=amount!=link.amount()?"AMOUNT_MISMATCH":link.appliedReference()!=null?"ADDITIONAL_TRANSFER":
                !bankTime.isBefore(link.expiresAt())?"PAYMENT_EXPIRED":null;
        if(payment!=null && (!"PENDING".equals(payment.getStatus()) || hasReceipt(payment.getId()))) review="ADDITIONAL_TRANSFER";
        boolean eligible=review==null;
        if(payment!=null && (!eligible || hasReceipt(payment.getId()))) {
            payment=payments.saveAndFlush(Payment.builder().tenant(payment.getTenant()).booking(payment.getBooking())
                    .provider("PAYOS").providerRef("PY_RECEIPT_"+inbox).paymentType(payment.getPaymentType())
                    .amount(amount).currency("VND").status("REVIEW_REQUIRED").gatewayVerifiedAt(Instant.now()).build());
        }
        UUID receipt=UuidV7.next();
        UUID tenant=link.debtTenantId()!=null?link.debtTenantId():reservations.findByReservationId(link.reservationId()).orElseThrow().getTenantId();
        if(payment!=null) {
            payment.setGatewayVerifiedAt(Instant.now());
            var metadata=new LinkedHashMap<String,Object>();
            if(payment.getRawPayload()!=null) metadata.putAll(payment.getRawPayload());
            metadata.put("sagaReceiptId",receipt.toString());payment.setRawPayload(metadata);payments.saveAndFlush(payment);
        }
        sagas.jdbc().update("""
                INSERT INTO payment_collection_receipts(id,inbox_id,order_code,payment_id,tenant_id,reservation_id,amount,eligible,review_reason,bank_time)
                VALUES(?,?,?,?,?,?,?,?,?,?)
                """,receipt,inbox,order,payment==null?null:payment.getId(),tenant,link.reservationId(),amount,eligible,review,Timestamp.from(bankTime));
        ledger.postBalancedJournal("COLLECTION_RECEIPT:"+inbox,tenant,link.reservationId(),payment==null?null:payment.getId(),"MANUAL_ADJUSTMENT",
                "Verified payOS collection awaiting allocation",List.of(
                        new JournalLeg("GATEWAY_CLEARING","REVENUE","DEBIT",amount),
                        new JournalLeg("CUSTOMER_UNALLOCATED_FUNDS","ADJUSTMENT","CREDIT",amount)));
        sagas.paid(order,bankTime);sagas.state(order,"PAID_FINALIZING",review);
        sagas.enqueue(order,inbox,"FINALIZE","FINALIZE:"+inbox);
    }

    @Transactional
    public void finalizeReceipt(long order,UUID inbox) {
        var link=links.find(order).orElseThrow();
        if(link.debtTenantId()!=null) {finalizeDebt(link,inbox);return;}
        var reservation=reservations.lockByReservationId(link.reservationId()).orElseThrow();
        var row=sagas.receipt(inbox).orElseThrow();
        if(!"UNALLOCATED".equals(row.get("disposition"))) return;
        if(!Boolean.TRUE.equals(row.get("eligible"))) {compensate(row,(String)row.get("review_reason"));return;}
        var event=sagas.inbox(inbox);
        var expected=payments.findById(link.paymentId()).orElseThrow();
        var booking=expected.getBooking();
        contacts.requireVerifiedContact(reservation,reservation.getUserId(),booking.getContactName(),booking.getContactPhone(),booking.getContactEmail());
        paymentTransactions.applySagaEvent(parse((String)event.get("payload_text")),(String)event.get("payload_digest"),
                ((Timestamp)event.get("bank_time")).toInstant(),inbox);
        entities.flush();
        var payment=payments.findById((UUID)row.get("payment_id")).orElseThrow();
        if("SUCCESS".equals(payment.getStatus())) {
            sagas.jdbc().update("UPDATE payment_collection_receipts SET disposition='ALLOCATED' WHERE id=?",row.get("id"));
            sagas.confirmed(order);
        } else compensate(row,"BOOKING_NOT_AVAILABLE");
    }

    private void finalizeDebt(PayOsPaymentRepository.Link link,UUID inbox) {
        settlements.lockTenant(link.debtTenantId());
        var row=sagas.receipt(inbox).orElseThrow();
        if(!"UNALLOCATED".equals(row.get("disposition")))return;
        var event=sagas.inbox(inbox);
        if(Boolean.TRUE.equals(row.get("eligible"))) {
            String result=paymentTransactions.applySagaEvent(parse((String)event.get("payload_text")),(String)event.get("payload_digest"),
                    ((Timestamp)event.get("bank_time")).toInstant(),inbox);
            if("APPLIED".equals(result)) {
                sagas.jdbc().update("UPDATE payment_collection_receipts SET disposition='ALLOCATED' WHERE id=?",row.get("id"));
                sagas.confirmed(link.orderCode());return;
            }
        }
        links.outcome(inbox,"REVIEW_REQUIRED","DEBT_COLLECTION_REVIEW");
        sagas.state(link.orderCode(),"MANUAL_REVIEW","DEBT_COLLECTION_REVIEW");
    }

    @Transactional
    public void compensateAfterInvariantFailure(long order,UUID inbox) {
        var link=links.find(order).orElseThrow();
        reservations.lockByReservationId(link.reservationId()).orElseThrow();
        var row=sagas.receipt(inbox).orElseThrow();
        if("UNALLOCATED".equals(row.get("disposition"))) compensate(row,"INVENTORY_INVARIANT");
    }

    private void compensate(Map<String,Object> row,String reason) {
        var original=payments.findById((UUID)row.get("payment_id")).orElseThrow();
        original.setStatus("REVIEW_REQUIRED");original.setCheckoutQrPayload(null);payments.saveAndFlush(original);
        UUID receipt=(UUID)row.get("id"),reservation=(UUID)row.get("reservation_id"),tenant=(UUID)row.get("tenant_id");
        long amount=((Number)row.get("amount")).longValue();
        var obligation=payments.saveAndFlush(Payment.builder().booking(original.getBooking()).tenant(original.getTenant())
                .provider("PLATFORM_REFUND").providerRef("SAGA_REFUND_"+receipt).paymentType("REFUND")
                .relatedPaymentId(original.getId()).amount(amount).currency("VND").status("PENDING").build());
        ledger.postBalancedJournal("UNFULFILLED_COLLECTION:"+receipt,tenant,reservation,obligation.getId(),"MANUAL_ADJUSTMENT",
                "Verified collection cannot be allocated; evidenced refund required",List.of(
                        new JournalLeg("CUSTOMER_UNALLOCATED_FUNDS","ADJUSTMENT","DEBIT",amount),
                        new JournalLeg("CUSTOMER_REFUND_PAYABLE","REFUND","CREDIT",amount)));
        sagas.jdbc().update("UPDATE payment_collection_receipts SET disposition='REFUND_REQUIRED',refund_obligation_id=? WHERE id=?",obligation.getId(),receipt);
        links.outcome((UUID)row.get("inbox_id"),"REVIEW_REQUIRED",reason);
        sagas.state(((Number)row.get("order_code")).longValue(),"REFUND_PENDING",reason);
    }

    private boolean hasReceipt(UUID payment) {
        return Boolean.TRUE.equals(sagas.jdbc().queryForObject("SELECT EXISTS(SELECT 1 FROM payment_collection_receipts WHERE payment_id=?)",Boolean.class,payment));
    }

    private JsonNode parse(String text) {
        try{return json.readTree(text);}catch(java.io.IOException error){throw new IllegalStateException("Stored inbox cannot be decoded");}
    }
}
