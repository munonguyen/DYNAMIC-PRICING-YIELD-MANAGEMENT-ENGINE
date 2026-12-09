package com.yieldengine.exception;

public class SlotUnavailableException extends AppException {
    public SlotUnavailableException(String message) {
        super(ErrorCode.SLOT_UNAVAILABLE, message);
    }
}
