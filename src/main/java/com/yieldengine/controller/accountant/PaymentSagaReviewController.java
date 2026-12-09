package com.yieldengine.controller.accountant;

import com.yieldengine.security.RbacGuard;
import com.yieldengine.service.saga.PaymentSagaStatusService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import lombok.RequiredArgsConstructor;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/finance/payment-sagas")
@RequiredArgsConstructor
public class PaymentSagaReviewController {
    private final PaymentSagaStatusService sagas;
    private final RbacGuard guard;
    @PostMapping("/{id}/retry") public ResponseEntity<Void> retry(@PathVariable UUID id,@Valid @RequestBody Retry request){
        var actor=guard.requirePlatformRole("ADMIN","ACCOUNTANT");sagas.retryFailed(id,actor.userId(),actor.primaryRoleCode(),request.note());
        return ResponseEntity.accepted().cacheControl(CacheControl.noStore()).build();
    }
    public record Retry(@NotBlank @Size(max=500) String note){}
}
