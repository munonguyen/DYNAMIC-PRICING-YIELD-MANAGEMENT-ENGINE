package com.yieldengine.exception;

import com.yieldengine.i18n.Messages;
import org.springframework.http.HttpStatus;

/** Keep the request for rate limiting even when the external delivery provider fails. */
public class OtpDeliveryException extends AppException {
    public OtpDeliveryException() {
        super("OTP_DELIVERY_FAILED", Messages.get("otp.delivery_failed"), HttpStatus.BAD_GATEWAY);
    }
}
