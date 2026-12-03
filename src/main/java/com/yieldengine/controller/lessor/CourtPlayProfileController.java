package com.yieldengine.controller.lessor;
import com.yieldengine.record.discovery.*;
import com.yieldengine.service.CourtDiscoveryService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.*;
import org.springframework.web.bind.annotation.*;
import java.util.UUID;
@RestController
@RequiredArgsConstructor
@RequestMapping("/api/v1/inventory/groups/{groupId}/play-profile")
public class CourtPlayProfileController {
    private final CourtDiscoveryService discovery;
    @GetMapping public ResponseEntity<CourtPlayProfileResponse> get(@PathVariable UUID groupId) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(discovery.ownerProfile(groupId));
    }
    @PutMapping public ResponseEntity<CourtPlayProfileResponse> save(@PathVariable UUID groupId,@Valid @RequestBody CourtPlayProfileRequest request) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(discovery.save(groupId,request));
    }
}
