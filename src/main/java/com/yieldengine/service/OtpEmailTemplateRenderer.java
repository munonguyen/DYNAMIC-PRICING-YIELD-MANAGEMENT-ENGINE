package com.yieldengine.service;

import com.yieldengine.i18n.Messages;
import org.springframework.core.io.ClassPathResource;
import org.springframework.stereotype.Component;
import org.springframework.web.util.HtmlUtils;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.Locale;
import java.util.Map;

/**
 * Renders branded HTML and plain-text OTP verification emails (contact verification,
 * registration activation, and password reset) using the externalized email template.
 */
@Component
public class OtpEmailTemplateRenderer {

    public static final String BRAND_LOGO_RESOURCE = "brand/arenapulse-logo-light.png";
    private static final String TEMPLATE_PATH = "templates/email/otp-verification.html";

    private final String cachedTemplate;

    public OtpEmailTemplateRenderer() {
        this.cachedTemplate = loadTemplate(TEMPLATE_PATH);
    }

    public String renderSubject(String purpose) {
        return renderSubject(purpose, Messages.currentLocale());
    }

    public String renderSubject(String purpose, Locale locale) {
        Locale effectiveLocale = Messages.normalizeLocale(locale);
        return switch (normalizePurpose(purpose)) {
            case PASSWORD_RESET -> Messages.getForLocale(effectiveLocale, "password_reset.otp_subject");
            case REGISTRATION -> Messages.getForLocale(effectiveLocale, "email.otp.registration.subject");
            case CONTACT -> Messages.getForLocale(effectiveLocale, "otp.delivery.email_subject");
        };
    }

    public String renderPlainText(String purpose, String otp) {
        return renderPlainText(purpose, otp, Messages.currentLocale());
    }

    public String renderPlainText(String purpose, String otp, Locale locale) {
        Locale effectiveLocale = Messages.normalizeLocale(locale);
        String key = switch (normalizePurpose(purpose)) {
            case PASSWORD_RESET -> "password_reset.otp_body";
            case REGISTRATION, CONTACT -> "otp.delivery.body";
        };
        return Messages.getForLocale(effectiveLocale, key, otp);
    }

    public String renderHtml(String purpose, String otp, String targetEmail) {
        return renderHtml(purpose, otp, targetEmail, Messages.currentLocale());
    }

    public String renderHtml(String purpose, String otp, String targetEmail, Locale locale) {
        Locale effectiveLocale = Messages.normalizeLocale(locale);
        PurposeKind kind = normalizePurpose(purpose);
        String prefix = switch (kind) {
            case PASSWORD_RESET -> "email.otp.password_reset.";
            case REGISTRATION -> "email.otp.registration.";
            case CONTACT -> "email.otp.contact.";
        };

        Map<String, String> values = Map.ofEntries(
                Map.entry("language", effectiveLocale.getLanguage()),
                Map.entry("preheader", escape(Messages.getForLocale(effectiveLocale, prefix + "preheader", otp))),
                Map.entry("categoryBadge", escape(Messages.getForLocale(effectiveLocale, prefix + "badge"))),
                Map.entry("heading", escape(Messages.getForLocale(effectiveLocale, prefix + "heading"))),
                Map.entry("lead", escape(Messages.getForLocale(effectiveLocale, prefix + "lead"))),
                Map.entry("codeLabel", escape(Messages.getForLocale(effectiveLocale, "email.otp.code_label"))),
                Map.entry("otpCode", escape(otp)),
                Map.entry("expiryBadge", escape(Messages.getForLocale(effectiveLocale, "email.otp.expiry_badge"))),
                Map.entry("targetLabel", escape(Messages.getForLocale(effectiveLocale, "email.otp.target_label"))),
                Map.entry("targetEmail", escape(targetEmail)),
                Map.entry("securityNote", escape(Messages.getForLocale(effectiveLocale, prefix + "security_note"))),
                Map.entry("footerNote", escape(Messages.getForLocale(effectiveLocale, "email.otp.footer_note")))
        );

        String rendered = cachedTemplate;
        for (Map.Entry<String, String> entry : values.entrySet()) {
            rendered = rendered.replace("{{" + entry.getKey() + "}}", entry.getValue());
        }
        return rendered;
    }

    private enum PurposeKind {
        CONTACT,
        REGISTRATION,
        PASSWORD_RESET
    }

    private static PurposeKind normalizePurpose(String purpose) {
        if (purpose == null) return PurposeKind.CONTACT;
        String upper = purpose.strip().toUpperCase(Locale.ROOT);
        if ("PASSWORD_RESET".equals(upper)) return PurposeKind.PASSWORD_RESET;
        if ("REGISTRATION".equals(upper) || "REGISTRATION_EMAIL".equals(upper)) return PurposeKind.REGISTRATION;
        return PurposeKind.CONTACT;
    }

    private static String escape(String raw) {
        return raw == null ? "" : HtmlUtils.htmlEscape(raw, StandardCharsets.UTF_8.name());
    }

    private static String loadTemplate(String path) {
        try {
            ClassPathResource resource = new ClassPathResource(path);
            try (var stream = resource.getInputStream()) {
                return new String(stream.readAllBytes(), StandardCharsets.UTF_8);
            }
        } catch (IOException ex) {
            throw new IllegalStateException("Unable to load email template: " + path, ex);
        }
    }
}

