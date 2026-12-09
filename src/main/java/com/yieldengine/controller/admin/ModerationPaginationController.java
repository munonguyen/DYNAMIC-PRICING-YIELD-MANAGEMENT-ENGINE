package com.yieldengine.controller.admin;

import com.yieldengine.record.community.*;
import com.yieldengine.record.pagination.*;
import com.yieldengine.security.RbacGuard;
import com.yieldengine.service.pagination.ModerationPageService;

import lombok.RequiredArgsConstructor;

import org.springframework.http.*;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/moderation")
@RequiredArgsConstructor
public class ModerationPaginationController {
    private final ModerationPageService pages;
    private final RbacGuard guard;

    @GetMapping("/posts/page")
    public ResponseEntity<PageResponse<CommunityPostDto>> posts(
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size) {
        guard.requirePlatformRole("MODERATOR", "ADMIN");
        return response(pages.posts(new PageWindow(page, size)));
    }

    @GetMapping("/comments/page")
    public ResponseEntity<PageResponse<CommunityCommentDto>> comments(
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size) {
        guard.requirePlatformRole("MODERATOR", "ADMIN");
        return response(pages.comments(new PageWindow(page, size)));
    }

    @GetMapping("/reports/page")
    public ResponseEntity<PageResponse<ModerationReportDto>> reports(
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size) {
        guard.requirePlatformRole("MODERATOR", "ADMIN");
        return response(pages.reports(new PageWindow(page, size)));
    }

    private static <T> ResponseEntity<T> response(T body) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(body);
    }
}
