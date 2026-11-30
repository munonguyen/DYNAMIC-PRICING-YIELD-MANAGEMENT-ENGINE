package com.yieldengine.controller.auth;

import com.yieldengine.record.auth.AuthResponse;
import com.yieldengine.service.GoogleLoginService;
import com.yieldengine.service.GoogleOidcClient;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.util.UriComponentsBuilder;

import java.util.Map;

@RestController
@RequestMapping("/api/v1/auth/google")
@RequiredArgsConstructor
public class GoogleLoginController {
    private final GoogleLoginService login;
    private final GoogleOidcClient oidc;

    @GetMapping("/status")
    public ResponseEntity<Map<String, Boolean>> status() {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(Map.of("enabled", login.enabled()));
    }

    @PostMapping("/start")
    public ResponseEntity<GoogleLoginService.Started> start(@Valid @RequestBody GoogleLoginService.Start body) {
        return secretResponse(login.start(body));
    }

    @GetMapping("/callback")
    public ResponseEntity<String> callback(@RequestParam(required = false) String state,
                                           @RequestParam(required = false) String code) {
        var result = login.callback(state, code);
        String outcome = result.success() ? "googleTicket=" + result.ticket() : "googleError=1";
        if (result.platform() == GoogleLoginService.Platform.WEB) {
            return ResponseEntity.status(HttpStatus.SEE_OTHER).cacheControl(CacheControl.noStore())
                    .header("Referrer-Policy", "no-referrer")
                    .location(UriComponentsBuilder.fromUri(oidc.callbackPage()).fragment(outcome).build().toUri()).build();
        }
        String returnUrl = result.platform() == GoogleLoginService.Platform.ANDROID
                ? UriComponentsBuilder.fromUri(oidc.callbackPage().resolve("/auth/google/mobile.html"))
                    .fragment(outcome).build().toUriString()
                : "arenapulse://oauth/google?" + outcome;
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
                .header("Referrer-Policy", "no-referrer")
                .header("Content-Security-Policy", "default-src 'none'; base-uri 'none'; frame-ancestors 'none'")
                .contentType(new MediaType("text", "html", java.nio.charset.StandardCharsets.UTF_8))
                .body("""
                        <!doctype html><html lang="vi"><meta charset="utf-8">
                        <meta name="viewport" content="width=device-width,initial-scale=1">
                        <title>ArenaPulse</title><h1>ArenaPulse</h1>
                        <p><a href="%s">Quay lại ứng dụng</a></p>
                        </html>
                        """.formatted(returnUrl));
    }

    @PostMapping("/exchange")
    public ResponseEntity<AuthResponse> exchange(@Valid @RequestBody GoogleLoginService.Exchange body) {
        return secretResponse(login.exchange(body));
    }

    private static <T> ResponseEntity<T> secretResponse(T body) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(body);
    }
}
