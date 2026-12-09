package com.yieldengine.service.payos;

import com.yieldengine.exception.ErrorCode;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.yieldengine.config.PayOsProperties;
import com.yieldengine.exception.AppException;
import com.yieldengine.repository.PayOsPaymentRepository.Link;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.net.URI;
import java.util.LinkedHashMap;

@Component
@RequiredArgsConstructor
public class PayOsGatewayClient {
    private final PayOsProperties properties;
    private final PayOsSignature signature;
    private final PayOsHttpTransport transport;
    private final ObjectMapper json;

    public GatewayLink create(Link link) {
        var request = new LinkedHashMap<String, Object>();
        request.put("orderCode", link.orderCode()); request.put("amount", link.amount());
        request.put("description", link.description()); request.put("returnUrl", link.returnUrl());
        request.put("cancelUrl", link.cancelUrl()); request.put("expiredAt", link.expiresAt().getEpochSecond());
        request.put("signature", signature.signCreate(link.orderCode(), link.amount(), link.description(),
                link.cancelUrl(), link.returnUrl(), properties.getChecksumKey()));
        try {
            JsonNode data = call("POST", "/v2/payment-requests", json.writeValueAsString(request));
            long order = PayOsSignature.integer(data, "orderCode"), amount = PayOsSignature.integer(data, "amount");
            String currency = PayOsSignature.text(data, "currency");
            if (order != link.orderCode() || amount != link.amount() || !"VND".equals(currency)) throw uncertain();
            String id = validId(PayOsSignature.text(data, "paymentLinkId"));
            String checkout = validCheckout(PayOsSignature.text(data, "checkoutUrl"));
            String qr = PayOsSignature.text(data, "qrCode");
            if (qr.isBlank() || qr.length() > 1024) throw uncertain();
            String account = PayOsSignature.text(data, "accountNumber");
            if (account.isBlank() || account.length() > 64) throw uncertain();
            return new GatewayLink(id, checkout, qr, PayOsSignature.text(data, "bin"), account,
                    PayOsSignature.text(data, "accountName"), PayOsSignature.text(data, "description"), data);
        } catch (java.io.IOException error) {
            throw uncertain();
        }
    }

    public GatewayLink lookup(Link link) {
        JsonNode data = call("GET", "/v2/payment-requests/" + link.orderCode(), null);
        if (PayOsSignature.integer(data, "orderCode") != link.orderCode()
                || PayOsSignature.integer(data, "amount") != link.amount()) throw uncertain();
        String id = validId(PayOsSignature.text(data, "id"));
        if (link.linkId() != null && !link.linkId().equals(id)) throw uncertain();
        String checkout = "https://pay.payos.vn/web/" + id;
        return new GatewayLink(id, checkout, checkout, null, null, null, link.description(), data);
    }

    public void cancel(Link link) {
        call("POST","/v2/payment-requests/"+link.orderCode()+"/cancel","{\"cancellationReason\":\"Customer requested cancellation\"}");
    }

    public String recoveredAccount(GatewayLink lookup, JsonNode event) {
        JsonNode transactions = lookup.data().get("transactions");
        if (transactions != null && transactions.isArray()) {
            for (JsonNode transaction : transactions) {
                if (PayOsSignature.text(event, "reference").equals(transaction.path("reference").asText())
                        && transaction.path("amount").isIntegralNumber()
                        && PayOsSignature.integer(event, "amount") == transaction.path("amount").longValue()
                        && PayOsSignature.text(event, "accountNumber").equals(transaction.path("accountNumber").asText())) {
                    return PayOsSignature.text(event, "accountNumber");
                }
            }
        }
        throw uncertain();
    }

    private JsonNode call(String method, String path, String body) {
        if (!properties.isConfigured()) throw unavailable();
        try {
            var reply = transport.exchange(method, path, body, properties);
            if (reply.status() >= 500 || reply.status() == 429 || reply.status() < 200 || (reply.status() >= 300 && reply.status() < 400)) throw uncertain();
            JsonNode root = signature.parse(reply.body());
            if (reply.status() >= 400 || !"00".equals(root.path("code").asText())) {
                // Official v2 PAYMENT_LINK_NOT_FOUND is code 101, often returned with HTTP 200.
                throw new Rejected("GET".equals(method) && (reply.status() == 404 || "101".equals(root.path("code").asText())));
            }
            return signature.verifyEnvelope(reply.body(), properties.getChecksumKey(), false).get("data");
        } catch (Rejected error) {
            throw error;
        } catch (InterruptedException error) {
            Thread.currentThread().interrupt(); throw uncertain();
        } catch (Exception error) {
            // Response bodies and exception causes can contain credentials or bank/customer data.
            throw uncertain();
        }
    }

    private String validId(String id) {
        if (!id.matches("[a-fA-F0-9]{32}")) throw uncertain();
        return id;
    }

    private String validCheckout(String url) {
        try {
            URI uri = URI.create(url);
            if (!"https".equals(uri.getScheme()) || !"pay.payos.vn".equals(uri.getHost())
                    || uri.getUserInfo() != null || (uri.getPort() != -1 && uri.getPort() != 443)) throw uncertain();
            return url;
        } catch (IllegalArgumentException error) { throw uncertain(); }
    }

    public static AppException unavailable() {
        return new AppException(ErrorCode.PAYOS_NOT_CONFIGURED);
    }

    public static AppException uncertain() {
        return new AppException(ErrorCode.PAYOS_RESULT_PENDING);
    }

    public static class Rejected extends AppException {
        private final boolean notFound;
        public Rejected(boolean notFound) {
            super(ErrorCode.PAYOS_REQUEST_REJECTED);
            this.notFound = notFound;
        }
        public boolean isNotFound() { return notFound; }
    }

    public record GatewayLink(String id, String checkoutUrl, String qrCode, String bin, String account,
                              String accountName, String description, JsonNode data) {}
}
