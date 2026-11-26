package com.yieldengine.exception;

import org.springframework.http.HttpStatus;

/** Keep the request for rate limiting even when the external delivery provider fails. */
public class OtpDeliveryException extends AppException {
    public OtpDeliveryException() {
        super("OTP_DELIVERY_FAILED", "Chưa gửi được mã OTP. Vui lòng thử lại sau hoặc chọn kênh xác thực khác.", HttpStatus.BAD_GATEWAY);
    }
}
