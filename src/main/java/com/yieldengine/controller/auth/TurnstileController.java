package com.yieldengine.controller.auth;

import com.yieldengine.record.auth.TurnstileRecords.*;
import com.yieldengine.security.turnstile.TurnstileLoginProtection;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/auth/turnstile")
@RequiredArgsConstructor
public class TurnstileController {
    private final TurnstileLoginProtection protection;
    @GetMapping("/config") public ResponseEntity<Config> config() {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(protection.config());
    }
    @PostMapping("/native/start") public ResponseEntity<NativeStarted> start(@Valid @RequestBody NativeStart request) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(protection.start(request));
    }
    @PostMapping("/native/complete") public ResponseEntity<Void> complete(@Valid @RequestBody NativeComplete request) {
        protection.complete(request); return ResponseEntity.noContent().cacheControl(CacheControl.noStore()).build();
    }
    @PostMapping("/native/status") public ResponseEntity<NativeStatus> status(@Valid @RequestBody NativeStatusRequest request) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(protection.status(request));
    }
}
