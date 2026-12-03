package com.yieldengine.utils;

import com.yieldengine.i18n.Messages;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;

import java.nio.charset.StandardCharsets;
import java.util.UUID;

/**
 * Shared text normalization, UUID parsing, idempotency header resolution, and safe pagination utilities.
 */
public final class CommonTextAndPageUtils {

    private CommonTextAndPageUtils() {
    }

    public static String normalizeUpperCode(String raw) {
        return raw == null ? null : raw.trim().toUpperCase();
    }

    public static String normalizeOptionalUpperCode(String raw) {
        if (raw == null || raw.isBlank()) {
            return null;
        }
        return raw.trim().toUpperCase();
    }

    public static String resolveFirstNonBlank(String primary, String fallback) {
        if (primary != null && !primary.isBlank()) {
            return primary.trim();
        }
        if (fallback != null && !fallback.isBlank()) {
            return fallback.trim();
        }
        return null;
    }

    public static UUID parseUuidOrNull(String rawUuid) {
        if (rawUuid == null || rawUuid.isBlank()) {
            return null;
        }
        try {
            return UUID.fromString(rawUuid.trim());
        } catch (IllegalArgumentException ignored) {
            return null;
        }
    }

    public static UUID uuidOrDeterministicFromText(UUID explicitUuid, String fallbackText) {
        if (explicitUuid != null) {
            return explicitUuid;
        }
        String seed = fallbackText != null ? fallbackText : "anonymous";
        return UUID.nameUUIDFromBytes(seed.getBytes(StandardCharsets.UTF_8));
    }

    public static Pageable boundedPageable(int page, int size, int maxSize) {
        int safePage = Math.max(0, page);
        int safeSize = Math.min(maxSize, Math.max(1, size));
        return PageRequest.of(safePage, safeSize);
    }

    /** Extracts the last 4 non-whitespace digits/characters of a phone number for masked display. */
    public static String extractPhoneLast4(String rawPhone) {
        if (rawPhone == null || rawPhone.isBlank()) {
            return "";
        }
        String compact = rawPhone.replaceAll("\\s+", "");
        return compact.length() >= 4 ? compact.substring(compact.length() - 4) : "";
    }

    /** Extracts up to the last 4 numeric digits of a phone number for verification checks. */
    public static String extractPhoneDigitsLast4(String rawPhone) {
        if (rawPhone == null || rawPhone.isBlank()) {
            return "";
        }
        String digits = rawPhone.replaceAll("\\D", "");
        return digits.length() >= 4 ? digits.substring(digits.length() - 4) : digits;
    }

    /** Masks a phone number while keeping its leading prefix visible. */
    public static String maskPhone(String rawPhone) {
        if (rawPhone == null || rawPhone.isBlank()) {
            return Messages.get("common.not_updated");
        }
        String clean = rawPhone.replaceAll("\\s+", "");
        if (clean.length() < 4) {
            return "•••";
        }
        return clean.substring(0, 4) + " ••• •••";
    }

    /** Masks a bank account number while keeping the last 4 characters visible. */
    public static String maskAccount(String raw) {
        if (raw == null || raw.isBlank()) {
            return "—";
        }
        String clean = raw.trim();
        if (clean.length() <= 4) {
            return clean;
        }
        return "****" + clean.substring(clean.length() - 4);
    }
}

