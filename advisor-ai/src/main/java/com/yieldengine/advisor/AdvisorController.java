package com.yieldengine.advisor;

import jakarta.validation.Valid;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.*;

import java.util.Map;

import static com.yieldengine.advisor.AdvisorContract.*;

@RestController
public class AdvisorController {
    private final AdvisorService service;
    public AdvisorController(AdvisorService service) { this.service = service; }

    @PostMapping("/internal/advise")
    public Advice advise(@Valid @RequestBody Request request) { return service.advise(request); }

    @ExceptionHandler({MethodArgumentNotValidException.class, HttpMessageNotReadableException.class})
    ResponseEntity<Map<String, String>> invalid() {
        return ResponseEntity.badRequest().body(Map.of("code", "INVALID_ADVISOR_REQUEST"));
    }

    @ExceptionHandler(AdvisorUnavailableException.class)
    ResponseEntity<Map<String, String>> unavailable() {
        return ResponseEntity.status(503).body(Map.of("code", "ADVISOR_UNAVAILABLE"));
    }
}
