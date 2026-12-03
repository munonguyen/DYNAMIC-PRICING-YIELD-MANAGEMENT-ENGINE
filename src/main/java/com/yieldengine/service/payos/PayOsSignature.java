package com.yieldengine.service.payos;

import com.fasterxml.jackson.core.JsonParser;
import com.fasterxml.jackson.databind.DeserializationFeature;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.yieldengine.exception.AppException;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;

/** payOS v2 wire-data signing. Verify the raw tree before selecting typed fields. */
@Component
public class PayOsSignature {
    public static final long MAX_SAFE_INTEGER = 9_007_199_254_740_991L;
    private final ObjectMapper json = new ObjectMapper()
            .enable(JsonParser.Feature.STRICT_DUPLICATE_DETECTION)
            .enable(DeserializationFeature.FAIL_ON_TRAILING_TOKENS);

    public JsonNode parse(String raw) {
        if (raw == null || raw.length() > 65_536) throw invalid();
        try {
            JsonNode root = json.readTree(raw);
            if (root == null || !root.isObject()) throw invalid();
            return root;
        } catch (java.io.IOException error) {
            throw invalid();
        }
    }

    public JsonNode verifyEnvelope(String raw, String key, boolean webhook) {
        JsonNode root = parse(raw);
        JsonNode data = root.get("data");
        if (data == null || !data.isObject()) throw invalid();
        if (webhook) validateWebhook(data);
        String supplied = text(root, "signature");
        String expected = sign(data, key);
        if (!supplied.matches("[a-fA-F0-9]{64}") || !MessageDigest.isEqual(
                HexFormat.of().parseHex(supplied), HexFormat.of().parseHex(expected))) throw invalid();
        return root;
    }

    public String sign(JsonNode data, String key) {
        return hmac(canonical(data), key);
    }

    public String signCreate(long order, long amount, String description, String cancel, String returned, String key) {
        return hmac("amount=" + amount + "&cancelUrl=" + cancel + "&description=" + description
                + "&orderCode=" + order + "&returnUrl=" + returned, key);
    }

    public String digest(JsonNode data) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256")
                    .digest(canonical(data).getBytes(StandardCharsets.UTF_8)));
        } catch (java.security.NoSuchAlgorithmException error) {
            throw new IllegalStateException("SHA-256 unavailable");
        }
    }

    private String canonical(JsonNode data) {
        if (data == null || !data.isObject()) throw invalid();
        TreeMap<String, JsonNode> sorted = new TreeMap<>();
        data.fields().forEachRemaining(e -> {
            if (!e.getKey().matches("[A-Za-z0-9_]+") || "__proto__".equals(e.getKey())) throw invalid();
            sorted.put(e.getKey(), e.getValue());
        });
        List<String> fields = new ArrayList<>();
        sorted.forEach((name, value) -> fields.add(name + "=" + value(value)));
        return String.join("&", fields);
    }

    private String value(JsonNode value) {
        if (value == null || value.isNull()) return "";
        if (value.isTextual()) {
            // Avoid ambiguous key=value boundaries; matches the official Java wire verifier.
            if (value.textValue().contains("=")) throw invalid();
            return value.textValue();
        }
        if (safeInteger(value)) return value.asText();
        if (value.isArray()) {
            try { return json.writeValueAsString(sortArrayObjects(value)); }
            catch (java.io.IOException error) { throw invalid(); }
        }
        throw invalid();
    }

    private JsonNode sortArrayObjects(JsonNode value) {
        if (value.isArray()) {
            var result = json.createArrayNode();
            value.forEach(item -> result.add(sortArrayObjects(item)));
            return result;
        }
        if (value.isObject()) {
            Map<String, JsonNode> sorted = new TreeMap<>();
            value.fields().forEachRemaining(e -> sorted.put(e.getKey(), sortArrayObjects(e.getValue())));
            ObjectNode result = json.createObjectNode();
            sorted.forEach(result::set);
            return result;
        }
        if (value.isNull() || value.isTextual() || safeInteger(value)) return value;
        throw invalid();
    }

    private void validateWebhook(JsonNode data) {
        data.fields().forEachRemaining(e -> {
            JsonNode v = e.getValue();
            if (!(v.isNull() || v.isTextual() || safeInteger(v))) throw invalid();
        });
        integer(data, "orderCode"); integer(data, "amount");
        for (String name : List.of("description", "accountNumber", "reference", "transactionDateTime",
                "currency", "paymentLinkId", "code", "desc")) text(data, name);
    }

    public static long integer(JsonNode node, String name) {
        JsonNode value = node.get(name);
        if (!safeInteger(value)) throw invalid();
        return value.longValue();
    }

    private static boolean safeInteger(JsonNode value) {
        return value != null && value.isIntegralNumber() && value.canConvertToLong()
                && value.longValue() >= -MAX_SAFE_INTEGER && value.longValue() <= MAX_SAFE_INTEGER;
    }

    public static String text(JsonNode node, String name) {
        JsonNode value = node == null ? null : node.get(name);
        if (value == null || !value.isTextual()) throw invalid();
        return value.textValue();
    }

    private String hmac(String data, String key) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(key.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
            return HexFormat.of().formatHex(mac.doFinal(data.getBytes(StandardCharsets.UTF_8)));
        } catch (java.security.GeneralSecurityException error) {
            throw new IllegalStateException("HMAC-SHA256 unavailable");
        }
    }

    public static AppException invalid() {
        return new AppException("PAYOS_INVALID_SIGNATURE", "Invalid payOS signed data.", HttpStatus.BAD_REQUEST);
    }
}
