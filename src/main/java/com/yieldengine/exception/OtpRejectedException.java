package com.yieldengine.exception;

/** Verification transactions commit failed-attempt counters instead of rolling them back. */
public class OtpRejectedException extends IllegalArgumentException {
    public OtpRejectedException(String message) { super(message); }
}
