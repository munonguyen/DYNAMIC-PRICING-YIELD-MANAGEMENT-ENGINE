package com.yieldengine.i18n;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.yieldengine.record.marketplace.CourtAddOn;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.stereotype.Service;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.text.Normalizer;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/**
 * Dynamic Vietnamese <-> English translator & JSONB field resolver for user/admin-created content.
 * Uses optional external translation HTTP API when configured, Redis caching, and an instant
 * sports-venue domain translator so new entities always switch cleanly between VI and EN offline.
 */
@Slf4j
@Service
public class DynamicTranslationService {

    private static final Duration CACHE_TTL = Duration.ofDays(7);

    private static final List<Map.Entry<String, String>> VI_TO_EN_PHRASES;
    private static final List<Map.Entry<String, String>> EN_TO_VI_PHRASES;

    static {
        Map<String, String> glossary = new LinkedHashMap<>();
        // Sports & Court Groups
        glossary.put("hệ thống quản lý sân thể thao", "Sports Venue Management System");
        glossary.put("bóng đá sân cỏ nhân tạo", "Turf Football");
        glossary.put("sân cỏ nhân tạo", "Turf Pitch");
        glossary.put("cụm sân pickleball", "Pickleball Court Complex");
        glossary.put("cụm sân cầu lông", "Badminton Court Complex");
        glossary.put("cụm sân tennis", "Tennis Court Complex");
        glossary.put("cụm sân bóng đá", "Football Pitch Complex");
        glossary.put("cụm sân bóng rổ", "Basketball Court Complex");
        glossary.put("cụm sân", "Court Complex");
        glossary.put("sân pickleball", "Pickleball Court");
        glossary.put("sân cầu lông", "Badminton Court");
        glossary.put("sân bóng đá", "Football Pitch");
        glossary.put("sân quần vợt", "Tennis Court");
        glossary.put("sân bóng rổ", "Basketball Court");
        glossary.put("sân thể thao", "Sports Arena");
        glossary.put("quản lý", "Management");
        glossary.put("hệ thống", "System");
        glossary.put("bóng chuyền", "Volleyball");
        glossary.put("bóng bàn", "Table Tennis");
        glossary.put("bơi lội", "Swimming");
        glossary.put("bóng đá", "Football");
        glossary.put("cầu lông", "Badminton");
        glossary.put("quần vợt", "Tennis");
        glossary.put("bóng rổ", "Basketball");
        glossary.put("đá cầu", "Shuttlecock");
        // Venue & Facilities / Floor Plan Landmarks
        glossary.put("trung tâm thể thao", "Sports Center");
        glossary.put("tổ hợp thể thao", "Sports Complex");
        glossary.put("nhà thi đấu", "Indoor Arena");
        glossary.put("lối vào chính", "Main Entrance");
        glossary.put("cửa chính", "Main Gate");
        glossary.put("lối vào", "Entrance");
        glossary.put("quầy lễ tân", "Reception Desk");
        glossary.put("quầy check-in", "Check-in Counter");
        glossary.put("quầy thanh toán", "Cashier Counter");
        glossary.put("bãi đỗ xe", "Parking Area");
        glossary.put("nhà giữ xe", "Parking Lot");
        glossary.put("nhà vệ sinh", "Restroom");
        glossary.put("phòng thay đồ", "Locker Room");
        glossary.put("phòng tắm", "Shower Room");
        glossary.put("khu vực chờ", "Waiting Lounge");
        glossary.put("khu nghỉ ngơi", "Rest Lounge");
        glossary.put("căng tin", "Canteen");
        glossary.put("quầy nước", "Refreshment Bar");
        glossary.put("ghế khán giả", "Spectator Bench");
        glossary.put("khán đài", "Grandstand");
        glossary.put("trong nhà", "Indoor");
        glossary.put("ngoài trời", "Outdoor");
        glossary.put("có mái che", "Covered");
        glossary.put("mái che", "Covered");
        glossary.put("đèn led", "LED Lighting");
        glossary.put("đạt chuẩn thi đấu", "Tournament Standard");
        glossary.put("chuẩn thi đấu", "Tournament Standard");
        glossary.put("tiêu chuẩn", "Standard");
        glossary.put("cao cấp", "Premium");
        glossary.put("chuyên nghiệp", "Pro");
        // Add-on services, notifications & announcements
        glossary.put("vé qr điện tử", "Digital QR Pass");
        glossary.put("vé qr", "QR Pass");
        glossary.put("mã qr", "QR code");
        glossary.put("mã pin", "PIN code");
        glossary.put("khóa giá", "Rate Lock");
        glossary.put("nhắc nhở", "Reminder");
        glossary.put("thời hạn", "Window");
        glossary.put("sẵn sàng", "Ready");
        glossary.put("gửi qua", "Sent via");
        glossary.put("thông báo cá nhân", "Personal Notification");
        glossary.put("thông báo hệ thống", "System Notice");
        glossary.put("thông báo", "Notice");
        glossary.put("đặt cọc ký quỹ", "Escrow Deposit");
        glossary.put("hoàn cọc", "Deposit Refund");
        glossary.put("đặt cọc", "Deposit");
        glossary.put("thanh toán thành công", "Payment Confirmed");
        glossary.put("thanh toán", "Payment");
        glossary.put("cổng thanh toán", "Payment Gateway");
        glossary.put("giữ sân", "Court Hold");
        glossary.put("đặt sân", "Court Booking");
        glossary.put("nhận sân", "Check-in");
        glossary.put("bảo trì", "Maintenance");
        glossary.put("thời tiết", "Weather");
        glossary.put("ưu đãi", "Promotion");
        glossary.put("mưa rào nhẹ", "Light Rain");
        glossary.put("hôm nay", "Today");
        glossary.put("hôm qua", "Yesterday");
        glossary.put("ngày mai", "Tomorrow");
        glossary.put("phút trước", "min ago");
        glossary.put("giờ trước", "hr ago");
        glossary.put("miễn phí", "Free");
        glossary.put("thuê vợt", "Racket Rental");
        glossary.put("thuê bóng", "Ball Rental");
        glossary.put("thuê giày", "Shoe Rental");
        glossary.put("thuê áo đấu", "Jersey Rental");
        glossary.put("nước suối", "Bottled Water");
        glossary.put("nước khoáng", "Mineral Water");
        glossary.put("nước tăng lực", "Energy Drink");
        glossary.put("khăn lạnh", "Chilled Towel");
        glossary.put("ống cầu lông", "Shuttlecock Tube");
        glossary.put("huấn luyện viên", "Coach Session");
        glossary.put("bảo hiểm sân", "Court Insurance");
        glossary.put("chai", "bottle");
        glossary.put("lon", "can");
        glossary.put("cái", "pc");
        glossary.put("chiếc", "pc");
        glossary.put("đôi", "pair");
        glossary.put("lượt", "session");
        glossary.put("giờ", "hour");
        glossary.put("ca", "slot");
        glossary.put("ống", "tube");
        glossary.put("hộp", "box");
        glossary.put("bộ", "set");
        // Location prefixes (short Vietnamese administrative markers)
        glossary.put("quận ", "District ");
        glossary.put("phường ", "Ward ");
        glossary.put("đường ", "St., ");
        glossary.put("hà nội", "Hanoi");
        glossary.put("tp. hcm", "Ho Chi Minh City");
        glossary.put("tp.hcm", "Ho Chi Minh City");
        glossary.put("sài gòn", "Saigon");
        glossary.put("đà nẵng", "Da Nang");
        glossary.put("việt nam", "Vietnam");
        glossary.put("sân số ", "Court ");
        glossary.put("sân ", "Court ");
        glossary.put("khu ", "Zone ");
        glossary.put("tầng ", "Floor ");

        VI_TO_EN_PHRASES = glossary.entrySet().stream()
                .sorted(Comparator.<Map.Entry<String, String>>comparingInt(e -> e.getKey().length()).reversed())
                .toList();

        Map<String, String> reverse = new LinkedHashMap<>();
        glossary.forEach((vi, en) -> {
            String key = en.toLowerCase(Locale.ROOT);
            reverse.putIfAbsent(key, vi);
        });
        EN_TO_VI_PHRASES = reverse.entrySet().stream()
                .sorted(Comparator.<Map.Entry<String, String>>comparingInt(e -> e.getKey().length()).reversed())
                .toList();
    }

    private final ObjectMapper objectMapper;
    private final StringRedisTemplate redisTemplate;
    private final HttpClient httpClient;
    private final String translatorEndpoint;
    private final String translatorApiKey;

    @Autowired
    public DynamicTranslationService(
            ObjectMapper objectMapper,
            @Autowired(required = false) StringRedisTemplate redisTemplate,
            @Value("${app.i18n.translator.endpoint:}") String translatorEndpoint,
            @Value("${app.i18n.translator.api-key:}") String translatorApiKey
    ) {
        this.objectMapper = objectMapper;
        this.redisTemplate = redisTemplate;
        this.translatorEndpoint = translatorEndpoint != null ? translatorEndpoint.trim() : "";
        this.translatorApiKey = translatorApiKey != null ? translatorApiKey.trim() : "";
        this.httpClient = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(3)).build();
    }

    /**
     * Resolves a field value from JSONB translations based on current request Locale,
     * auto-translating dynamically when English translation was not manually supplied.
     */
    public String resolveText(
            Map<String, Map<String, String>> translations,
            String fieldName,
            String originalText
    ) {
        String lang = Messages.isEnglish() ? "en" : "vi";
        if (translations != null) {
            Map<String, String> langMap = translations.get(lang);
            if (langMap != null) {
                String explicit = langMap.get(fieldName);
                if (explicit != null && !explicit.isBlank()) {
                    return explicit;
                }
            }
        }
        if ("en".equals(lang) && originalText != null && !originalText.isBlank()) {
            return translate(originalText, "vi", "en");
        }
        return originalText;
    }

    /**
     * Merges explicit optional translations and auto-populates missing vi/en entries for newly saved content.
     */
    public Map<String, Map<String, String>> buildFieldTranslations(
            Map<String, Map<String, String>> existing,
            Map<String, String> viFields,
            Map<String, Map<String, String>> explicitOverrides
    ) {
        Map<String, Map<String, String>> result = new LinkedHashMap<>();
        if (existing != null) {
            existing.forEach((lang, map) -> {
                if (map != null) result.put(lang, new LinkedHashMap<>(map));
            });
        }
        if (viFields != null && !viFields.isEmpty()) {
            Map<String, String> viTarget = result.computeIfAbsent("vi", k -> new LinkedHashMap<>());
            Map<String, String> enTarget = result.computeIfAbsent("en", k -> new LinkedHashMap<>());
            viFields.forEach((field, value) -> {
                if (value != null && !value.isBlank()) {
                    viTarget.put(field, value.trim());
                    String explicitEn = explicitOverrides != null && explicitOverrides.get("en") != null
                            ? explicitOverrides.get("en").get(field)
                            : null;
                    if (explicitEn != null && !explicitEn.isBlank()) {
                        enTarget.put(field, explicitEn.trim());
                    } else if (!enTarget.containsKey(field) || enTarget.get(field).isBlank()) {
                        enTarget.put(field, translate(value.trim(), "vi", "en"));
                    }
                }
            });
        }
        if (explicitOverrides != null) {
            explicitOverrides.forEach((lang, fields) -> {
                if (fields != null) {
                    Map<String, String> target = result.computeIfAbsent(
                            DatabaseMessageSource.normalizeLocale(lang), k -> new LinkedHashMap<>());
                    fields.forEach((k, v) -> {
                        if (v != null && !v.isBlank()) target.put(k, v.trim());
                    });
                }
            });
        }
        return result;
    }

    public List<CourtAddOn> localizeAddOns(List<CourtAddOn> items) {
        if (items == null || items.isEmpty() || !Messages.isEnglish()) {
            return items;
        }
        List<CourtAddOn> localized = new ArrayList<>(items.size());
        for (CourtAddOn item : items) {
            localized.add(new CourtAddOn(
                    item.id(),
                    item.sportCode(),
                    item.category(),
                    translate(item.name(), "vi", "en"),
                    item.description() != null && !item.description().isBlank()
                            ? translate(item.description(), "vi", "en")
                            : item.description(),
                    translate(item.unitLabel(), "vi", "en"),
                    item.unitPrice(),
                    item.maxQty(),
                    item.imageUrl(),
                    item.popular(),
                    item.enabled()
            ));
        }
        return localized;
    }

    public String translate(String text, String sourceLang, String targetLang) {
        if (text == null || text.isBlank()) {
            return text;
        }
        String src = DatabaseMessageSource.normalizeLocale(sourceLang);
        String dst = DatabaseMessageSource.normalizeLocale(targetLang);
        if (src.equals(dst)) {
            return text;
        }

        String cacheKey = "i18n:tr:" + src + ":" + dst + ":" + sha256Short(text);
        String cached = readRedis(cacheKey);
        if (cached != null) {
            return cached;
        }

        String external = tryExternalTranslate(text, src, dst);
        String resolved = external != null && !external.isBlank()
                ? external
                : domainFallbackTranslate(text, src, dst);

        writeRedis(cacheKey, resolved);
        return resolved;
    }

    public Map<String, String> translateBatch(List<String> texts, String sourceLang, String targetLang) {
        if (texts == null || texts.isEmpty()) {
            return Map.of();
        }
        Map<String, String> result = new LinkedHashMap<>();
        for (String item : texts) {
            if (item != null && !item.isBlank() && !result.containsKey(item)) {
                result.put(item, translate(item, sourceLang, targetLang));
            }
        }
        return result;
    }

    String domainFallbackTranslate(String text, String src, String dst) {
        String output = text;
        List<Map.Entry<String, String>> dictionary = "en".equals(dst) ? VI_TO_EN_PHRASES : EN_TO_VI_PHRASES;
        for (Map.Entry<String, String> entry : dictionary) {
            output = replaceCaseInsensitive(output, entry.getKey(), entry.getValue());
        }
        if ("en".equals(dst)) {
            // Preserve readable venue proper nouns by stripping Vietnamese tone marks only on leftover diacritic words
            // while keeping glossary-translated parts crisp.
            output = normalizeRemainingVietnameseWords(output);
        }
        return output;
    }

    private String tryExternalTranslate(String text, String src, String dst) {
        if (translatorEndpoint.isBlank()) {
            return null;
        }
        try {
            Map<String, Object> body = new HashMap<>();
            body.put("q", text);
            body.put("source", src);
            body.put("target", dst);
            body.put("format", "text");
            if (!translatorApiKey.isBlank()) {
                body.put("api_key", translatorApiKey);
            }
            HttpRequest request = HttpRequest.newBuilder()
                    .uri(URI.create(translatorEndpoint))
                    .timeout(Duration.ofSeconds(4))
                    .header("Content-Type", "application/json")
                    .POST(HttpRequest.BodyPublishers.ofString(objectMapper.writeValueAsString(body), StandardCharsets.UTF_8))
                    .build();
            HttpResponse<String> resp = httpClient.send(request, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
            if (resp.statusCode() >= 200 && resp.statusCode() < 300) {
                JsonNode node = objectMapper.readTree(resp.body());
                String translated = node.path("translatedText").asText("");
                if (!translated.isBlank()) {
                    return translated.trim();
                }
            }
        } catch (Exception ex) {
            log.debug("External translator skipped ({}): {}", translatorEndpoint, ex.getMessage());
        }
        return null;
    }

    private static String replaceCaseInsensitive(String input, String target, String replacement) {
        String lowerInput = input.toLowerCase(Locale.ROOT);
        String lowerTarget = target.toLowerCase(Locale.ROOT);
        int idx = lowerInput.indexOf(lowerTarget);
        if (idx < 0) return input;
        StringBuilder sb = new StringBuilder(input.length() + 16);
        int cursor = 0;
        while (idx >= 0) {
            int end = idx + target.length();
            boolean validStart = idx == 0 || !Character.isLetterOrDigit(input.charAt(idx - 1));
            boolean validEnd = end >= input.length()
                    || Character.isWhitespace(target.charAt(target.length() - 1))
                    || !Character.isLetterOrDigit(input.charAt(end));

            if (validStart && validEnd) {
                sb.append(input, cursor, idx);
                boolean capFirst = idx < input.length() && Character.isUpperCase(input.charAt(idx));
                if (capFirst && !replacement.isEmpty() && Character.isLowerCase(replacement.charAt(0))) {
                    sb.append(Character.toUpperCase(replacement.charAt(0))).append(replacement.substring(1));
                } else {
                    sb.append(replacement);
                }
                cursor = end;
                idx = lowerInput.indexOf(lowerTarget, cursor);
            } else {
                idx = lowerInput.indexOf(lowerTarget, idx + 1);
            }
        }
        if (cursor == 0) return input;
        sb.append(input.substring(cursor));
        return sb.toString();
    }

    private static String normalizeRemainingVietnameseWords(String input) {
        String decomposed = Normalizer.normalize(input, Normalizer.Form.NFD);
        String stripped = decomposed.replaceAll("\\p{InCombiningDiacriticalMarks}+", "")
                .replace('đ', 'd')
                .replace('Đ', 'D');
        return stripped.replaceAll("\\s{2,}", " ").trim();
    }

    private String readRedis(String key) {
        if (redisTemplate == null) return null;
        try {
            return redisTemplate.opsForValue().get(key);
        } catch (Exception ex) {
            return null;
        }
    }

    private void writeRedis(String key, String value) {
        if (redisTemplate == null || value == null) return;
        try {
            redisTemplate.opsForValue().set(key, value, CACHE_TTL);
        } catch (Exception ignored) {
        }
    }

    private static String sha256Short(String text) {
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            byte[] digest = md.digest(text.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(digest, 0, 12);
        } catch (Exception ex) {
            return Integer.toHexString(text.hashCode());
        }
    }
}

