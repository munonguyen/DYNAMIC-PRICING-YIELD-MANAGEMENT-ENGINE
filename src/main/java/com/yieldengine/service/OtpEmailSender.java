package com.yieldengine.service;

import jakarta.mail.MessagingException;

/** Email delivery capability; availability is configuration readiness, not delivery proof. */
public interface OtpEmailSender {
    boolean available();
    void send(String target, String otp, String purpose) throws MessagingException;
}
