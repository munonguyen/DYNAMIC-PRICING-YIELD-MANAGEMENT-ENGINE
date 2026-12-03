package com.yieldengine.service;

import com.icegreen.greenmail.util.GreenMail;
import com.icegreen.greenmail.util.ServerSetup;
import jakarta.mail.Multipart;
import jakarta.mail.Part;
import jakarta.mail.internet.MimeMessage;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.core.io.ClassPathResource;
import org.springframework.mail.javamail.JavaMailSenderImpl;
import org.springframework.mail.javamail.MimeMessageHelper;

import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

import static org.junit.jupiter.api.Assertions.*;

@DisplayName("OTP Branded HTML Email Renderer")
class OtpEmailTemplateRendererTest {

    private final OtpEmailTemplateRenderer renderer = new OtpEmailTemplateRenderer();

    @Test
    @DisplayName("Renders localized Vietnamese and English templates for contact, registration, and password reset")
    void rendersLocalizedPurposeSpecificHtmlAndSubjects() {
        Locale vi = Locale.forLanguageTag("vi");
        Locale en = Locale.ENGLISH;

        String regSubjectVi = renderer.renderSubject("REGISTRATION_EMAIL", vi);
        String regHtmlVi = renderer.renderHtml("REGISTRATION_EMAIL", "412280", "player@arenapulse.online", vi);
        assertEquals("[ArenaPulse] Xác thực email kích hoạt tài khoản", regSubjectVi);
        assertTrue(regHtmlVi.contains("412280"));
        assertTrue(regHtmlVi.contains("Kích hoạt tài khoản"));
        assertTrue(regHtmlVi.contains("cid:arenapulseBrand"));
        assertTrue(regHtmlVi.contains("player@arenapulse.online"));

        String resetSubjectEn = renderer.renderSubject("PASSWORD_RESET", en);
        String resetHtmlEn = renderer.renderHtml("PASSWORD_RESET", "987654", "owner@arenapulse.online", en);
        assertEquals("[ArenaPulse] Password reset code", resetSubjectEn);
        assertTrue(resetHtmlEn.contains("987654"));
        assertTrue(resetHtmlEn.contains("Password reset request"));
        assertTrue(resetHtmlEn.contains("ignore this email"));

        String contactHtmlEn = renderer.renderHtml(null, "112233", "user@arenapulse.online", en);
        assertTrue(contactHtmlEn.contains("Confirm your email address"));
        assertTrue(contactHtmlEn.contains("112233"));
    }

    @Test
    @DisplayName("Escapes dynamic recipient email addresses to prevent HTML injection")
    void escapesHtmlCharactersInRecipientTarget() {
        String html = renderer.renderHtml("CONTACT", "123456", "<script>alert(1)</script>@example.test", Locale.ENGLISH);
        assertFalse(html.contains("<script>"));
        assertTrue(html.contains("&lt;script&gt;alert(1)&lt;/script&gt;@example.test"));
    }

    @Test
    @DisplayName("Composes valid multipart/alternative + inline brand logo MIME message through SMTP")
    void composesMultipartHtmlEmailWithInlineLogo() throws Exception {
        GreenMail smtp = new GreenMail(new ServerSetup(0, "127.0.0.1", ServerSetup.PROTOCOL_SMTP));
        smtp.start();
        try {
            JavaMailSenderImpl sender = new JavaMailSenderImpl();
            sender.setHost("127.0.0.1");
            sender.setPort(smtp.getSmtp().getPort());

            MimeMessage mime = sender.createMimeMessage();
            MimeMessageHelper helper = new MimeMessageHelper(mime, true, StandardCharsets.UTF_8.name());
            helper.setFrom("notifications@arenapulse.online");
            helper.setTo("player@example.test");
            helper.setSubject(renderer.renderSubject("REGISTRATION_EMAIL", Locale.forLanguageTag("vi")));
            helper.setText(
                    renderer.renderPlainText("REGISTRATION_EMAIL", "412280", Locale.forLanguageTag("vi")),
                    renderer.renderHtml("REGISTRATION_EMAIL", "412280", "player@example.test", Locale.forLanguageTag("vi"))
            );
            helper.addInline("arenapulseBrand", new ClassPathResource(OtpEmailTemplateRenderer.BRAND_LOGO_RESOURCE), "image/png");
            sender.send(mime);

            assertTrue(smtp.waitForIncomingEmail(2000, 1));
            MimeMessage received = smtp.getReceivedMessages()[0];
            List<Part> parts = collectParts(received);
            assertTrue(parts.stream().anyMatch(part -> isMimeType(part, "text/plain")));
            assertTrue(parts.stream().anyMatch(part -> isMimeType(part, "text/html")));
            assertTrue(parts.stream().anyMatch(part -> hasContentId(part, "arenapulseBrand")));
        } finally {
            smtp.stop();
        }
    }

    private static List<Part> collectParts(Part part) throws Exception {
        List<Part> parts = new ArrayList<>();
        parts.add(part);
        if (part.getContent() instanceof Multipart multipart) {
            for (int i = 0; i < multipart.getCount(); i++) {
                parts.addAll(collectParts(multipart.getBodyPart(i)));
            }
        }
        return parts;
    }

    private static boolean isMimeType(Part part, String mime) {
        try {
            return part.isMimeType(mime);
        } catch (Exception e) {
            throw new AssertionError(e);
        }
    }

    private static boolean hasContentId(Part part, String cid) {
        try {
            String[] values = part.getHeader("Content-ID");
            return values != null && List.of(values).contains("<" + cid + ">");
        } catch (Exception e) {
            throw new AssertionError(e);
        }
    }
}

