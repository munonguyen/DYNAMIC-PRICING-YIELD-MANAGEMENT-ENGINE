package com.yieldengine.service;

import com.yieldengine.exception.OtpDeliveryException;
import com.yieldengine.i18n.Messages;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.stereotype.Service;

/** Coordinates channel delivery without owning SMTP or SMS HTTP transport details. */
@Service
public class ContactOtpDeliveryService {
    private final OtpEmailSender email;
    private final OtpSmsSender sms;

    @Autowired
    public ContactOtpDeliveryService(OtpEmailSender email, ObjectProvider<OtpSmsSender> sms) {
        this.email = email;
        this.sms = sms.getIfAvailable();
    }

    /** Compatibility for existing standalone SMTP tests; removed Twilio arguments are ignored. */
    @Deprecated(forRemoval = true)
    public ContactOtpDeliveryService(JavaMailSender mail, String sender, String password, boolean anonymous,
                                     String unusedAccountSid, String unusedAuthToken,
                                     String unusedFrom, String unusedMessagingServiceSid) {
        this(new SmtpOtpEmailSender(mail, sender, password, anonymous, new OtpEmailTemplateRenderer()), null);
    }

    public boolean available(String channel) {
        return switch (channel == null ? "" : channel) {
            case "EMAIL" -> email != null && email.available();
            case "PHONE" -> sms != null && sms.available();
            default -> false;
        };
    }

    public void send(String channel, String target, String otp) {
        send(channel, target, otp, null);
    }

    public void send(String channel, String target, String otp, String purpose) {
        if (!available(channel)) throw new OtpDeliveryException();
        try {
            if ("EMAIL".equals(channel)) {
                email.send(target, otp, purpose);
            } else {
                String key = "PASSWORD_RESET".equals(purpose)
                        ? "password_reset.otp_body" : "otp.delivery.body";
                sms.send(target, Messages.get(key, otp));
            }
        } catch (InterruptedException exception) {
            Thread.currentThread().interrupt();
            throw new OtpDeliveryException();
        } catch (Exception exception) {
            // Never expose OTPs, recipient data, credentials or provider response bodies.
            throw new OtpDeliveryException();
        }
    }
}
