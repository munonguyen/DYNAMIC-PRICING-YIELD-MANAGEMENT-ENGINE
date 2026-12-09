package com.yieldengine.utils;

import java.time.Duration;
import java.util.LinkedHashMap;
import java.util.Objects;
import java.util.function.LongSupplier;
import java.util.function.Predicate;

/** Strict access-order LRU with per-entry write TTL. No loader or network work holds its monitor. */
final class BoundedLruCache<K, V> {
    private record Entry<V>(V value, long writtenAt, long ttlNanos) {}

    private final int capacity;
    private final LongSupplier ticker;
    private final LinkedHashMap<K, Entry<V>> entries = new LinkedHashMap<>(16, 0.75f, true);

    BoundedLruCache(int capacity) {
        this(capacity, System::nanoTime);
    }

    BoundedLruCache(int capacity, LongSupplier ticker) {
        if (capacity < 1) throw new IllegalArgumentException("LRU capacity must be positive");
        this.capacity = capacity;
        this.ticker = Objects.requireNonNull(ticker);
    }

    synchronized V get(K key) {
        Entry<V> entry = entries.get(key);
        if (entry == null) return null;
        if (expired(entry, ticker.getAsLong())) {
            entries.remove(key);
            return null;
        }
        return entry.value();
    }

    synchronized void put(K key, V value, Duration ttl) {
        Objects.requireNonNull(key);
        Objects.requireNonNull(value);
        if (ttl == null || ttl.isZero() || ttl.isNegative()) {
            entries.remove(key);
            return;
        }
        long ttlNanos = ttl.toNanos();
        long now = ticker.getAsLong();
        // Reclaim expired entries first so an expired MRU never displaces a live LRU.
        if (!entries.containsKey(key) && entries.size() >= capacity) {
            entries.values().removeIf(entry -> expired(entry, now));
        }
        entries.put(key, new Entry<>(value, now, ttlNanos));
        if (entries.size() > capacity) {
            entries.remove(entries.keySet().iterator().next());
        }
    }

    synchronized void remove(K key) {
        entries.remove(key);
    }

    synchronized void removeIf(Predicate<K> predicate) {
        entries.keySet().removeIf(predicate);
    }

    synchronized int size() {
        return entries.size();
    }

    private boolean expired(Entry<V> entry, long now) {
        return now - entry.writtenAt() >= entry.ttlNanos();
    }
}
