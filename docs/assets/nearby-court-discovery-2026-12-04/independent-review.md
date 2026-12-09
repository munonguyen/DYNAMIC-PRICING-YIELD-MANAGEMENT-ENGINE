# Independent inline design review

No file reads, edits or test commands were used by the reviewer. This is design review, not runtime evidence.

**ACK `[AGENT SYNC message dbd91e27-2748-4e93-ba6d-2b2f83b3f9cc]`**

Completed strictly **inline business-design & pitfall review** with **zero tools, zero file reads, zero commands, zero edits, zero claims, and zero deployments**.

---

### 1. Highest-Risk Pitfalls

1. **Catalogue Intersection + Pagination Starvation ("False Empty" vs `totalHits`)**
   - *Trigger:* Backend filters the canonical `ACTIVE` catalogue (`limit=100`), while UI intersects hits against only the already-loaded frontend `listings`.
   - *Failure mode:* Nearby hits exist (`totalHits > 0`) for valid court groups not present in the loaded `listings` slice, so the user sees fewer cards—or an empty list—while `totalHits` says courts are nearby. Likewise, applying time-of-day, check-in, duration, availability, or local price/capacity sorts *after* a `limit=100` nearest slice hides qualifying venues sitting at `offset >= 100`.
   - *Mitigation:* Always display `totalHits`, loaded nearby count (`hits.length`), and intersected visible count separately; explicitly disclose omitted hits absent from loaded `listings` and scope notices for local-only filters/sorts; never hide explicit `"Load more"` pagination (`hasMore`).

2. **Invisible Missing-Coordinate Venues When Filters Are Narrow**
   - *Trigger:* Tenants/groups without saved coordinates (or with invalid/`(0,0)` sentinel coordinates) match the user's `q`/`sport`/`formatCode`/`players`/`rentalMode` filters.
   - *Failure mode:* A user filtering near a venue sees `0 nearby results` and concludes no matching courts exist, unaware venues were excluded only for lacking coordinates.
   - *Mitigation:* Compute `missingCoordinateHits` over the **exact same canonical filtered population** (excluding radius filter) so counts reconcile cleanly, surface `missingCoordinateHits` prominently alongside a one-tap action to clear near-me mode and view all matching courts.

3. **Postgres Haversine `ACOS` Domain Crash & Boundary Drift**
   - *Trigger:* Exact same coordinates (`userLat == venueLat && userLon == venueLon`) or extreme latitudes causing floating-point values like `1.0000000000000002` inside `ACOS(...)`; bounding box and exact Haversine radius disagreeing at edges; invalid `(0, 0)` DB coordinates or non-finite (`NaN`/`Infinity`) inputs.
   - *Failure mode:* `500` SQL error when user tests on-site at a venue; `totalHits` count disagrees with returned `hits`; `(0,0)` sentinel coordinates falsely rank or pollute `missingCoordinateHits`.
   - *Mitigation:* Clamp `ACOS(LEAST(1.0, GREATEST(-1.0, ...)))`; reject `NaN`/`Infinity`/out-of-range user `(lat, lon)` with `400`; treat `NULL`, non-finite, out-of-range, or `(0, 0)` venue coordinates consistently as missing; apply the exact same bounding-box + Haversine (`distanceMeters <= radiusKm * 1000`) + canonical `ACTIVE` predicate to both `COUNT(*)` and paginated `SELECT ... ORDER BY distanceMeters ASC, groupId ASC`.

4. **Straight-Line Distance & Booking-Guarantee Liability**
   - *Trigger:* Rivers, one-way grids, or limited access roads make a `1.2 km` straight-line court a `7 km / 25 min` detour, risking missed 15-minute check-in windows; or a #1 nearest court has zero open slots tonight.
   - *Mitigation:* Label all distances as **approximate straight-line (`~X m` / `~X.X km`)**, keep venue coordinates attributed as tenant-provided, state clearly that road routing happens in Google Maps and nearby rank does not guarantee slot availability or locked pricing, and never embed user origin in Maps links.

5. **User Coordinate Leakage Through Validation Errors, Logs, or Expired Memory**
   - *Trigger:* `@Valid`/Spring error handlers echoing rejected `(lat, lon)` values in error payloads/logs, DTO `toString()` printing coordinates, client analytics/errors logging requests, or follow-up filter/"Load more" calls silently reusing in-memory GPS past the 5-minute TTL (or retrying `getCurrentPosition` without click).
   - *Mitigation:* Redact `latitude`/`longitude` in backend DTO `toString()`, exception messages, audit logs, and server logs; strip origin from all error telemetry and Google Maps URLs (`destination` only, `noopener noreferrer`); gate any nearby query (including filter change or "Load more") on `< 5 min` coordinate freshness—if expired, stop and prompt explicit rescan.

6. **Async Races, Ambiguous `tenantId` Mapping & Silent Fallback**
   - *Trigger:* Delayed `getCurrentPosition` or slow `/nearby` response resolving *after* user clears near-me, changes `sport`/`q`/`radiusKm`, or hits an error; OR mapping an ambiguous `selectedLocation` text filter to an arbitrary single `tenantId`.
   - *Mitigation:* Use monotonic sequence ID + `AbortController` on every GPS scan and fetch; reset `offset = 0` on any filter/radius change; immediately clear prior nearby results on GPS failure, denial, timeout, insecure context, or API error (never falling back silently to the unmarked full list); pass `tenantId` only when mapping is uniquely 1:1.

7. **Accuracy Warning & Low-Precision IP/Cell Geolocation**
   - *Trigger:* Desktop/mobile browsers returning low-accuracy (`coords.accuracy > radiusKm * 500`, e.g., cell-tower / VPN IP location miles away) even with `enableHighAccuracy: true`.
   - *Mitigation:* Surface an explicit low-accuracy warning whenever `accuracyMeters > (radiusKm * 1000) / 2` so users know straight-line ranking and radius inclusion may be inaccurate.

---

### 2. Exact Acceptance Assertions

#### Backend & SQL Contract
1. **Validation & Bounds:**
   - Reject `NaN`, `Infinity`, `latitude < -90` or `> 90`, `longitude < -180` or `> 180`, `radiusKm < 1` or `> 50`, `limit < 1` or `> 100`, `offset < 0` or `> 100000` with `400`.
2. **Response Headers & Privacy:**
   - Response includes `Cache-Control: no-store` (or stricter); server logs, exception messages, and DTO `toString()` contain zero user `latitude`/`longitude` strings even on `400`/`500`.
3. **Canonical Pre-Radius Filtering & Ordering:**
   - Inactive/unpublished tenants or groups never appear in `hits`, `totalHits`, or `missingCoordinateHits`.
   - All canonical filters (`q`, `sport`, `tenantId`, `formatCode`, `players`, `rentalMode`) apply **before** radius filtering and pagination: changing `offset` or `limit` never alters `totalHits` or `missingCoordinateHits`.
   - Zero/colocated distance (`lat1 == lat2 && lon1 == lon2`) succeeds with `200` and `distanceMeters == 0` (no `ACOS` domain `500`).
   - Ties on equal `distanceMeters` (including shared venue coordinates across groups) sort deterministically by `distanceMeters ASC, groupId ASC` with zero duplicates/skips across `offset=0,100,...` pages.
4. **Coordinate Accounting:**
   - Venues with `NULL`, non-finite, out-of-range, or `(0, 0)` coordinates are excluded from `hits` and counted in `missingCoordinateHits` scoped to the active canonical filters.
   - `SUM(hits across all pages where distance <= radiusKm*1000) == totalHits`, and every returned hit satisfies `distanceMeters <= radiusKm * 1000`.

#### Frontend Privacy, UX & State Assertions
5. **Explicit Opt-In & Memory-Only GPS:**
   - Zero `navigator.geolocation.getCurrentPosition` calls on page mount, filter changes, or refresh; GPS runs only on explicit user click with `{ enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }` and `window.isSecureContext === true`.
   - User coordinates never appear in URL query/hash, `localStorage`, `sessionStorage`, cookies, console logs, or Google Maps `href` (`destination` venue lat/lon only, `target="_blank" rel="noopener noreferrer"`).
6. **Freshness & Accuracy:**
   - Coordinates older than `5 minutes` trigger explicit expiry/rescan prompt and do not silently fire follow-up `/nearby` fetches on filter or pagination clicks.
   - `coords.accuracy > (radiusKm * 1000) / 2` renders an explicit accuracy warning banner.
7. **Error / Failure & Race Safety:**
   - In-flight older GPS or HTTP requests aborted/ignored via sequence guard + `AbortController` never overwrite newer filter results or a cleared state.
   - Denied, unavailable, timed-out, insecure, unsupported GPS, or non-200 backend responses clear all prior nearby hits/distances immediately and never substitute the unmarked unfiltered catalogue.
   - Filter/radius changes reset `offset` to `0` and clear stale hits while loading.
8. **Truthfulness, Pagination & Clear Exit:**
   - Near-total banner clearly distinguishes loaded `hits` vs `totalHits`, surfaces `missingCoordinateHits`, discloses hits missing from loaded `listings`, and marks local time/check-in/availability/duration filters or price/capacity sorts as applying only to loaded pages.
   - Explicit `"Load more"` button appears iff more pages remain (`offset + hits.length < totalHits`); `"Clear near"` resets nearby state and restores the standard list cleanly.
   - Distances show approximate straight-line formatting and disclaimer that tenant coordinates/nearby order do not guarantee timeslot availability or pricing.


## Codex disposition

Uses clamped ASIN Haversine, not ACOS. (0,0) is a valid geographic coordinate; it is not treated as missing without a separately designed sentinel/data-provenance contract. All other reviewed cases are addressed or recorded in the business report.
