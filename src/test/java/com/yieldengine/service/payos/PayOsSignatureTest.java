package com.yieldengine.service.payos;

import com.yieldengine.config.PayOsProperties;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

import static org.junit.jupiter.api.Assertions.*;

class PayOsSignatureTest {
    private final PayOsSignature codec = new PayOsSignature();
    // Published payOS example, not a merchant credential.
    private static final String KEY = "1a54716c8f0efb2744fb28b6e38b25da7f67a925d98bc1c18bd8faaecadd7675";
    private static final String DATA = """
        {"orderCode":123,"amount":3000,"description":"VQRIO123","accountNumber":"12345678",
        "reference":"TF230204212323","transactionDateTime":"2023-02-04 18:25:00","currency":"VND",
        "paymentLinkId":"124c33293c43417ab7879e14c8d9eb18","code":"00","desc":"Thành công",
        "counterAccountBankId":"","counterAccountBankName":"","counterAccountName":"",
        "counterAccountNumber":"","virtualAccountName":"","virtualAccountNumber":""}
        """;
    private static final String SIGNATURE = "412e915d2871504ed31be63c8f62a149a4410d34c4c42affc9006ef9917eaa03";

    private String body(String data, String sig) {
        return "{\"code\":\"00\",\"success\":true,\"data\":" + data + ",\"signature\":\"" + sig + "\"}";
    }

    @Test void acceptsPublishedSignatureWithoutResigningTheFixture() {
        assertEquals(3000, codec.verifyEnvelope(body(DATA, SIGNATURE), KEY, true).path("data").path("amount").asLong());
        assertDoesNotThrow(() -> codec.verifyEnvelope(body(DATA, SIGNATURE.toUpperCase()), KEY, true));
    }

    @Test void blocksAmountTamperingAndUnknownUnsignedFields() {
        assertThrows(RuntimeException.class, () -> codec.verifyEnvelope(body(DATA.replace("3000", "3001"), SIGNATURE), KEY, true));
        assertThrows(RuntimeException.class, () -> codec.verifyEnvelope(body(DATA.replace("\"amount\":3000", "\"amount\":3000,\"newField\":\"value\""), SIGNATURE), KEY, true));
    }

    @ParameterizedTest
    @ValueSource(strings = {"\"3000\"", "3000.0", "null", "9007199254740992", "true", "[]"})
    void rejectsNumericCoercionAndUnsafeIntegers(String amount) {
        assertThrows(RuntimeException.class, () -> codec.verifyEnvelope(body(DATA.replace("\"amount\":3000", "\"amount\":" + amount), SIGNATURE), KEY, true));
    }

    @Test void rejectsDuplicateFieldsTrailingJsonAndAmbiguousStrings() {
        assertThrows(RuntimeException.class, () -> codec.verifyEnvelope(body(DATA.replace("\"amount\":3000", "\"amount\":1,\"amount\":3000"), SIGNATURE), KEY, true));
        assertThrows(RuntimeException.class, () -> codec.parse(body(DATA, SIGNATURE) + "{}"));
        assertThrows(RuntimeException.class, () -> codec.sign(codec.parse(DATA.replace("VQRIO123", "a&amount=1")), KEY));
    }

    @Test void optionalNullsAreVerifiedWithoutDiscardingSignedFields() {
        var first = codec.parse(DATA).deepCopy();
        var nullable = codec.parse(DATA).deepCopy();
        ((com.fasterxml.jackson.databind.node.ObjectNode) nullable).putNull("virtualAccountName");
        assertEquals(codec.sign(first, KEY), codec.sign(nullable, KEY));
        ((com.fasterxml.jackson.databind.node.ObjectNode) nullable).remove("virtualAccountName");
        assertNotEquals(codec.sign(first, KEY), codec.sign(nullable, KEY));
    }

    @Test void configurationIsDisabledByDefaultAndDoesNotPrintSecrets() {
        var config = new PayOsProperties();
        config.setClientId("fixture-channel"); config.setApiKey("fixture-api"); config.setChecksumKey("fixture-checksum-with-at-least-32-characters");
        assertFalse(config.isConfigured());
        config.setEnabled(true); assertTrue(config.isConfigured());
        config.setReturnUrl("http://example.test/return"); assertFalse(config.isConfigured());
        assertFalse(config.toString().contains("fixture"));
    }
}
