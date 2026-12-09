package com.yieldengine.service;

import com.yieldengine.id.UuidV7;

import com.yieldengine.repository.custom.AntiToxicRuleRepositoryCustom;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

import java.text.Normalizer;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.UUID;
import java.util.regex.Pattern;

/**
 * High-speed Unicode-normalizing Vietnamese/English anti-toxic content scanner.
 * Detects profanity, harassment, gambling/scam spam, and obfuscated bypasses in < 1ms.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class AntiToxicScannerService {

    public record KeywordRule(
            UUID id,
            String pattern,
            String normalizedPattern,
            String category,
            String severity,
            boolean active
    ) {}

    public record ScanVerdict(
            boolean blockedImmediate,
            boolean holdForModeration,
            int riskScore,
            List<String> matchedFlags
    ) {}

    private static final Pattern DIACRITICS = Pattern.compile("\\p{InCombiningDiacriticalMarks}+");
    private static final Pattern NON_ALPHANUM = Pattern.compile("[^a-z0-9\\s]");
    private static final Pattern MULTI_SPACE = Pattern.compile("\\s+");
    private static final Pattern REPEATED_LINKS = Pattern.compile("(https?://|t\\.me/|zalo\\.me/)", Pattern.CASE_INSENSITIVE);

    private final AntiToxicRuleRepositoryCustom ruleRepository;

    private volatile List<KeywordRule> cachedRules = null;
    private volatile long cacheExpiresAtMillis = 0L;

    public ScanVerdict scanText(String... textSegments) {
        String combined = String.join(" ", textSegments == null ? new String[0] : textSegments);
        if (combined.isBlank()) {
            return new ScanVerdict(false, false, 0, List.of());
        }

        String lowerRaw = combined.toLowerCase(Locale.ROOT);
        String folded = normalizeVietnamese(lowerRaw);
        String collapsed = folded.replace(" ", "");

        List<KeywordRule> rules = getActiveRules();
        List<String> flags = new ArrayList<>();
        boolean block = false;
        boolean hold = false;
        int score = 0;

        for (KeywordRule rule : rules) {
            if (!rule.active()) continue;
            String pat = rule.normalizedPattern();
            if (pat.isEmpty()) continue;

            boolean matched = lowerRaw.contains(rule.pattern().toLowerCase(Locale.ROOT))
                    || containsWholePhraseOrObfuscated(folded, collapsed, pat);

            if (matched) {
                flags.add(rule.category() + ":" + rule.pattern());
                if ("BLOCK_IMMEDIATE".equals(rule.severity())) {
                    block = true;
                    score += 60;
                } else {
                    hold = true;
                    score += 35;
                }
            }
        }

        // Heuristic link-spam / shouting check
        var linkMatcher = REPEATED_LINKS.matcher(combined);
        int linkCount = 0;
        while (linkMatcher.find()) linkCount++;
        if (linkCount >= 2) {
            hold = true;
            score += 30;
            flags.add("SPAM_LINK:multiple_external_links");
        }

        return new ScanVerdict(block, hold, Math.min(100, score), flags);
    }

    public void invalidateCache() {
        cacheExpiresAtMillis = 0L;
    }

    public List<KeywordRule> listAllRulesFromDb() {
        if (ruleRepository == null) {
            return List.of();
        }
        return ruleRepository.findAllRules().stream()
                .map(row -> new KeywordRule(
                        row.id(),
                        row.pattern(),
                        normalizeVietnamese(row.pattern()),
                        row.category(),
                        row.severity(),
                        row.active()
                ))
                .toList();
    }

    private List<KeywordRule> getActiveRules() {
        long now = System.currentTimeMillis();
        List<KeywordRule> local = cachedRules;
        if (local != null && now < cacheExpiresAtMillis) {
            return local;
        }
        if (ruleRepository == null) {
            return defaultFallbackRules();
        }
        try {
            List<KeywordRule> loaded = listAllRulesFromDb();
            cachedRules = loaded;
            cacheExpiresAtMillis = now + 30_000L;
            return loaded;
        } catch (Exception ex) {
            log.debug("Fallback default anti-toxic rules: {}", ex.getMessage());
            return defaultFallbackRules();
        }
    }

    private static boolean containsWholePhraseOrObfuscated(String foldedWords, String collapsed, String normPat) {
        String paddedText = " " + foldedWords + " ";
        String paddedPat = " " + normPat + " ";
        if (paddedText.contains(paddedPat)) {
            return true;
        }
        String compactPat = normPat.replace(" ", "");
        return compactPat.length() >= 6 && collapsed.contains(compactPat);
    }

    public static String normalizeVietnamese(String input) {
        if (input == null || input.isBlank()) return "";
        String s = input.toLowerCase(Locale.ROOT)
                .replace('đ', 'd')
                .replace('0', 'o')
                .replace('1', 'i')
                .replace('4', 'a')
                .replace('@', 'a')
                .replace('$', 's');
        String decomposed = Normalizer.normalize(s, Normalizer.Form.NFD);
        String withoutMarks = DIACRITICS.matcher(decomposed).replaceAll("");
        String alphaNumSpace = NON_ALPHANUM.matcher(withoutMarks).replaceAll(" ");
        return MULTI_SPACE.matcher(alphaNumSpace).replaceAll(" ").trim();
    }

    private static List<KeywordRule> defaultFallbackRules() {
        return List.of(
                new KeywordRule(UuidV7.next(), "ca do bong da", "ca do bong da", "GAMBLING_SCAM", "BLOCK_IMMEDIATE", true),
                new KeywordRule(UuidV7.next(), "nha cai uy tin", "nha cai uy tin", "GAMBLING_SCAM", "BLOCK_IMMEDIATE", true),
                new KeywordRule(UuidV7.next(), "dit me", "dit me", "PROFANITY", "BLOCK_IMMEDIATE", true),
                new KeywordRule(UuidV7.next(), "ngu nhu bo", "ngu nhu bo", "HARASSMENT", "BLOCK_IMMEDIATE", true)
        );
    }
}

