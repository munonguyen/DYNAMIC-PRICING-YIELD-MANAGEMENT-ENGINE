package com.yieldengine.i18n;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.MessageSource;
import org.springframework.context.i18n.LocaleContextHolder;
import org.springframework.context.support.ResourceBundleMessageSource;
import org.springframework.stereotype.Component;

import java.nio.charset.StandardCharsets;
import java.text.MessageFormat;
import java.util.Locale;
import java.util.MissingResourceException;
import java.util.ResourceBundle;

/**
 * Central locale-aware message resolver backed by Spring's MessageSource,
 * with a standalone UTF-8 ResourceBundle fallback for non-Spring unit tests.
 */
@Component
public class Messages {

    private static final Locale VI_LOCALE = Locale.forLanguageTag("vi");
    private static volatile MessageSource activeSource = createFallbackSource();

    public Messages() {
    }

    @Autowired
    public Messages(MessageSource messageSource) {
        if (messageSource != null) {
            activeSource = messageSource;
        }
    }

    private static MessageSource createFallbackSource() {
        ResourceBundleMessageSource source = new ResourceBundleMessageSource();
        source.setBasename("messages");
        source.setDefaultEncoding(StandardCharsets.UTF_8.name());
        source.setFallbackToSystemLocale(false);
        source.setDefaultLocale(VI_LOCALE);
        return source;
    }

    public static Locale normalizeLocale(Locale locale) {
        if (locale != null && "en".equalsIgnoreCase(locale.getLanguage())) {
            return Locale.ENGLISH;
        }
        return VI_LOCALE;
    }

    public static Locale currentLocale() {
        return normalizeLocale(LocaleContextHolder.getLocale());
    }

    public static boolean isEnglish() {
        return "en".equalsIgnoreCase(currentLocale().getLanguage());
    }

    public static String get(String code, Object... args) {
        return resolve(code, args, currentLocale());
    }

    public static String getOrDefault(String code, String defaultMsg, Object... args) {
        return activeSource.getMessage(code, args, defaultMsg, currentLocale());
    }

    public static String getForLocale(Locale locale, String code, Object... args) {
        return resolve(code, args, normalizeLocale(locale));
    }

    public static String getOrDefaultForLocale(Locale locale, String code, String defaultMsg, Object... args) {
        return activeSource.getMessage(code, args, defaultMsg, normalizeLocale(locale));
    }

    public static String vi(String code, Object... args) {
        return resolve(code, args, VI_LOCALE);
    }

    public static String en(String code, Object... args) {
        return resolve(code, args, Locale.ENGLISH);
    }

    /** Existing DB/bundle translations win; only missing ErrorCode keys use this fallback. */
    private static String resolve(String code, Object[] args, Locale locale) {
        String resolved = activeSource.getMessage(code, args, code, locale);
        if (code == null || !code.equals(resolved)) return resolved;
        try {
            ResourceBundle errors = ResourceBundle.getBundle("error-codes", locale,
                    ResourceBundle.Control.getNoFallbackControl(ResourceBundle.Control.FORMAT_PROPERTIES));
            if (errors.containsKey(code)) {
                return new MessageFormat(errors.getString(code), locale)
                        .format(args == null ? new Object[0] : args);
            }
        } catch (MissingResourceException ignored) {
            // Preserve the established raw-key fallback if the optional catalog is unavailable.
        }
        return resolved;
    }

    public static String fieldLabel(String fieldName) {
        if (fieldName == null || fieldName.isBlank()) {
            return "";
        }
        return getOrDefault("field." + fieldName, fieldName);
    }
}

