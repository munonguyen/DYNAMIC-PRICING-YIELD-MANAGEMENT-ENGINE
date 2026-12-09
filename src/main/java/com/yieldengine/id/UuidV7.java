package com.yieldengine.id;

import com.github.f4b6a3.uuid.UuidCreator;

import java.util.UUID;

/** Generates identifiers for new records; credentials and nonces use separate random sources. */
public final class UuidV7 {
    private UuidV7() {}

    public static UUID next() {
        return UuidCreator.getTimeOrderedEpoch();
    }
}
