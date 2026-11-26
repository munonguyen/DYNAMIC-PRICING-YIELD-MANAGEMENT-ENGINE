package com.yieldengine.utils;

import com.google.i18n.phonenumbers.NumberParseException;
import com.google.i18n.phonenumbers.PhoneNumberUtil;
import java.text.Normalizer;
import java.util.Locale;
import java.util.regex.Pattern;

public final class ContactDetailsValidator {
    private static final PhoneNumberUtil PHONES = PhoneNumberUtil.getInstance();
    private static final Pattern NAME_PART = Pattern.compile("\\p{L}[\\p{L}\\p{M}]*(?:['’.-]\\p{L}[\\p{L}\\p{M}]*)*");
    private static final Pattern EMAIL = Pattern.compile("^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$");
    private ContactDetailsValidator() { }

    public static String fullName(String raw) {
        String value = Normalizer.normalize(raw == null ? "" : raw, Normalizer.Form.NFC)
                .replaceAll("(?U)\\s+", " ").strip();
        String[] parts = value.split(" ");
        if (value.length() > 150 || parts.length < 2
                || java.util.Arrays.stream(parts).anyMatch(part -> !NAME_PART.matcher(part).matches())) {
            throw new IllegalArgumentException("Vui lòng nhập đầy đủ họ và tên như trên giấy tờ (ít nhất 2 từ, không chứa số hoặc ký tự đặc biệt).");
        }
        return value;
    }

    public static String email(String raw) {
        String value = raw == null ? "" : raw.strip().toLowerCase(Locale.ROOT);
        if (value.length() > 160 || !EMAIL.matcher(value).matches()) {
            throw new IllegalArgumentException("Vui lòng nhập địa chỉ email hợp lệ.");
        }
        return value;
    }

    public static String phone(String raw, String country) {
        String value = raw == null ? "" : raw.strip();
        if (value.length() > 40 || !value.matches("\\+?[0-9(). \\-]+")) {
            throw new IllegalArgumentException("Số điện thoại không đúng định dạng quốc tế.");
        }
        try {
            String region = country == null || country.isBlank() ? "VN" : country.toUpperCase(Locale.ROOT);
            var parsed = PHONES.parse(value, region);
            if (!PHONES.isValidNumber(parsed) || parsed.hasExtension()
                    || (!value.startsWith("+") && !PHONES.isValidNumberForRegion(parsed, region))) {
                throw new IllegalArgumentException("Số điện thoại không hợp lệ theo quốc gia đã chọn.");
            }
            return PHONES.format(parsed, PhoneNumberUtil.PhoneNumberFormat.E164);
        } catch (NumberParseException exception) {
            throw new IllegalArgumentException("Số điện thoại không hợp lệ theo quốc gia đã chọn.");
        }
    }
}
