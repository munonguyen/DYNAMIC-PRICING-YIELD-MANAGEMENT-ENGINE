package com.yieldengine.controller.publicapi;

import com.yieldengine.service.payos.PayOsCollectionService;
import com.yieldengine.service.payos.PayOsSignature;
import io.swagger.v3.oas.annotations.Operation;
import jakarta.servlet.http.HttpServletRequest;
import lombok.RequiredArgsConstructor;
import org.springframework.http.CacheControl;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.Map;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.nio.charset.CodingErrorAction;

@RestController
@RequiredArgsConstructor
@RequestMapping("/api/v1/payments/payos")
public class PayOsWebhookController {
    private final PayOsCollectionService payOs;

    @PostMapping(value = "/webhook", consumes = MediaType.APPLICATION_JSON_VALUE)
    @Operation(summary = "[WEBHOOK] Verify raw payOS signed data and reconcile the persisted booking payment")
    public ResponseEntity<Map<String, String>> receive(HttpServletRequest request) {
        // Read bounded raw bytes ourselves: Spring's DEBUG message converter must not log bank bodies.
        if (request.getContentLengthLong() > 65_536) throw PayOsSignature.invalid();
        try (var input = request.getInputStream()) {
            byte[] bytes = input.readNBytes(65_537);
            if (bytes.length > 65_536) throw PayOsSignature.invalid();
            String body = StandardCharsets.UTF_8.newDecoder().onMalformedInput(CodingErrorAction.REPORT)
                    .onUnmappableCharacter(CodingErrorAction.REPORT).decode(ByteBuffer.wrap(bytes)).toString();
            payOs.receive(body);
        } catch (java.io.IOException error) {
            throw PayOsSignature.invalid();
        }
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(Map.of("code", "00", "desc", "success"));
    }
}
