package com.yieldengine.exception;

public class TokenAlreadyConsumedException extends AppException {
    public TokenAlreadyConsumedException(String message) {
        super(ErrorCode.TOKEN_ALREADY_CONSUMED, message);
    }
}
