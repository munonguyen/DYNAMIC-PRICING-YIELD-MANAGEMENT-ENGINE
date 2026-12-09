# Independent read-only review

Antigravity bridge returned state=completed, denied_actions=[]. Review of the initial source and proposed design, before final tests; no edits or validation attributed to Antigravity.

**ACK `2750bafd-6a53-4947-aa0b-2cd88ccfb486` — Independent READ-ONLY Review Completed** (file reads only; zero terminal commands, edits, claims, artifacts, external requests, or deployments executed).

---

### 1. Synchronized Access-Order `LinkedHashMap` L1 (`BoundedLruCache`) & [SingleFlightReadCache.java](file:///Users/munonguyen/Downloads/DYNAMIC-PRICING-YIELD-MANAGEMENT-ENGINE/src/main/java/com/yieldengine/utils/SingleFlightReadCache.java)

- **Fixes real bugs in current L1 ([L111–121](file:///Users/munonguyen/Downloads/DYNAMIC-PRICING-YIELD-MANAGEMENT-ENGINE/src/main/java/com/yieldengine/utils/SingleFlightReadCache.java#L111-L121)):** Current `ConcurrentHashMap` check-then-put is non-atomic (can exceed `4_000`, evicts arbitrary hash order, and `iterator().next()` at `L116` can throw `NoSuchElementException` under concurrent clear/evict).
- **Lock scope & JSON copies:** Keep `objectMapper.readValue` / `writeValueAsString` **outside** the `BoundedLruCache` synchronized monitor; store immutable JSON `String` entries in the map so the lock only wraps O(1) map ops while every reader still gets a fresh deserialized copy (critical for mutable maps like `getAllGroupSummaries()` in [CourtReviewService.java:61–68](file:///Users/munonguyen/Downloads/DYNAMIC-PRICING-YIELD-MANAGEMENT-ENGINE/src/main/java/com/yieldengine/service/CourtReviewService.java#L61-L68)).
- **Access-order + TTL edge cases:**
  - In `LinkedHashMap(..., true)`, `get(key)` promotes the node to MRU *before* expiry checks — if expired, immediately `remove(key)` inside the same synchronized block so stale entries never displace live ones.
  - Opportunistically evict expired entries from the eldest head before evicting a live eldest entry when at capacity, while enforcing a strict `size() <= maxEntries` invariant.
  - Use monotonic `System.nanoTime()` via an injectable clock (instead of `System.currentTimeMillis()` at `L52`/`L113`/`L120`) so NTP clock jumps cannot stall or prematurely drop TTLs and unit tests stay sleep-free.
  - Guard `l1Ttl == null || l1Ttl.isZero() || l1Ttl.isNegative()` (current `L120` throws NPE on null and silently clamps `<= 0` up to `500ms`, unlike `writeRedisSafe` at `L134`) and guard `evictByPrefix` against `null`/blank prefix (blank `""` would wipe all L1 entries).
- **Single-flight & callsite caveats:**
  - **Exception stampede (`L88–95`):** If a leader fails with a non-`RuntimeException` cause, every coalesced waiter falls into `L92`/`L94` and invokes `dbLoader.get()` simultaneously.
  - **Pre-commit eviction window:** [CommunityHubService.java:171,227–228,296,345–346](file:///Users/munonguyen/Downloads/DYNAMIC-PRICING-YIELD-MANAGEMENT-ENGINE/src/main/java/com/yieldengine/service/CommunityHubService.java#L227-L228) and [CourtReviewService.java:166,210,230,257](file:///Users/munonguyen/Downloads/DYNAMIC-PRICING-YIELD-MANAGEMENT-ENGINE/src/main/java/com/yieldengine/service/CourtReviewService.java#L166) call `evictByPrefix(...)` inside `@Transactional` *before* DB commit (while `realtimeBridge.emitAfterCommit` fires after commit), allowing a concurrent reader to repopulate L1/L2 with stale pre-commit data for 2–30s; note also `evictByPrefix` uses blocking Redis `KEYS` (`L102`) on high-frequency reaction/helpful writes.
  - **Key cardinality:** [CommunityHubService.java:182](file:///Users/munonguyen/Downloads/DYNAMIC-PRICING-YIELD-MANAGEMENT-ENGINE/src/main/java/com/yieldengine/service/CommunityHubService.java#L182) (`comm:comments:{postId}`) and [CourtReviewService.java:83–87](file:///Users/munonguyen/Downloads/DYNAMIC-PRICING-YIELD-MANAGEMENT-ENGINE/src/main/java/com/yieldengine/service/CourtReviewService.java#L83-L87) (`review:feed:{groupId}:s{star}...` where unvalidated `star` can spray keys) directly benefit from strict L1 LRU bounding.

---

### 2. Redis ZSET Sliding Window Lua & [CommunityRateLimiter.java](file:///Users/munonguyen/Downloads/DYNAMIC-PRICING-YIELD-MANAGEMENT-ENGINE/src/main/java/com/yieldengine/utils/CommunityRateLimiter.java)

- **Fixes real bugs in current fixed-window limiter ([L65–70](file:///Users/munonguyen/Downloads/DYNAMIC-PRICING-YIELD-MANAGEMENT-ENGINE/src/main/java/com/yieldengine/utils/CommunityRateLimiter.java#L65-L70)):** Eliminates 2× boundary bursts and the non-atomic `INCR` → `EXPIRE` crash window (which can leave immortal keys).
- **Versioned keys (`rl:comm:v2:{action}:{userId}`):** Cleanly avoids `WRONGTYPE` collisions with existing v1 `rl:comm:{action}:{userId}` string keys (up to 10m TTL) during rolling upgrades, and single-key `KEYS[1]` is Redis Cluster hash-slot safe.
- **Lua edge cases to verify:**
  - **Redis `TIME` + write replication:** On Redis < 7, calling `redis.call('TIME')` before `ZREMRANGEBYSCORE`/`ZADD`/`PEXPIRE` fails with `Write commands not allowed after non deterministic commands` unless `if redis.replicate_commands then redis.replicate_commands() end` runs first. Compute `nowMs = tonumber(t[1]) * 1000 + math.floor(tonumber(t[2]) / 1000)`.
  - **Do NOT `ZADD` on reject:** Check `ZCARD >= maxRequests` *after* `ZREMRANGEBYSCORE key '-inf' (nowMs - windowMs)` and *before* `ZADD`. Inserting a member on rejected retries would extend the lockout window indefinitely.
  - **Use `PEXPIRE` (ms), never `EXPIRE` (s):** Preserves sub-second windows in tests and avoids truncating to `0` (`PEXPIRE key math.max(1, windowMs)`).
  - **Serializer & singleton script:** Instantiate `DefaultRedisScript<Long>` once (`static final`) so `EVALSHA` is cached; pass `ARGV` as plain UTF-8 strings via `StringRedisTemplate` (avoid JSON-quoting numbers so Lua `tonumber(ARGV[i])` never returns `nil`).
  - **Input guards:** Reject `maxRequests <= 0` immediately with `ErrorCode.COMMUNITY_RATE_LIMITED` without writing to Redis; fail fast on `window == null || window.toMillis() <= 0`; preserve `if (userId == null) return;` (`L36`).
- **Callsite compatibility (all 7 callsites verified):** `comm_post` (`6/10m`, [CommunityHubService.java:108](file:///Users/munonguyen/Downloads/DYNAMIC-PRICING-YIELD-MANAGEMENT-ENGINE/src/main/java/com/yieldengine/service/CommunityHubService.java#L108)), `comm_comment` (`25/1m`, [L194](file:///Users/munonguyen/Downloads/DYNAMIC-PRICING-YIELD-MANAGEMENT-ENGINE/src/main/java/com/yieldengine/service/CommunityHubService.java#L194)), `comm_react` (`60/1m`, [L276](file:///Users/munonguyen/Downloads/DYNAMIC-PRICING-YIELD-MANAGEMENT-ENGINE/src/main/java/com/yieldengine/service/CommunityHubService.java#L276)), `comm_report` (`15/10m`, [L318](file:///Users/munonguyen/Downloads/DYNAMIC-PRICING-YIELD-MANAGEMENT-ENGINE/src/main/java/com/yieldengine/service/CommunityHubService.java#L318)), `review_write` (`10/10m`, [CourtReviewService.java:119](file:///Users/munonguyen/Downloads/DYNAMIC-PRICING-YIELD-MANAGEMENT-ENGINE/src/main/java/com/yieldengine/service/CourtReviewService.java#L119)), `review_edit` (`10/10m`, [L182](file:///Users/munonguyen/Downloads/DYNAMIC-PRICING-YIELD-MANAGEMENT-ENGINE/src/main/java/com/yieldengine/service/CourtReviewService.java#L182)), `review_helpful` (`60/1m`, [L216](file:///Users/munonguyen/Downloads/DYNAMIC-PRICING-YIELD-MANAGEMENT-ENGINE/src/main/java/com/yieldengine/service/CourtReviewService.java#L216)). All expect `BusinessConflictException(ErrorCode.COMMUNITY_RATE_LIMITED)` on denial.

---

### 3. Bounded Local Sliding Fallback (Never LRU-Evict Active Throttles)

- **Per-bucket structure:** Store bounded timestamp ring/deque (`<= maxRequests` timestamps) using monotonic time (`nanoTime` via injectable clock), pruning `ts <= nowMs - windowMs` on each check.
- **Fix existing concurrency bug ([CommunityRateLimiter.java:50–59](file:///Users/munonguyen/Downloads/DYNAMIC-PRICING-YIELD-MANAGEMENT-ENGINE/src/main/java/com/yieldengine/utils/CommunityRateLimiter.java#L50-L59)):** Compute the admit/deny verdict **atomically inside** the bucket lock/`compute()` (never read count outside `compute()` where thread B's increment can falsely reject thread A), and do not record timestamps for rejected calls.
- **Capacity-saturation behavior (anti-eviction security invariant):**
  - Track each bucket's `expiresAtMs = lastTimestampMs + windowMs`. When `map.size() >= maxKeys` and an untracked key arrives, first sweep expired buckets (`expiresAtMs <= nowMs`).
  - If still at capacity (all tracked buckets have active unexpired timestamps): **never evict an active/throttled bucket** — fail closed (`ErrorCode.COMMUNITY_RATE_LIMITED`) for the overflow untracked key while continuing to evaluate existing tracked keys accurately. This prevents key-spray attacks from resetting active throttles or causing OOM.
  - Note multi-node failover limit honestly: fallback state is JVM-local and cannot see prior Redis ZSET entries during an outage.

---

### 4. Recommended Test Matrix

1. **L1 `BoundedLruCache` / `SingleFlightReadCache`:**
   - Strict `size <= maxEntries` under concurrent puts + true LRU promotion on `get`.
   - Fake-clock TTL expiry: expired hit returns `null` and removes entry; expired entries purge before live entries at capacity; null/zero/negative TTL safe; null/empty prefix guard.
   - Mutation isolation: mutating returned `Map`/`List` does not alter subsequent L1 hits.
   - Single-flight coalescing: N concurrent misses invoke `dbLoader` once; leader failure handling verified.
2. **`CommunityRateLimiter` (Redis Lua + Local Fallback):**
   - Sliding-window boundary: `maxRequests` at `0.9W` + 1 at `1.1W` rejected (no 2× burst), allowed at `1.9W + 1ms`.
   - Same-millisecond burst: `maxRequests` concurrent/same-ms calls create distinct UUID members and admit **exactly** `maxRequests`.
   - Rejected retries do not extend lockout (`ZCARD == maxRequests` unchanged, next call succeeds once oldest admitted entry ages out).
   - Real Redis integration (matching prod Redis version): `TIME` + `replicate_commands`, `PEXPIRE > 0`, and coexistence with a pre-seeded v1 string key `rl:comm:{action}:{userId}` without `WRONGTYPE`.
   - Local fallback saturation: fill to `maxKeys` with throttled users, spray thousands of new `userId`s, verify `size <= maxKeys`, throttled users stay blocked (never evicted), overflow fails closed, and expired buckets are reclaimed once windows elapse.
   - Contract parity: `BusinessConflictException(ErrorCode.COMMUNITY_RATE_LIMITED)` on deny; `userId == null` no-op.

