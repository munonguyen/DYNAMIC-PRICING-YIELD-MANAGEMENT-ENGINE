package com.yieldengine.controller.publicapi;

import com.yieldengine.record.account.AnnouncementDto;
import com.yieldengine.record.account.AnnouncementFeedResponse;
import com.yieldengine.record.account.CreateAnnouncementRequest;
import com.yieldengine.service.AnnouncementService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.Map;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/announcements")
@RequiredArgsConstructor
@Tag(name = "Announcements", description = "Real venue & platform operational announcements backed by MongoDB")
public class AnnouncementController {

    private final AnnouncementService announcementService;

    @Operation(summary = "List active operational announcements (zero unread for guests)")
    @GetMapping
    public ResponseEntity<AnnouncementFeedResponse> listActive(
            @RequestParam(required = false) String role,
            @RequestParam(required = false) String locationId,
            @RequestParam(required = false) String category
    ) {
        return ResponseEntity.ok()
                .cacheControl(CacheControl.noStore())
                .body(announcementService.listActive(role, locationId, category));
    }

    @Operation(summary = "[ADMIN/MANAGER] Publish a persistent bilingual announcement")
    @PostMapping
    public ResponseEntity<AnnouncementDto> create(@Valid @RequestBody CreateAnnouncementRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED).body(announcementService.create(request));
    }

    @Operation(summary = "[AUTH] Mark an announcement as read for the current account")
    @PatchMapping("/{id}/read")
    public ResponseEntity<Map<String, Boolean>> markRead(@PathVariable UUID id) {
        announcementService.markRead(id);
        return ResponseEntity.ok(Map.of("read", true));
    }

    @Operation(summary = "[AUTH] Mark all active announcements as read for the current account")
    @PostMapping("/read-all")
    public ResponseEntity<Map<String, Boolean>> markAllRead() {
        announcementService.markAllRead();
        return ResponseEntity.ok(Map.of("ok", true));
    }

    @Operation(summary = "[ADMIN/MANAGER] Delete an announcement")
    @DeleteMapping("/{id}")
    public ResponseEntity<Void> delete(@PathVariable UUID id) {
        announcementService.delete(id);
        return ResponseEntity.noContent().build();
    }
}

