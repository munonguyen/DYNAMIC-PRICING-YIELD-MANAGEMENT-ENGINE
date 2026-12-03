package com.yieldengine.record.account;

import jakarta.validation.constraints.Size;

/**
 * Request to persist user notification and check-in preferences.
 */
public record UpdateAccountSettingsRequest(
        boolean emailTicketEnabled,
        boolean emailReceiptEnabled,
        boolean inAppNotificationsEnabled,
        @Size(max = 255, message = "{validation.account.default_checkin_note_size}")
        String defaultCheckinNote
) {
}

