package com.yieldengine.service.saga;

import com.fasterxml.jackson.databind.JsonNode;
import com.yieldengine.config.PayOsProperties;
import com.yieldengine.exception.BusinessConflictException;
import com.yieldengine.id.UuidV7;
import com.yieldengine.repository.PayOsPaymentRepository;
import com.yieldengine.repository.saga.PaymentSagaRepository;
import com.yieldengine.service.payos.PayOsSignature;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.UUID;

/** Commits signed input before any allocation/booking transaction is attempted. */
@Service
@RequiredArgsConstructor
public class PaymentInboxService {
    private final PayOsProperties config;
    private final PayOsPaymentRepository links;
    private final PaymentSagaRepository sagas;
    private final PayOsSignature signature;

    @Transactional(propagation=Propagation.REQUIRES_NEW)
    public UUID persist(JsonNode data,String digest,Instant bankTime) {
        // Lookup responses and callbacks carry different optional fields. Dedupe the immutable money fact.
        var financial=com.fasterxml.jackson.databind.node.JsonNodeFactory.instance.objectNode();
        for(String field:java.util.List.of("orderCode","amount","reference","paymentLinkId","accountNumber","currency","transactionDateTime"))
            financial.set(field,data.path(field));
        digest=signature.digest(financial);
        long order=PayOsSignature.integer(data,"orderCode");
        var link=links.find(order).orElseThrow();
        if(!config.channelFingerprint().equals(link.channel())) throw new BusinessConflictException("The payment belongs to a different payOS channel.");
        UUID id=UuidV7.next();
        String reference=PayOsSignature.text(data,"reference");
        if(!links.insertEvent(id,config.channelFingerprint(),reference,order,link.reservationId(),PayOsSignature.integer(data,"amount"),digest)) {
            var prior=links.findEvent(config.channelFingerprint(),reference);
            if(!digest.equals(prior.digest())) throw new BusinessConflictException("A bank reference was replayed with different signed data.");
            return prior.id();
        }
        sagas.jdbc().update("UPDATE payos_webhook_events SET verified_payload=?::jsonb,bank_time=? WHERE id=?",data.toString(),Timestamp.from(bankTime),id);
        sagas.enqueue(order,id,"VERIFY","VERIFY:"+id);
        return id;
    }
}
