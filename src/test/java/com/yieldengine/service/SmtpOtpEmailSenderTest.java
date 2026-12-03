package com.yieldengine.service;

import com.yieldengine.exception.OtpDeliveryException;
import jakarta.mail.Multipart;
import jakarta.mail.Part;
import jakarta.mail.Session;
import jakarta.mail.internet.MimeMessage;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.context.i18n.LocaleContextHolder;
import org.springframework.mail.javamail.JavaMailSender;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Properties;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class SmtpOtpEmailSenderTest {
    @AfterEach
    void clearLocaleAndInterrupt() {
        LocaleContextHolder.resetLocaleContext();
        Thread.interrupted();
    }

    @ParameterizedTest
    @CsvSource({
            "CONTACT,vi,Mã xác thực thông tin liên hệ",
            "REGISTRATION,vi,Xác thực email kích hoạt tài khoản",
            "REGISTRATION_EMAIL,en,Activate your account",
            "PASSWORD_RESET,vi,Mã đặt lại mật khẩu",
            "CONTACT,en,Contact verification code",
            "PASSWORD_RESET,en,Password reset code"
    })
    void composesUtf8AlternativeBodiesAndInlineBrandForEachPurpose(String purpose, String language,
                                                                 String subjectFragment) throws Exception {
        LocaleContextHolder.setLocale(Locale.forLanguageTag(language));
        JavaMailSender mail = mock(JavaMailSender.class);
        MimeMessage message = new MimeMessage(Session.getInstance(new Properties()));
        when(mail.createMimeMessage()).thenReturn(message);
        var sender = new SmtpOtpEmailSender(mail, "noreply@example.test", "fixture-password", false,
                new OtpEmailTemplateRenderer());

        sender.send("recipient@example.test", "123456", purpose);
        message.saveChanges();

        verify(mail).send(message);
        assertTrue(message.isMimeType("multipart/*"));
        assertTrue(message.getSubject().contains(subjectFragment));
        assertEquals("noreply@example.test", message.getFrom()[0].toString());
        assertEquals("recipient@example.test", message.getAllRecipients()[0].toString());
        List<Part> leaves = leaves(message);
        Part plain = leaves.stream().filter(p -> is(p, "text/plain")).findFirst().orElseThrow();
        Part html = leaves.stream().filter(p -> is(p, "text/html")).findFirst().orElseThrow();
        Part logo = leaves.stream().filter(p -> is(p, "image/png")).findFirst().orElseThrow();
        assertTrue(((String) plain.getContent()).contains("123456"));
        String rendered = (String) html.getContent();
        assertTrue(rendered.contains("123456"));
        assertTrue(rendered.contains("recipient@example.test"));
        assertTrue(rendered.contains("cid:arenapulseBrand"));
        assertTrue(rendered.contains("lang=\"" + language + "\""));
        assertFalse(rendered.contains("{{"));
        assertTrue(html.getContentType().toUpperCase(Locale.ROOT).contains("UTF-8"));
        assertEquals("<arenapulseBrand>", logo.getHeader("Content-ID")[0]);
        assertEquals(Part.INLINE, logo.getDisposition());
        try (var stream = logo.getInputStream()) {
            assertTrue(stream.readAllBytes().length > 100);
        }
    }

    @Test
    void missingMailConfigurationFailsBeforeCreatingAMessage() {
        JavaMailSender mail = mock(JavaMailSender.class);
        var sender = new SmtpOtpEmailSender(mail, "noreply@example.test", "", false,
                new OtpEmailTemplateRenderer());
        assertFalse(sender.available());
        assertThrows(OtpDeliveryException.class,
                () -> sender.send("recipient@example.test", "123456", "CONTACT"));
        verifyNoInteractions(mail);
    }

    @Test
    void facadeSanitizesTransportFailuresAndNeverFallsBackToSms() throws Exception {
        OtpEmailSender email = mock(OtpEmailSender.class);
        OtpSmsSender sms = mock(OtpSmsSender.class);
        when(email.available()).thenReturn(true);
        doThrow(new jakarta.mail.MessagingException("fixture-secret recipient@example.test 123456"))
                .when(email).send("recipient@example.test", "123456", "REGISTRATION");
        var facade = new ContactOtpDeliveryService(email, sms);
        var error = assertThrows(OtpDeliveryException.class,
                () -> facade.send("EMAIL", "recipient@example.test", "123456", "REGISTRATION"));
        assertNull(error.getCause());
        assertFalse(error.toString().contains("fixture-secret"));
        assertFalse(error.toString().contains("recipient@example.test"));
        assertFalse(error.toString().contains("123456"));
        verifyNoInteractions(sms);
    }

    @Test
    void facadePreservesInterruptAndDoesNotRetrySms() throws Exception {
        OtpEmailSender email = mock(OtpEmailSender.class);
        OtpSmsSender sms = mock(OtpSmsSender.class);
        when(sms.available()).thenReturn(true);
        doThrow(new InterruptedException("fixture-interrupt")).when(sms).send(anyString(), anyString());
        var facade = new ContactOtpDeliveryService(email, sms);
        assertThrows(OtpDeliveryException.class,
                () -> facade.send("PHONE", "+84912345678", "123456"));
        assertTrue(Thread.currentThread().isInterrupted());
        verify(sms, times(1)).send(anyString(), anyString());
        verifyNoInteractions(email);
    }

    private static boolean is(Part part, String mimeType) {
        try { return part.isMimeType(mimeType); }
        catch (jakarta.mail.MessagingException error) { throw new AssertionError(error); }
    }

    private static List<Part> leaves(Part part) throws Exception {
        if (part.isMimeType("multipart/*")) {
            Multipart multipart = (Multipart) part.getContent();
            List<Part> result = new ArrayList<>();
            for (int i = 0; i < multipart.getCount(); i++) result.addAll(leaves(multipart.getBodyPart(i)));
            return result;
        }
        return List.of(part);
    }
}
