package com.yieldengine.service;

import com.yieldengine.exception.OtpDeliveryException;
import com.yieldengine.i18n.Messages;
import jakarta.mail.MessagingException;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.ClassPathResource;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.mail.javamail.MimeMessageHelper;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;

import java.nio.charset.StandardCharsets;
import java.util.Locale;

/** SMTP transport shared by contact, registration and password-reset email OTPs. */
@Service
public class SmtpOtpEmailSender implements OtpEmailSender {
    private final JavaMailSender mail;
    private final String sender;
    private final boolean available;
    private final OtpEmailTemplateRenderer templates;

    public SmtpOtpEmailSender(
            @Autowired(required = false) JavaMailSender mail,
            @Value("${spring.mail.sender:${spring.mail.username:}}") String sender,
            @Value("${spring.mail.password:}") String password,
            @Value("${spring.mail.smtp.allow-anonymous:false}") boolean anonymous,
            OtpEmailTemplateRenderer templates) {
        this.mail = mail;
        this.sender = sender == null ? "" : sender.strip();
        this.available = mail != null && (anonymous
                || (StringUtils.hasText(this.sender) && StringUtils.hasText(password)));
        this.templates = templates;
    }

    @Override
    public boolean available() {
        return available;
    }

    @Override
    public void send(String target, String otp, String purpose) throws MessagingException {
        if (!available()) throw new OtpDeliveryException();
        Locale locale = Messages.currentLocale();
        var message = mail.createMimeMessage();
        var helper = new MimeMessageHelper(message, true, StandardCharsets.UTF_8.name());
        if (!sender.isBlank()) helper.setFrom(sender);
        helper.setTo(target);
        helper.setSubject(templates.renderSubject(purpose, locale));
        helper.setText(templates.renderPlainText(purpose, otp, locale),
                templates.renderHtml(purpose, otp, target, locale));
        helper.addInline("arenapulseBrand",
                new ClassPathResource(OtpEmailTemplateRenderer.BRAND_LOGO_RESOURCE), "image/png");
        mail.send(message);
    }
}
