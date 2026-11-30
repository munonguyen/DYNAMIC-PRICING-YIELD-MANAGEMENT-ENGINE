package com.yieldengine.record.community;

import java.time.Instant;

/**
 * Trust & Safety standing for a community participant (mute state, strikes, and approved post count).
 */
public record UserMuteStatusDto(
        boolean muted,
        Instant mutedUntil,
        String muteReason,
        int strikeCount,
        int approvedPostCount
) {}

