package com.yieldengine.controller.publicapi;

import com.yieldengine.security.RbacGuard;
import com.yieldengine.service.EditorialArticleService;
import com.yieldengine.service.EditorialArticleService.Article;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@Tag(name = "News & Venue Events", description = "Editorial news and tenant-scoped match/tournament announcements")
@RestController
@RequestMapping("/api/v1/news")
@RequiredArgsConstructor
public class EditorialArticleController {
    private final EditorialArticleService articles;
    private final RbacGuard rbac;

    @Operation(summary = "[PUBLIC] List published editorial articles")
    @GetMapping
    public ResponseEntity<List<Article>> list() {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(articles.list());
    }

    @GetMapping("/publishing-context")
    public ResponseEntity<EditorialArticleService.PublishingContext> publishingContext() {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
                .body(articles.publishingContext(rbac.requireAuthenticated()));
    }

    @GetMapping("/mine")
    public ResponseEntity<List<Article>> mine() {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
                .body(articles.listMine(rbac.requireAuthenticated()));
    }

    @Operation(summary = "[PUBLIC] Read single editorial article by slug")
    @GetMapping("/{slug}")
    public ResponseEntity<Article> read(@PathVariable String slug) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(articles.read(slug));
    }

    @Operation(summary = "Publish editorial news (ADMIN) or venue events (tenant MANAGER/STAFF)")
    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public Article publish(@Valid @RequestBody EditorialArticleService.Publish request) {
        return articles.publish(rbac.requireAuthenticated(), request);
    }

    @Operation(summary = "Correct or cancel an announcement while preserving its shared link")
    @PutMapping("/{slug}")
    public Article update(@PathVariable String slug, @Valid @RequestBody EditorialArticleService.Publish request) {
        return articles.update(rbac.requireAuthenticated(), slug, request);
    }

    @Operation(summary = "Cancel an event without changing its current details")
    @PostMapping("/{slug}/cancel")
    public Article cancel(@PathVariable String slug) {
        return articles.cancel(rbac.requireAuthenticated(), slug);
    }
}
