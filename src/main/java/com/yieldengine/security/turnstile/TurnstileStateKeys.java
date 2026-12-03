package com.yieldengine.security.turnstile;

import java.util.UUID;

/** Keep all multi-key Lua operations in the same Redis Cluster hash slot. */
final class TurnstileStateKeys {
    private static final String PREFIX = "auth:{turnstile}:";
    private TurnstileStateKeys() {}
    static String token(String hash) { return PREFIX + "used:" + hash; }
    static String nativeProof(UUID id) { return PREFIX + "native:" + id; }
    static String usedNative(UUID id) { return PREFIX + "native-used:" + id; }
    static String registrationEmail(String hash) { return PREFIX + "email:" + hash; }
}
