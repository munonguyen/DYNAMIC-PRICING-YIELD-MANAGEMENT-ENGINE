package com.yieldengine.service;

import com.icegreen.greenmail.util.GreenMail;
import com.icegreen.greenmail.util.ServerSetup;
import com.yieldengine.exception.OtpDeliveryException;
import org.junit.jupiter.api.Test;
import org.springframework.mail.javamail.JavaMailSenderImpl;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import static org.junit.jupiter.api.Assertions.*;

class ContactOtpDeliveryServiceTest {
    @Test
    void brevoSelectionDoesNotCreateAnAmbiguousSmsDependency() {
        new ApplicationContextRunner().withUserConfiguration(ContactOtpDeliveryService.class, SpeedSmsOtpSender.class,
                        BrevoSmsOtpSender.class, SmtpOtpEmailSender.class, OtpEmailTemplateRenderer.class)
                .withBean(com.yieldengine.config.BrevoSmsProperties.class, () -> new com.yieldengine.config.BrevoSmsProperties("", "", false))
                .withBean(com.fasterxml.jackson.databind.ObjectMapper.class, com.fasterxml.jackson.databind.ObjectMapper::new)
                .withPropertyValues("account.verification.sms.provider=BREVO")
                .run(context -> {
                    assertNull(context.getStartupFailure());
                    assertNotNull(context.getBean(ContactOtpDeliveryService.class));
                    assertFalse(context.getBean(ContactOtpDeliveryService.class).available("PHONE"));
                });
    }

    @Test
    void springWiresSpeedSmsAndExposesPhoneReadinessWithoutTwilio() {
        new ApplicationContextRunner().withUserConfiguration(ContactOtpDeliveryService.class, SpeedSmsOtpSender.class,
                        SmtpOtpEmailSender.class, OtpEmailTemplateRenderer.class)
                .withPropertyValues("account.verification.sms.provider=SPEEDSMS",
                        "account.verification.sms.speedsms.access-token=fixture-token",
                        "account.verification.sms.speedsms.enabled=true")
                .run(context -> {
                    assertNull(context.getStartupFailure());
                    assertTrue(context.getBean(ContactOtpDeliveryService.class).available("PHONE"));
                    assertFalse(context.getBean(ContactOtpDeliveryService.class).available("EMAIL"));
                });
    }

    @Test
    void explicitProviderDoesNotSilentlySwitchToAnotherConfiguredService() {
        for (String provider : java.util.List.of("TWILIO", "INVALID", "BREVO")) {
            assertFalse(new ContactOtpDeliveryService(null,
                    new SpeedSmsOtpSender("fixture-token",2,"",true,provider)).available("PHONE"));
        }
        assertFalse(new ContactOtpDeliveryService(null,new SpeedSmsOtpSender("",2,"",true,"SPEEDSMS")).available("PHONE"));
        assertFalse(new ContactOtpDeliveryService(null,new SpeedSmsOtpSender("fixture-token",3,"",true,"AUTO")).available("PHONE"));
    }

    @Test
    void sendsOtpThroughLocalSmtpWithTheProductionMailCompositionPath() throws Exception {
        GreenMail smtp = new GreenMail(new ServerSetup(0, "127.0.0.1", ServerSetup.PROTOCOL_SMTP));
        smtp.start();
        try {
            var mail = new JavaMailSenderImpl();
            mail.setHost("127.0.0.1");
            mail.setPort(smtp.getSmtp().getPort());
            var service = new ContactOtpDeliveryService(mail, "noreply@example.test", "", true, "", "", "", "");
            assertTrue(service.available("EMAIL"));
            service.send("EMAIL", "recipient@example.test", "123456");
            assertTrue(smtp.waitForIncomingEmail(2000, 1));
            assertTrue(smtp.getReceivedMessages()[0].getSubject().contains("ArenaPulse"));
            assertTrue(emailText(smtp.getReceivedMessages()[0]).contains("123456"));
        } finally { smtp.stop(); }
    }

    @Test
    void missingMailAndSmsCredentialsFailClosedWithoutASandboxFallback() {
        var service = new ContactOtpDeliveryService(null, "", "", false, "", "", "", "");
        assertFalse(service.available("EMAIL"));
        assertFalse(service.available("PHONE"));
        assertThrows(OtpDeliveryException.class, () -> service.send("EMAIL", "test@example.test", "123456"));
        assertThrows(OtpDeliveryException.class, () -> service.send("PHONE", "+14155552671", "123456"));
    }
    @Test
    void tokenWithoutExplicitActivationDoesNotExposePhoneOtpReadiness() {
        new ApplicationContextRunner().withUserConfiguration(ContactOtpDeliveryService.class, SpeedSmsOtpSender.class,
                        SmtpOtpEmailSender.class, OtpEmailTemplateRenderer.class)
                .withPropertyValues("account.verification.sms.provider=SPEEDSMS",
                        "account.verification.sms.speedsms.access-token=fixture-token")
                .run(context -> {
                    assertNull(context.getStartupFailure());
                    var delivery = context.getBean(ContactOtpDeliveryService.class);
                    assertFalse(delivery.available("PHONE"));
                    assertThrows(OtpDeliveryException.class,
                            () -> delivery.send("PHONE", "+84912345678", "123456"));
                });
    }

    private static String emailText(jakarta.mail.Part part) throws Exception {
        if (part.isMimeType("text/*")) return (String) part.getContent();
        if (part.getContent() instanceof jakarta.mail.Multipart multipart) {
            StringBuilder text = new StringBuilder();
            for (int i = 0; i < multipart.getCount(); i++) text.append(emailText(multipart.getBodyPart(i)));
            return text.toString();
        }
        return "";
    }

}
