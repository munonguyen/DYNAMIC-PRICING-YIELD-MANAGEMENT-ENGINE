package com.yieldengine.controller.customer;

import com.yieldengine.security.RbacGuard;
import com.yieldengine.service.eotp.EotpPhoneService;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import java.util.UUID;
import java.util.List;

@RestController
@RequestMapping("/api/v1/account/verification")
public class EotpDeliveryController {
    private final RbacGuard guard;
    private final EotpPhoneService eotp;
    public EotpDeliveryController(RbacGuard guard,EotpPhoneService eotp) { this.guard=guard;this.eotp=eotp; }
    public record Config(boolean enabled,List<String> channels) { }
    @GetMapping("/phone-channels")
    public ResponseEntity<Config> channels() {
        guard.requireAuthenticated();
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
                .body(new Config(eotp.available(),eotp.available()?List.of("sms","zalo"):List.of()));
    }
    @GetMapping("/{challengeId}/delivery")
    public ResponseEntity<EotpPhoneService.Delivery> delivery(@PathVariable UUID challengeId) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
                .body(eotp.delivery(guard.requireAuthenticated().userId(),challengeId));
    }
}
