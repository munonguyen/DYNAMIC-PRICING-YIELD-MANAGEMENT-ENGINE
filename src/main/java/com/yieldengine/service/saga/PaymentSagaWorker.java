package com.yieldengine.service.saga;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.yieldengine.config.PayOsProperties;
import com.yieldengine.repository.PayOsPaymentRepository;
import com.yieldengine.repository.saga.PaymentSagaRepository;
import com.yieldengine.repository.saga.PaymentSagaRepository.Command;
import com.yieldengine.service.payos.*;
import lombok.extern.slf4j.Slf4j;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

import java.sql.Timestamp;
import java.time.*;
import java.time.format.DateTimeFormatter;
import java.time.format.ResolverStyle;
import java.util.UUID;

/** Database commands survive restarts; all bank I/O happens between short local transactions. */
@Slf4j
@Component
public class PaymentSagaWorker {
    private final PaymentSagaRepository sagas;
    private final PayOsPaymentRepository links;
    private final PayOsPaymentTransactions payments;
    private final PayOsGatewayClient gateway;
    private final PaymentReceiptTransactions receipts;
    private final PaymentInboxService inbox;
    private final PayOsSignature signature;
    private final ObjectMapper json;
    private final PayOsProperties config;
    private final com.yieldengine.repository.ReservationRepository reservations;
    private final com.yieldengine.repository.PartnerSettlementRepository settlements;
    private final TransactionTemplate tx;

    public PaymentSagaWorker(PaymentSagaRepository sagas,PayOsPaymentRepository links,PayOsPaymentTransactions payments,
                             PayOsGatewayClient gateway,PaymentReceiptTransactions receipts,PaymentInboxService inbox,
                             PayOsSignature signature,ObjectMapper json,PayOsProperties config,PlatformTransactionManager manager,
                             com.yieldengine.repository.ReservationRepository reservations,com.yieldengine.repository.PartnerSettlementRepository settlements) {
        this.sagas=sagas;this.links=links;this.payments=payments;this.gateway=gateway;this.receipts=receipts;
        this.inbox=inbox;this.signature=signature;this.json=json;this.config=config;
        this.reservations=reservations;this.settlements=settlements;
        tx=new TransactionTemplate(manager);tx.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
    }

    @Scheduled(fixedDelayString="${pricing.payment-saga.poll-ms:2000}")
    public int runReady() {
        if(!config.isConfigured()) return 0;
        // Existing enrolled workflows continue draining even when enrollment is switched off.
        tx.executeWithoutResult(s->{
            for(long order:sagas.recoverableOrders(25)) sagas.enqueue(order,null,"RECONCILE","LOOKUP:"+order+":"+(Instant.now().getEpochSecond()/30));
        });
        return drain(null,50);
    }

    public int drain(Long order,int budget) {
        int done=0;
        for(int i=0;i<Math.min(budget,100);i++) {
            var command=tx.execute(s->sagas.claim(order));
            if(command==null || command.isEmpty()) break;
            if(execute(command.get())) done++;
        }
        return done;
    }

    private boolean execute(Command command) {
        try {
            if(!Boolean.TRUE.equals(tx.execute(s->sagas.lockLease(command)))) return false;
            var link=links.find(command.order()).orElseThrow();
            if(!config.channelFingerprint().equals(link.channel())) throw new IllegalStateException("CHANNEL_MISMATCH");
            switch(command.kind()) {
                case "CREATE_LINK" -> {
                    var remote=createOrRecover(link);
                    finish(command,()->{
                        if(remote==null) {closeUnpaid(link);return;}
                        payments.attach(link.orderCode(),remote);
                        sagas.jdbc().update("UPDATE payment_sagas SET state='AWAITING_PAYMENT',version=version+1,updated_at=clock_timestamp() WHERE order_code=? AND state IN ('LINK_CREATING','PAYMENT_UNKNOWN')",link.orderCode());
                    });
                    if(remote!=null && remote.data().has("amountPaid") && !recoverTransfers(link,remote.data()))
                        tx.executeWithoutResult(s->sagas.state(link.orderCode(),"MANUAL_REVIEW","LOOKUP_MISSING_TRANSACTIONS"));
                }
                case "VERIFY" -> {
                    if(link.account()==null || link.linkId()==null) {
                        JsonNode event=payload(command.inbox());
                        var remote=gateway.lookup(link);
                        String account=gateway.recoveredAccount(remote,event);
                        var recovered=new PayOsGatewayClient.GatewayLink(remote.id(),remote.checkoutUrl(),remote.qrCode(),null,account,null,remote.description(),remote.data());
                        finishPart(command,()->payments.attach(link.orderCode(),recovered));
                    }
                    finish(command,()->receipts.verify(command.order(),command.inbox()));
                }
                case "FINALIZE" -> finish(command,()->receipts.finalizeReceipt(command.order(),command.inbox()));
                case "RECONCILE", "CANCEL_LINK" -> {
                    var remote=gateway.lookup(link);
                    if("CANCEL_LINK".equals(command.kind()) && remote.data().path("amountPaid").asLong(-1)==0
                            && !java.util.Set.of("CANCELLED","EXPIRED").contains(remote.data().path("status").asText())) {
                        gateway.cancel(link);remote=gateway.lookup(link);
                    }
                    boolean complete=recoverTransfers(link,remote.data());
                    var result=remote;
                    finish(command,()->{
                        var pending=sagas.jdbc().queryForObject("SELECT state FROM payment_sagas WHERE order_code=?",String.class,link.orderCode());
                        if("MANUAL_REVIEW".equals(pending))return;
                        if(result.data().path("amountPaid").asLong(-1)==0 && java.util.Set.of("CANCELLED","EXPIRED").contains(result.data().path("status").asText())) closeUnpaid(link);
                        else if(!complete)
                            sagas.state(link.orderCode(),"MANUAL_REVIEW","LOOKUP_MISSING_TRANSACTIONS");
                        sagas.jdbc().update("UPDATE payment_sagas SET updated_at=clock_timestamp() WHERE order_code=?",link.orderCode());
                    });
                }
                default -> throw new IllegalStateException("UNKNOWN_COMMAND");
            }
            return true;
        } catch(InventoryInvariantException invariant) {
            // The failed allocation transaction has already rolled back, including all slot changes.
            try {finish(command,()->receipts.compensateAfterInvariantFailure(command.order(),command.inbox()));return true;}
            catch(RuntimeException compensationFailed){fail(command,compensationFailed);return false;}
        } catch(RuntimeException error) {fail(command,error);return false;}
    }

    private PayOsGatewayClient.GatewayLink createOrRecover(PayOsPaymentRepository.Link link) {
        boolean first="NEW".equals(link.state());
        if(!first) {
            try{return gateway.lookup(link);}catch(PayOsGatewayClient.Rejected absent){if(!absent.isNotFound()) throw absent;}
        }
        if(!link.expiresAt().isAfter(Instant.now())) {
            // A process could have died after remote creation while the local link still says NEW.
            try{return gateway.lookup(link);}catch(PayOsGatewayClient.Rejected absent){if(absent.isNotFound())return null;throw absent;}
        }
        try{return gateway.create(link);}catch(PayOsGatewayClient.Rejected rejected){
            try{return gateway.lookup(link);}catch(PayOsGatewayClient.Rejected missing){throw rejected;}
        }
    }

    private void closeUnpaid(PayOsPaymentRepository.Link link) {
        // A signed lookup (or not-found after local expiry without any receipt) is required by the caller.
        if(link.debtTenantId()!=null) settlements.lockTenant(link.debtTenantId());
        else reservations.lockByReservationId(link.reservationId()).orElseThrow();
        boolean received=Boolean.TRUE.equals(sagas.jdbc().queryForObject("""
                SELECT EXISTS(SELECT 1 FROM payment_collection_receipts WHERE order_code=?)
                  OR EXISTS(SELECT 1 FROM payos_webhook_events WHERE order_code=? AND verified_payload IS NOT NULL AND outcome='RECEIVED')
                """,Boolean.class,link.orderCode(),link.orderCode()));
        if(received) return;
        links.retireUnpaid(link.orderCode());
        if(link.paymentId()!=null) sagas.jdbc().update("UPDATE payments SET status='FAILED',checkout_qr_payload=NULL WHERE id=? AND status='PENDING'",link.paymentId());
        String state=sagas.jdbc().queryForObject("SELECT state FROM payment_sagas WHERE order_code=?",String.class,link.orderCode());
        sagas.state(link.orderCode(),"CANCEL_REQUESTED".equals(state)?"CANCELLED_UNPAID":"EXPIRED_UNPAID",null);
    }

    private boolean recoverTransfers(PayOsPaymentRepository.Link link,JsonNode data) {
        if(!data.path("amountPaid").isIntegralNumber() || data.path("amountPaid").asLong()<0) return false;
        if(!data.path("transactions").isArray()) return data.path("amountPaid").asLong()==0;
        long recovered=0;
        var references=new java.util.HashSet<String>();
        for(JsonNode transfer:data.path("transactions")) {
            String account=transfer.path("accountNumber").asText(link.account());
            String time=transfer.path("transactionDateTime").asText(transfer.path("dateTime").asText());
            if(account==null || account.isBlank() || time.isBlank() || !transfer.path("amount").isIntegralNumber()
                    || transfer.path("amount").asLong()<=0 || transfer.path("reference").asText().isBlank()) continue;
            var event=json.createObjectNode();event.put("orderCode",link.orderCode());event.put("amount",transfer.path("amount").asLong());
            event.put("reference",transfer.path("reference").asText());event.put("accountNumber",account);
            event.put("paymentLinkId",data.path("id").asText(link.linkId()));event.put("currency","VND");
            event.put("transactionDateTime",time);event.put("code","00");
            // Normalize digest in PayOsSignature so a lookup and webhook identify the same financial fact.
            inbox.persist(event,signature.digest(event),bankTime(time));
            if(references.add(transfer.path("reference").asText())) recovered=Math.addExact(recovered,transfer.path("amount").asLong());
        }
        return recovered==data.path("amountPaid").asLong();
    }

    private JsonNode payload(UUID id) {
        String text=sagas.jdbc().queryForObject("SELECT verified_payload::text FROM payos_webhook_events WHERE id=?",String.class,id);
        try{return json.readTree(text);}catch(java.io.IOException e){throw new IllegalStateException("INVALID_STORED_PAYLOAD");}
    }

    public static Instant bankTime(String time) {
        return LocalDateTime.parse(time,DateTimeFormatter.ofPattern("uuuu-MM-dd HH:mm:ss").withResolverStyle(ResolverStyle.STRICT))
                .atZone(ZoneId.of("Asia/Ho_Chi_Minh")).toInstant();
    }

    private void finish(Command command,Runnable operation) {
        tx.executeWithoutResult(s->{if(sagas.lockLease(command)){operation.run();sagas.done(command);}});
    }
    private void finishPart(Command command,Runnable operation) {
        tx.executeWithoutResult(s->{if(!sagas.lockLease(command)) throw new IllegalStateException("LEASE_LOST");operation.run();});
    }
    private void fail(Command command,RuntimeException error) {
        String code=error.getClass().getSimpleName();
        tx.executeWithoutResult(s->{
            if(!sagas.lockLease(command)) return;
            sagas.failed(command,code);
            if("CREATE_LINK".equals(command.kind())) {
                payments.creationFailed(command.order(),false);
                if(command.attempts()<8) sagas.jdbc().update("UPDATE payment_sagas SET state='PAYMENT_UNKNOWN',reason=?,version=version+1,updated_at=clock_timestamp() WHERE order_code=? AND state IN ('LINK_CREATING','AWAITING_PAYMENT','PAYMENT_UNKNOWN')",code,command.order());
            }
        });
        log.warn("Payment saga command failed order={} kind={} attempt={} code={}",command.order(),command.kind(),command.attempts(),code);
    }
}
