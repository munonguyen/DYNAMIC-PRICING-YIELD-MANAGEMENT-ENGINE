package com.yieldengine.enums;

import java.util.Locale;

/** MANUAL remains a legacy alias for counter PIN presentation, not a PIN bypass. */
public enum CheckinMode {
    QR_STAFF, PIN_COUNTER, QR_AND_PIN, MANUAL;

    public static CheckinMode resolve(String mode) {
        return mode == null || mode.isBlank() ? QR_STAFF : valueOf(mode.trim().toUpperCase(Locale.ROOT));
    }

    public boolean allowsQr() { return this == QR_STAFF || this == QR_AND_PIN; }
    public boolean allowsPin() { return this != QR_STAFF; }
}
