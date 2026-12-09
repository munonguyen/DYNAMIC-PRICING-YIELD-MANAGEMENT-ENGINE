package com.yieldengine.service.payos;

import com.yieldengine.config.PayOsProperties;
import com.yieldengine.record.ops.CreateQrPaymentRequest;
import com.yieldengine.repository.PayOsPaymentRepository;
import com.yieldengine.repository.PayOsPaymentRepository.Link;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.time.format.ResolverStyle;
import java.util.UUID;

/** The network boundary. No transactional annotation: provider calls cannot hold DB locks. */
@Service
@RequiredArgsConstructor
public class PayOsCollectionService {
    public static final String PROVIDER = "PAYOS";
    private final PayOsProperties properties;
    private final PayOsPaymentTransactions transactions;
    private final PayOsPaymentRepository links;
    private final PayOsGatewayClient gateway;
    private final PayOsSignature signature;
    private final com.yieldengine.repository.saga.PaymentSagaRepository sagas;
    private final com.yieldengine.service.saga.PaymentInboxService inbox;
    private final com.yieldengine.service.saga.PaymentSagaWorker sagaWorker;

    public void create(CreateQrPaymentRequest request, UUID owner) {
        requireConfigured(); initiate(transactions.prepare(request, owner));
    }

    public void createBalance(UUID reservation, UUID owner) {
        requireConfigured();
        transactions.requireOwner(reservation, owner);
        var prior = links.pending(reservation, true);
        if (prior.isPresent() && !prior.get().expiresAt().isAfter(java.time.Instant.now())) {
            transactions.releaseExpired(prior.get().orderCode(), gateway.lookup(prior.get()));
        }
        initiate(transactions.prepareBalance(reservation, owner));
    }

    public boolean hasPendingReview(UUID reservation) {
        return links.hasPendingReview(reservation);
    }

    public Link createDebt(UUID tenant) {
        requireConfigured();
        var pending=links.pendingDebt(tenant);
        if (pending.isPresent() && !pending.get().expiresAt().isAfter(java.time.Instant.now())) {
            transactions.releaseExpired(pending.get().orderCode(),gateway.lookup(pending.get()));
        }
        Link link=transactions.prepareDebt(tenant); initiate(link);
        return links.find(link.orderCode()).orElseThrow();
    }

    private void initiate(Link link) {
        if(sagas.owns(link.orderCode())) {
            sagaWorker.drain(link.orderCode(),4);
            var current=links.find(link.orderCode()).orElseThrow();
            if(!"READY".equals(current.state())) throw PayOsGatewayClient.uncertain();
            return;
        }
        if ("READY".equals(link.state())) return;
        if (!links.claimGatewayCall(link.orderCode())) throw PayOsGatewayClient.uncertain();
        try {
            PayOsGatewayClient.GatewayLink result;
            if (!"NEW".equals(link.state())) {
                try { result = gateway.lookup(link); }
                catch (PayOsGatewayClient.Rejected absent) {
                    if (!absent.isNotFound()) throw PayOsGatewayClient.uncertain();
                    result = gateway.create(link);
                }
            } else {
                try { result = gateway.create(link); }
                catch (PayOsGatewayClient.Rejected rejected) {
                    // Duplicate order and timeout recovery always reuse the persisted numeric order.
                    try { result = gateway.lookup(link); }
                    catch (PayOsGatewayClient.Rejected absent) {
                        if (!absent.isNotFound()) throw PayOsGatewayClient.uncertain();
                        transactions.creationFailed(link.orderCode(), true); throw rejected;
                    }
                }
            }
            transactions.attach(link.orderCode(), result);
        } catch (PayOsGatewayClient.Rejected error) {
            transactions.creationFailed(link.orderCode(), true); throw error;
        } catch (RuntimeException error) {
            transactions.creationFailed(link.orderCode(), false); throw error;
        }
    }

    public void receive(String body) {
        requireConfigured();
        var root = signature.verifyEnvelope(body, properties.getChecksumKey(), true);
        var data = root.get("data");
        // Envelope status is not signed. It can suppress processing but cannot manufacture success.
        if (!root.path("success").isBoolean() || !root.path("success").booleanValue()
                || !"00".equals(root.path("code").asText()) || !"00".equals(data.path("code").asText())) return;
        long code = PayOsSignature.integer(data, "orderCode"), amount = PayOsSignature.integer(data, "amount");
        String reference = PayOsSignature.text(data, "reference");
        if (code <= 0 || amount <= 0 || reference.isBlank() || reference.length() > 200
                || !PayOsSignature.text(data, "paymentLinkId").matches("[a-fA-F0-9]{32}")
                || PayOsSignature.text(data, "accountNumber").isBlank()
                || PayOsSignature.text(data, "accountNumber").length() > 64) throw PayOsSignature.invalid();
        var link = links.find(code);
        if (link.isPresent() && !sagas.owns(code) && link.get().linkId() != null && link.get().account() == null
                && properties.channelFingerprint().equals(link.get().channel())
                && link.get().linkId().equals(data.path("paymentLinkId").asText())) {
            var recovery = gateway.lookup(link.get());
            String account = gateway.recoveredAccount(recovery, data);
            transactions.attach(code, new PayOsGatewayClient.GatewayLink(recovery.id(), recovery.checkoutUrl(),
                    recovery.qrCode(), null, account, null, recovery.description(), recovery.data()));
        }
        try {
            var bankTime = LocalDateTime.parse(PayOsSignature.text(data, "transactionDateTime"),
                    DateTimeFormatter.ofPattern("uuuu-MM-dd HH:mm:ss").withResolverStyle(ResolverStyle.STRICT))
                    .atZone(ZoneId.of("Asia/Ho_Chi_Minh")).toInstant();
            if(link.isPresent() && sagas.owns(code)) {
                inbox.persist(data,signature.digest(data),bankTime);
                sagaWorker.drain(code,6);
            } else transactions.receive(data, signature.digest(data), bankTime);
        } catch (java.time.DateTimeException error) {
            throw PayOsSignature.invalid();
        }
    }

    public static String field(java.util.Map<String, Object> data, String key) {
        return data != null && data.get(key) instanceof String value ? value : "";
    }

    public static com.yieldengine.record.ops.BookingPaymentStatus.BankTransfer bankTransfer(java.util.Map<String, Object> data) {
        if (data == null) return null;
        return new com.yieldengine.record.ops.BookingPaymentStatus.BankTransfer(
                field(data,"bankCode"),field(data,"bankName"),field(data,"bankAccount"),"",
                field(data,"accountName"),field(data,"content"),false,"PLATFORM_COLLECTION","","","","");
    }

    private void requireConfigured() {
        if (!properties.isConfigured()) throw PayOsGatewayClient.unavailable();
    }
}
