package com.yieldengine.service;

import com.icegreen.greenmail.util.GreenMail;
import com.icegreen.greenmail.util.ServerSetup;
import com.yieldengine.exception.OtpDeliveryException;
import org.junit.jupiter.api.Test;
import org.springframework.mail.javamail.JavaMailSenderImpl;
import static org.junit.jupiter.api.Assertions.*;

class ContactOtpDeliveryServiceTest {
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
            assertTrue(smtp.getReceivedMessages()[0].getContent().toString().contains("123456"));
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
}
