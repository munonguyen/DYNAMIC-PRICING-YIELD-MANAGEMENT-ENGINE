package com.yieldengine.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.yieldengine.exception.OtpDeliveryException;
import jakarta.mail.internet.MimeMessage;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.mail.javamail.MimeMessageHelper;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.Base64;

@Service
public class ContactOtpDeliveryService {
    private final JavaMailSender mail;
    private final String sender;
    private final boolean emailAvailable;
    private final String accountSid;
    private final String authToken;
    private final String from;
    private final String messagingServiceSid;
    private final HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(3)).build();
    private final ObjectMapper json = new ObjectMapper();

    public ContactOtpDeliveryService(
            @Autowired(required = false) JavaMailSender mail,
            @Value("${spring.mail.sender:${spring.mail.username:}}") String sender,
            @Value("${spring.mail.password:}") String password,
            @Value("${spring.mail.smtp.allow-anonymous:false}") boolean anonymous,
            @Value("${account.verification.sms.account-sid:}") String accountSid,
            @Value("${account.verification.sms.auth-token:}") String authToken,
            @Value("${account.verification.sms.from:}") String from,
            @Value("${account.verification.sms.messaging-service-sid:}") String messagingServiceSid) {
        this.mail = mail;
        this.sender = sender == null ? "" : sender.strip();
        this.emailAvailable = mail != null && (anonymous || (StringUtils.hasText(sender) && StringUtils.hasText(password)));
        this.accountSid = accountSid;
        this.authToken = authToken;
        this.from = from;
        this.messagingServiceSid = messagingServiceSid;
    }

    public boolean available(String channel) {
        if ("EMAIL".equals(channel)) return emailAvailable;
        return "PHONE".equals(channel) && accountSid != null && accountSid.matches("AC[0-9a-fA-F]{32}")
                && StringUtils.hasText(authToken) && (StringUtils.hasText(from) || StringUtils.hasText(messagingServiceSid));
    }

    public void send(String channel, String target, String otp) {
        if (!available(channel)) throw new OtpDeliveryException();
        try {
            String body = "ArenaPulse: Ma xac thuc cua ban la " + otp
                    + ". Het han sau 5 phut. Khong chia se ma nay voi bat ky ai.";
            if ("EMAIL".equals(channel)) {
                MimeMessage message = mail.createMimeMessage();
                MimeMessageHelper helper = new MimeMessageHelper(message, false, StandardCharsets.UTF_8.name());
                if (!sender.isBlank()) helper.setFrom(sender);
                helper.setTo(target);
                helper.setSubject("[ArenaPulse] Mã xác thực thông tin liên hệ");
                helper.setText(body, false);
                mail.send(message);
            } else {
                String form = "To=" + encode(target) + "&Body=" + encode(body)
                        + (StringUtils.hasText(messagingServiceSid)
                        ? "&MessagingServiceSid=" + encode(messagingServiceSid) : "&From=" + encode(from));
                String authorization = Base64.getEncoder().encodeToString((accountSid + ":" + authToken).getBytes(StandardCharsets.UTF_8));
                HttpRequest request = HttpRequest.newBuilder(URI.create("https://api.twilio.com/2010-04-01/Accounts/" + accountSid + "/Messages.json"))
                        .timeout(Duration.ofSeconds(10))
                        .header("Authorization", "Basic " + authorization)
                        .header("Content-Type", "application/x-www-form-urlencoded")
                        .POST(HttpRequest.BodyPublishers.ofString(form)).build();
                var response = http.send(request, HttpResponse.BodyHandlers.ofString());
                if (response.statusCode() != 201 || !json.readTree(response.body()).path("error_code").isNull()) {
                    throw new OtpDeliveryException();
                }
            }
        } catch (InterruptedException exception) {
            Thread.currentThread().interrupt();
            throw new OtpDeliveryException();
        } catch (Exception exception) {
            // Never log OTPs, provider credentials, phone numbers, or provider response bodies.
            throw new OtpDeliveryException();
        }
    }

    private static String encode(String text) { return URLEncoder.encode(text, StandardCharsets.UTF_8); }
}
