package com.yieldengine.controller.publicapi;

import com.yieldengine.security.RbacGuard;
import com.yieldengine.service.EditorialArticleService;
import com.yieldengine.service.EditorialArticleService.Article;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/v1/news")
@RequiredArgsConstructor
public class EditorialArticleController {
    private final EditorialArticleService articles;
    private final RbacGuard rbac;

    @GetMapping
    public ResponseEntity<List<Article>> list() {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(articles.list());
    }

    @GetMapping("/{slug}")
    public ResponseEntity<Article> read(@PathVariable String slug) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(articles.read(slug));
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public Article publish(@Valid @RequestBody EditorialArticleService.Publish request) {
        return articles.publish(rbac.requirePlatformRole("ADMIN"), request);
    }
}
