package com.yieldengine.record.community;

/**
 * Request payload to update filled slot progress or close/reopen a matchmaking post.
 */
public record UpdatePostMatchStatusRequest(
        Integer slotsFilled,
        Boolean matchOpen
) {}

