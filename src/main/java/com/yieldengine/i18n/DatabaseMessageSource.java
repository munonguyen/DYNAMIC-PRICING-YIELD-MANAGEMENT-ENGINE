package com.yieldengine.i18n;

import lombok.extern.slf4j.Slf4j;
import org.springframework.context.MessageSource;
import org.springframework.context.support.AbstractMessageSource;
import org.springframework.data.redis.core.StringRedisTemplate;

import java.text.MessageFormat;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Hot-reloadable MessageSource overlaying database i18n_messages entries
 * on top of classpath messages_vi/en.properties.
 */
@Slf4j
public class DatabaseMessageSource extends AbstractMessageSource {

    private final MessageSource fallbackBundle;
    private final Map<String, Map<String, String>> overridesByLocale = new ConcurrentHashMap<>();

    public DatabaseMessageSource(MessageSource fallbackBundle) {
        this.fallbackBundle = fallbackBundle;
        if (fallbackBundle != null) {
            setParentMessageSource(fallbackBundle);
        }
    }

    public void replaceLocaleOverrides(String locale, Map<String, String> entries) {
        String normalized = normalizeLocale(locale);
        overridesByLocale.put(normalized, new ConcurrentHashMap<>(entries));
    }

    public void upsertOverride(String locale, String key, String content) {
        String normalized = normalizeLocale(locale);
        overridesByLocale
                .computeIfAbsent(normalized, k -> new ConcurrentHashMap<>())
                .put(key, content);
    }

    public Map<String, String> getOverridesForLocale(String locale) {
        return Collections.unmodifiableMap(
                overridesByLocale.getOrDefault(normalizeLocale(locale), Map.of())
        );
    }

    public Map<String, String> getAllOverridesSnapshot(String locale) {
        return new LinkedHashMap<>(overridesByLocale.getOrDefault(normalizeLocale(locale), Map.of()));
    }

    public void publishInvalidation(StringRedisTemplate redisTemplate) {
        if (redisTemplate == null) return;
        try {
            redisTemplate.opsForValue().set("i18n:version", String.valueOf(System.currentTimeMillis()));
        } catch (Exception ex) {
            log.debug("Redis i18n version marker skipped: {}", ex.getMessage());
        }
    }

    @Override
    protected MessageFormat resolveCode(String code, Locale locale) {
        String lang = normalizeLocale(locale != null ? locale.getLanguage() : "vi");
        String custom = overridesByLocale.getOrDefault(lang, Map.of()).get(code);
        if (custom != null && !custom.isBlank()) {
            return new MessageFormat(custom, locale != null ? locale : Locale.forLanguageTag("vi"));
        }
        return null;
    }

    @Override
    protected String resolveCodeWithoutArguments(String code, Locale locale) {
        String lang = normalizeLocale(locale != null ? locale.getLanguage() : "vi");
        String custom = overridesByLocale.getOrDefault(lang, Map.of()).get(code);
        if (custom != null && !custom.isBlank()) {
            return custom;
        }
        try {
            return fallbackBundle.getMessage(code, null, locale);
        } catch (Exception ignored) {
            return null;
        }
    }

    public static String normalizeLocale(String locale) {
        return locale != null && locale.toLowerCase(Locale.ROOT).startsWith("en") ? "en" : "vi";
    }
}

