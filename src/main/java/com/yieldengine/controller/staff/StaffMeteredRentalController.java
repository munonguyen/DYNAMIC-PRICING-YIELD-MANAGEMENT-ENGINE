package com.yieldengine.controller.staff;

import com.yieldengine.record.customer.MeteredRentalStateResponse;
import com.yieldengine.record.staff.MeteredRentalScanRequest;
import com.yieldengine.service.MeteredRentalService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@Tag(name = "[ROLE: STAFF / MANAGER] Metered rental scans", description = "Explicit QR START and STOP actions for hourly rental sessions")
@RestController
@RequestMapping("/api/v1/ops/metered-rentals")
@RequiredArgsConstructor
public class StaffMeteredRentalController {

    private final MeteredRentalService meteredRentals;

    @Operation(summary = "[STAFF / MANAGER] Start an hourly rental by scanning its booking QR")
    @PostMapping("/start")
    public ResponseEntity<MeteredRentalStateResponse> start(@Valid @RequestBody MeteredRentalScanRequest request) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
                .body(meteredRentals.start(request.qrToken(), request.idempotencyKey()));
    }

    @Operation(summary = "[STAFF / MANAGER] Stop an hourly rental by scanning its booking QR")
    @PostMapping("/stop")
    public ResponseEntity<MeteredRentalStateResponse> stop(@Valid @RequestBody MeteredRentalScanRequest request) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
                .body(meteredRentals.stop(request.qrToken(), request.idempotencyKey()));
    }
}
