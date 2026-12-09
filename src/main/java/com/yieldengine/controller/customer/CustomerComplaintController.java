package com.yieldengine.controller.customer;

import com.yieldengine.record.complaint.ComplaintRecords.*;
import com.yieldengine.service.ComplaintEvidenceService;
import com.yieldengine.service.CustomerComplaintService;

import jakarta.validation.Valid;

import lombok.RequiredArgsConstructor;

import org.springframework.http.*;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1")
@RequiredArgsConstructor
public class CustomerComplaintController {
    private final CustomerComplaintService service;
    private final ComplaintEvidenceService evidence;

    @GetMapping("/complaints")
    public ResponseEntity<List<ComplaintCase>> mine(
            @RequestParam(required = false) UUID reservationId) {
        return response(service.mine(reservationId));
    }

    @GetMapping("/finance/complaints")
    public ResponseEntity<List<ComplaintCase>> queue(
            @RequestParam(defaultValue = "") String status,
            @RequestParam(defaultValue = "0") int page) {
        return response(service.queue(status, page));
    }

    @GetMapping("/complaints/{id}")
    public ResponseEntity<Detail> detail(@PathVariable UUID id) {
        return response(service.detail(id));
    }

    @PostMapping("/complaints")
    public ResponseEntity<Detail> create(@Valid @RequestBody CreateComplaint request) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .cacheControl(CacheControl.noStore())
                .body(service.create(request));
    }

    @PostMapping("/complaints/{id}/messages")
    public ResponseEntity<Detail> message(
            @PathVariable UUID id, @Valid @RequestBody Message request) {
        return response(service.message(id, request.message()));
    }

    @PostMapping("/finance/complaints/{id}/decisions")
    public ResponseEntity<Detail> decision(
            @PathVariable UUID id, @Valid @RequestBody Decision request) {
        return response(service.decide(id, request));
    }

    @PostMapping("/complaints/{id}/evidence")
    public ResponseEntity<Detail> upload(
            @PathVariable UUID id, @RequestPart("file") MultipartFile file) {
        return response(evidence.upload(id, file));
    }

    @GetMapping("/complaints/{id}/evidence/{evidenceId}")
    public ResponseEntity<byte[]> download(@PathVariable UUID id, @PathVariable UUID evidenceId) {
        var file = evidence.download(id, evidenceId);
        return ResponseEntity.ok()
                .cacheControl(CacheControl.noStore())
                .contentType(MediaType.parseMediaType(file.contentType()))
                .header(
                        HttpHeaders.CONTENT_DISPOSITION,
                        ContentDisposition.attachment()
                                .filename(file.filename(), StandardCharsets.UTF_8)
                                .build()
                                .toString())
                .header("X-Content-Type-Options", "nosniff")
                .body(file.content());
    }

    private static <T> ResponseEntity<T> response(T body) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(body);
    }
}
