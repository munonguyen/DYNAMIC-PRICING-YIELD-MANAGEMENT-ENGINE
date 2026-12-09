package com.yieldengine.controller.publicapi;

import com.yieldengine.service.eotp.EotpCallbackService;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import jakarta.servlet.http.HttpServletRequest;
import java.io.IOException;

@RestController
public class EotpCallbackController {
    private final EotpCallbackService callbacks;
    public EotpCallbackController(EotpCallbackService callbacks) { this.callbacks=callbacks; }
    @PostMapping(value="/api/v1/eotp/callback",consumes="application/json")
    public ResponseEntity<Void> accept(@RequestHeader(value="X-Eotp-Timestamp",required=false) String timestamp,
            @RequestHeader(value="X-Eotp-Signature",required=false) String signature,
            @RequestHeader(value="X-Eotp-Request-Id",required=false) String requestId,HttpServletRequest request) throws IOException {
        callbacks.accept(timestamp,signature,requestId,request.getInputStream().readNBytes(16385));
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).build();
    }
}
