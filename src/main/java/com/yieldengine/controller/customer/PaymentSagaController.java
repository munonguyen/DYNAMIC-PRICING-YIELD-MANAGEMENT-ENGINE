package com.yieldengine.controller.customer;

import com.yieldengine.record.saga.PaymentSagaStatus;
import com.yieldengine.security.RbacGuard;
import com.yieldengine.service.saga.PaymentSagaStatusService;
import lombok.RequiredArgsConstructor;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/payments/saga")
@RequiredArgsConstructor
public class PaymentSagaController {
    private final PaymentSagaStatusService sagas;
    private final RbacGuard guard;
    @GetMapping("/{reservation}") public ResponseEntity<PaymentSagaStatus> status(@PathVariable UUID reservation){
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(sagas.status(reservation,guard.requireAuthenticated().userId()));
    }
    @PostMapping("/{reservation}/recheck") public ResponseEntity<Void> recheck(@PathVariable UUID reservation){
        sagas.recheck(reservation,guard.requireAuthenticated().userId());return ResponseEntity.accepted().cacheControl(CacheControl.noStore()).build();
    }
    @PostMapping("/{reservation}/cancel") public ResponseEntity<Void> cancel(@PathVariable UUID reservation){
        sagas.cancel(reservation,guard.requireAuthenticated().userId());return ResponseEntity.accepted().cacheControl(CacheControl.noStore()).build();
    }
}
