package com.yieldengine.advisor;

import jakarta.validation.Valid;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/advisor")
public class AdvisorController {
    private final CourtAdvisorService advisor;
    public AdvisorController(CourtAdvisorService advisor) { this.advisor = advisor; }

    @GetMapping("/config")
    public ResponseEntity<Config> config() {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(new Config(advisor.enabled()));
    }

    @PostMapping("/chat")
    public ResponseEntity<CourtAdvisorService.Reply> chat(@Valid @RequestBody CourtAdvisorService.Request request) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(advisor.chat(request));
    }
    public record Config(boolean enabled) {}
}
