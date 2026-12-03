package com.yieldengine.controller.customer;

import com.yieldengine.record.ops.MyTicketResponse;
import com.yieldengine.security.RbacGuard;
import com.yieldengine.service.CheckoutPaymentService;
import com.yieldengine.service.CustomerTicketReadService;
import lombok.RequiredArgsConstructor;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/payments")
@RequiredArgsConstructor
public class CustomerPaymentController {
    private final CheckoutPaymentService checkout;
    private final CustomerTicketReadService tickets;
    private final RbacGuard guard;

    @GetMapping("/providers")
    public List<String> providers(@RequestParam(required=false) UUID tenantId,@RequestParam(required=false) UUID groupId) {
        return checkout.configuredProviders(tenantId,groupId);
    }

    @GetMapping("/history")
    public ResponseEntity<List<MyTicketResponse>> history(@RequestParam(defaultValue="0") int page,@RequestParam(defaultValue="25") int size) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
                .body(tickets.listPaymentHistory(guard.requireAuthenticated().userId(),page,size));
    }
}
