package com.yieldengine.exception;

/** Keep the request for rate limiting even when the external delivery provider fails. */
public class OtpDeliveryException extends AppException {
    public OtpDeliveryException() {
        super(ErrorCode.OTP_DELIVERY_FAILED);
    }
}
