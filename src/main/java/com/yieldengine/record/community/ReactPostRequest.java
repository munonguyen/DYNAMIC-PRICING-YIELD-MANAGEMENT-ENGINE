package com.yieldengine.record.community;

/**
 * Request payload to toggle or switch a Facebook-style reaction on a community post.
 */
public record ReactPostRequest(
        String reactionType
) {}

