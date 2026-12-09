package com.yieldengine.exception;

public class TokenExpiredException extends AppException {
    public TokenExpiredException(String message) {
        super(ErrorCode.TOKEN_EXPIRED, message);
    }
}
