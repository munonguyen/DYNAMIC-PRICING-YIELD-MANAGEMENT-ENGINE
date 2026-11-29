package com.yieldengine.controller.publicapi;

import com.yieldengine.service.PublicRankingService;
import com.yieldengine.service.PublicRankingService.Period;
import com.yieldengine.service.PublicRankingService.Snapshot;
import lombok.RequiredArgsConstructor;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/rankings")
@RequiredArgsConstructor
public class PublicRankingController {
    private final PublicRankingService rankings;

    @GetMapping
    public ResponseEntity<Snapshot> list(@RequestParam(defaultValue = "MONTH") Period period) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(rankings.load(period));
    }
}
