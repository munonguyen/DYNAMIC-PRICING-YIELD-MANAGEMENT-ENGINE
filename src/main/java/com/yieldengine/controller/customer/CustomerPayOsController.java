package com.yieldengine.controller.customer;

import com.yieldengine.config.PayOsProperties;
import com.yieldengine.record.ops.BookingPaymentStatus;
import com.yieldengine.record.ops.CreateQrPaymentRequest;
import com.yieldengine.repository.PayOsPaymentRepository;
import com.yieldengine.security.RbacGuard;
import com.yieldengine.service.CheckoutPaymentService;
import com.yieldengine.service.payos.PayOsCollectionService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/payments")
@Tag(name = "payOS bank-transfer collection")
@RequiredArgsConstructor
public class CustomerPayOsController {
    private final PayOsCollectionService payOs;
    private final CheckoutPaymentService checkout;
    private final PayOsProperties properties;
    private final PayOsPaymentRepository links;
    private final RbacGuard guard;

    @PostMapping("/payos/create")
    @Operation(summary = "[USER] Create or resume the owner's payment through payOS")
    public ResponseEntity<BookingPaymentStatus> create(@Valid @RequestBody CreateQrPaymentRequest request) {
        UUID owner = guard.requireAuthenticated().userId();
        payOs.create(request, owner);
        return ResponseEntity.status(201).cacheControl(CacheControl.noStore()).body(checkout.getStatus(request.reservationId(), owner));
    }

    @PostMapping({"/balance/{reservationId}/payos", "/payos/balance/{reservationId}"})
    @Operation(summary = "[USER] Create or resume the owner's remaining balance payment through payOS")
    public ResponseEntity<BookingPaymentStatus> balance(@PathVariable UUID reservationId) {
        UUID owner = guard.requireAuthenticated().userId();
        payOs.createBalance(reservationId, owner);
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(checkout.getStatus(reservationId, owner));
    }

    @GetMapping("/payos/readiness")
    public ResponseEntity<Map<String, Boolean>> readiness() {
        guard.requirePlatformRole("ADMIN", "ACCOUNTANT");
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(Map.of(
                "enabled", properties.isEnabled(), "configured", properties.isConfigured()));
    }

    @GetMapping("/payos/review")
    public ResponseEntity<List<PayOsPaymentRepository.Review>> reviews() {
        guard.requirePlatformRole("ADMIN", "ACCOUNTANT");
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(links.reviewQueue());
    }

    @PatchMapping("/payos/review/{id}")
    public ResponseEntity<Void> closeReview(@PathVariable UUID id,@Valid @RequestBody ReviewNote request) {
        UUID actor=guard.requirePlatformRole("ADMIN","ACCOUNTANT").userId();
        if (!links.closeReview(id,actor,request.note().strip())) {
            throw new com.yieldengine.exception.ResourceNotFoundException("Review item not found.");
        }
        return ResponseEntity.noContent().build();
    }

    public record ReviewNote(@jakarta.validation.constraints.NotBlank @jakarta.validation.constraints.Size(max=500) String note) {}
}
