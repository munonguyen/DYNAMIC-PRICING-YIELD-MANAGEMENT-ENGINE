package com.yieldengine.controller.publicapi;

import com.yieldengine.service.PublicRankingService;
import com.yieldengine.service.PublicRankingService.Period;
import com.yieldengine.service.PublicRankingService.Snapshot;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@Tag(name = "[PUBLIC] Activity Leaderboards", description = "Verified player and venue rankings computed from PostgreSQL bookings & check-ins")
@RestController
@RequestMapping("/api/v1/rankings")
@RequiredArgsConstructor
public class PublicRankingController {
    private final PublicRankingService rankings;

    @Operation(summary = "[PUBLIC] Load verified player and venue leaderboards for WEEK, MONTH or ALL_TIME")
    @GetMapping
    public ResponseEntity<Snapshot> list(@RequestParam(defaultValue = "MONTH") Period period) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(rankings.load(period));
    }
}
