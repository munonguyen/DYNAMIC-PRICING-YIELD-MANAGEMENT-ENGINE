package com.yieldengine.controller.customer;

import com.yieldengine.record.customer.MeteredRentalStateResponse;
import com.yieldengine.security.RbacGuard;
import com.yieldengine.service.MeteredRentalService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.UUID;

@Tag(name = "[ROLE: USER] Hourly rental status", description = "Read the server-authoritative START/STOP state and rental statement")
@RestController
@RequestMapping("/api/v1/metered-rentals")
@RequiredArgsConstructor
public class CustomerMeteredRentalController {

    private final MeteredRentalService meteredRentals;
    private final RbacGuard rbacGuard;

    @Operation(summary = "[USER] Read the status and running meter for an owned hourly reservation")
    @GetMapping("/reservations/{reservationId}")
    public ResponseEntity<MeteredRentalStateResponse> getReservationState(@PathVariable UUID reservationId) {
        rbacGuard.requireAuthenticated();
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
                .body(meteredRentals.loadForCustomer(reservationId));
    }
}
