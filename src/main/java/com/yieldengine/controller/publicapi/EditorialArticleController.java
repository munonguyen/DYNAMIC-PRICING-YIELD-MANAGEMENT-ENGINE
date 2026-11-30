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

@Tag(name = "[PUBLIC & ADMIN] Editorial News Articles", description = "PostgreSQL-persisted editorial articles with shareable slug links")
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

    @Operation(summary = "[PUBLIC] Read single editorial article by slug")
    @GetMapping("/{slug}")
    public ResponseEntity<Article> read(@PathVariable String slug) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(articles.read(slug));
    }

    @Operation(summary = "[ADMIN] Publish new editorial article to PostgreSQL")
    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public Article publish(@Valid @RequestBody EditorialArticleService.Publish request) {
        return articles.publish(rbac.requirePlatformRole("ADMIN"), request);
    }
}
