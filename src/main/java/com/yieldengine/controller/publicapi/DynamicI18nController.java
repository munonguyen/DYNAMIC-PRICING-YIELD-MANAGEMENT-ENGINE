package com.yieldengine.controller.publicapi;

import com.yieldengine.entity.I18nMessage;
import com.yieldengine.entity.I18nMessageId;
import com.yieldengine.i18n.DatabaseMessageSource;
import com.yieldengine.i18n.DynamicTranslationService;
import com.yieldengine.repository.I18nMessageRepository;
import com.yieldengine.security.RbacGuard;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

@Slf4j
@Tag(name = "[PUBLIC & ADMIN] Dynamic i18n & Runtime Translation", description = "Hot-reloadable UI/system translations and on-demand VI/EN translation API")
@RestController
@RequestMapping("/api/v1")
@RequiredArgsConstructor
public class DynamicI18nController {

    private final DatabaseMessageSource messageSource;
    private final I18nMessageRepository messageRepository;
    private final DynamicTranslationService translationService;
    private final RbacGuard rbacGuard;

    @Autowired(required = false)
    private StringRedisTemplate redisTemplate;

    @EventListener(ApplicationReadyEvent.class)
    public void preloadDatabaseMessages() {
        try {
            for (String locale : List.of("vi", "en")) {
                Map<String, String> map = new LinkedHashMap<>();
                for (I18nMessage row : messageRepository.findByIdLocale(locale)) {
                    map.put(row.getId().getMessageKey(), row.getContent());
                }
                messageSource.replaceLocaleOverrides(locale, map);
            }
        } catch (Exception ex) {
            log.debug("Skipped preloading i18n_messages overrides: {}", ex.getMessage());
        }
    }

    @Operation(summary = "[PUBLIC] Fetch dynamic runtime i18n overrides for Web & Mobile")
    @GetMapping("/i18n/bundle")
    public ResponseEntity<Map<String, Object>> getDynamicBundle(
            @RequestParam(defaultValue = "vi") String lang
    ) {
        String normalized = DatabaseMessageSource.normalizeLocale(lang);
        Map<String, String> messages = messageSource.getAllOverridesSnapshot(normalized);
        return ResponseEntity.ok()
                .cacheControl(CacheControl.noStore())
                .body(Map.of(
                        "locale", normalized,
                        "messages", messages
                ));
    }

    @Operation(summary = "[PUBLIC] Dynamically translate text/chat snippet between VI and EN (cached in Redis)")
    @PostMapping("/i18n/translate")
    public ResponseEntity<TranslateResponse> translateDynamicText(
            @Valid @RequestBody TranslateRequest request
    ) {
        String src = DatabaseMessageSource.normalizeLocale(
                request.sourceLang() != null ? request.sourceLang() : "vi"
        );
        String dst = DatabaseMessageSource.normalizeLocale(
                request.targetLang() != null ? request.targetLang() : ("en".equals(src) ? "vi" : "en")
        );
        String translated = translationService.translate(request.text(), src, dst);
        return ResponseEntity.ok(new TranslateResponse(src, dst, translated));
    }

    @Operation(summary = "[PUBLIC] Dynamically translate a batch of UI/announcement strings between VI and EN")
    @PostMapping("/i18n/translate-batch")
    public ResponseEntity<TranslateBatchResponse> translateDynamicBatch(
            @Valid @RequestBody TranslateBatchRequest request
    ) {
        String src = DatabaseMessageSource.normalizeLocale(
                request.sourceLang() != null ? request.sourceLang() : "vi"
        );
        String dst = DatabaseMessageSource.normalizeLocale(
                request.targetLang() != null ? request.targetLang() : ("en".equals(src) ? "vi" : "en")
        );
        List<String> capped = request.texts().stream().limit(60).toList();
        return ResponseEntity.ok(new TranslateBatchResponse(
                src, dst, translationService.translateBatch(capped, src, dst)
        ));
    }

    @Operation(summary = "[ADMIN] List runtime i18n overrides for a locale")
    @GetMapping("/admin/i18n/messages")
    public ResponseEntity<Map<String, String>> listAdminMessages(
            @RequestParam(defaultValue = "vi") String lang
    ) {
        rbacGuard.requirePlatformRole("ADMIN");
        String normalized = DatabaseMessageSource.normalizeLocale(lang);
        Map<String, String> map = new LinkedHashMap<>();
        for (I18nMessage row : messageRepository.findByIdLocale(normalized)) {
            map.put(row.getId().getMessageKey(), row.getContent());
        }
        messageSource.replaceLocaleOverrides(normalized, map);
        return ResponseEntity.ok(map);
    }

    @Operation(summary = "[ADMIN] Upsert a runtime i18n message override (takes effect immediately without restart)")
    @PutMapping("/admin/i18n/messages")
    @Transactional
    public ResponseEntity<Map<String, String>> upsertAdminMessage(
            @Valid @RequestBody UpsertI18nMessageRequest request
    ) {
        rbacGuard.requirePlatformRole("ADMIN");
        String normalizedLocale = DatabaseMessageSource.normalizeLocale(request.locale());
        String cleanKey = request.messageKey().trim();
        String cleanContent = request.content().trim();

        I18nMessage saved = messageRepository.save(I18nMessage.builder()
                .id(new I18nMessageId(cleanKey, normalizedLocale))
                .content(cleanContent)
                .build());
        messageSource.upsertOverride(normalizedLocale, cleanKey, saved.getContent());
        messageSource.publishInvalidation(redisTemplate);

        // If admin adds a Vietnamese key and requests auto-English sibling, populate EN automatically when absent
        if ("vi".equals(normalizedLocale) && Boolean.TRUE.equals(request.autoTranslateEn())) {
            I18nMessageId enId = new I18nMessageId(cleanKey, "en");
            if (!messageRepository.existsById(enId)) {
                String autoEn = translationService.translate(cleanContent, "vi", "en");
                messageRepository.save(I18nMessage.builder().id(enId).content(autoEn).build());
                messageSource.upsertOverride("en", cleanKey, autoEn);
            }
        }

        return ResponseEntity.ok(Map.of(
                "messageKey", cleanKey,
                "locale", normalizedLocale,
                "content", saved.getContent()
        ));
    }

    public record TranslateRequest(
            @NotBlank @Size(max = 2000) String text,
            String sourceLang,
            String targetLang
    ) {
    }

    public record TranslateResponse(
            String sourceLang,
            String targetLang,
            String translatedText
    ) {
    }

    public record TranslateBatchRequest(
            @jakarta.validation.constraints.NotEmpty @Size(max = 60) List<@Size(max = 2000) String> texts,
            String sourceLang,
            String targetLang
    ) {
    }

    public record TranslateBatchResponse(
            String sourceLang,
            String targetLang,
            Map<String, String> translations
    ) {
    }

    public record UpsertI18nMessageRequest(
            @NotBlank @Size(max = 160) String messageKey,
            @NotBlank @Size(max = 10) String locale,
            @NotBlank @Size(max = 4000) String content,
            Boolean autoTranslateEn
    ) {
    }
}

