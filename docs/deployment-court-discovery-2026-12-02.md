# Court discovery Web/backend release — 2 December 2026

Release: `arena-court-discovery-20261202-1805`. Timezone: Asia/Ho_Chi_Minh. This is a separate additive release after the 16:56 Schedule, 17:43 Profile and independently deployed SpeedSMS updates. See [research and scope](court-discovery-research-2026-12-02.md).

## Deployed and verified artifacts

- Backend baseline SHA-256: `8770da31bd3264cc26a1c4d7f8d9fbcc11a80547daa0f6c0729f8ea944d1f7b5` (the active SpeedSMS build detected during preflight, superseding the earlier `02d0e64a...` baseline).
- New backend SHA-256: `429f64a487838ad655f9b2647b4705e367a2ace869ea0d212da81bd833ce55c7`.
- Only 17 discovery runtime entries, including directory entries, were added/changed. Every other existing JAR entry is byte-identical to the active SMS baseline. SMS application configuration and both delivery classes are retained. No configuration, secret values or systemd drop-ins were changed by this release.
- Schema **V54 → V55**; no failed migration; every prior migration checksum unchanged. New declaration table initially has **0 rows**, with **0 enabled METERED groups** observed during rollout.
- Backend ready at **18:09:36 UTC+7**; service `arenapulse-backend` on existing EC2 instance. Public catalogue returns eleven formats; existing payOS provider list and Google readiness remain intact; anonymous owner API returns 401.
- Frontend S3 bucket: `arenapulse-online-fe-592229131176`; CloudFront: `E1CBOJA74ST4DL`.
- Frontend index SHA-256: `ff5a4cce8ef051beb30c740b6238c9c5c496d88ae32ab06d6a5321ea04b35ac0`.
- Previous index ETag `"0edf7ec9138227550bb809401e00c018"` → new ETag `"19f71f8e581b006ac299e5d4373dcd95"`, guarded by S3 If-Match.
- CloudFront invalidation `IE3QI09KF126QN523BB8TLATD1`: **Completed**. At **18:11:42 UTC+7**, all **39** published HTML/hashed asset objects matched the frozen local SHA-256 values.

## Visible behavior

The Web `/courts` page has sport-specific format, simultaneous-player and billing-mode filters. Cards/detail views distinguish declarations, physical inventory and billing. A manager can declare formats in the existing court editor or in the separate post-create step after a real group UUID is returned. Existing real listings remain unknown until declared by the owner; no real court was assigned a guessed format or seeded as a fabricated example.

`/courts?sample=hourly` opens the clearly labeled interactive sample, outside real listing counts. It demonstrates fixed-slot versus usage billing and 15-minute rounding. It creates no reservation/hold, QR, payment, START/STOP event or refund. The responsive Web was released; **no native Android/iOS binary or Expo OTA** was published.

Real METERED booking/settlement remains unfinished, as documented in the earlier deployment report. Do not interpret the example, database schema, zero enabled groups or a displayed price as evidence of complete live rental/financial processing. OTP, merchant/bank collection and partner payout were not exercised by this task.

## Source isolation and coordination

The worktree contains other uncommitted work. Release identity is the manifest/hash set, not Git HEAD alone. The frontend snapshot retains the published Schedule and standalone Profile dependency closures. The shared header left after the prior task contained duplicated malformed translation/conditional fragments and did not compile. After confirming the prior owner finished and registering the header scope, the release recovered the previously verified bilingual header and retained the standalone Profile callback, active navigation and own-profile menu. The conflicting draft was preserved outside the repository. No unrelated account routing or profile panels were discarded.

A read-only Antigravity review confirmed the real-UUID create callback and identified original filter/data/sample pitfalls. A later provenance lookup was blocked by Antigravity's `read_file` denial; that denial was respected. Parent validation used its own already-authorized local tools and a separate throwaway browser profile; no global permission changes were made.

## Validation

- Initial source: **126** discovery/auth/payment/contact regression tests passed on disposable PostgreSQL 18.
- **16** metered regression tests passed separately on disposable PostgreSQL. A full local disk interrupted the subsequent package/report output, so passing Surefire XML was recovered; that interrupted package was not deployed.
- After detecting the new SMS production baseline, the combined isolated source passed **175** selected tests with zero failures/errors and no main-source drift. These include discovery, auth/reset, payOS/signature, checkout contact, payment workflow, PIN, conflict/reconciliation, QR email, SpeedSMS and OTP delivery. Packaging was deliberately skipped for this second source run because the release is the exact entry-preserving executable described above.
- **4 exact executable-artifact runtime groups passed**: actual active-baseline V54 boot with synthetic user/court; upgrade to V55 without changing prior migration checksums; real HTTP owner declaration/version conflict/cross-sport validation/search-before-pagination/auth; preserved rental price/mode, payOS provider and reset validation. This used only disposable loopback PostgreSQL and synthetic sessions. No real delivery/provider requests.
- **20** pure frontend contract/arithmetic checks passed, including catalogue parity, unknown capacity, format/player conjunction, keyword folding and billing boundaries.
- **46** local browser checks passed at 1440/390px in Vietnamese/English: filters, unknown exclusion, sport-dependent reset, sample arithmetic and visibility, owner CAS/reload, real-UUID post-create step and no duplicate creation. All API data/writes were local intercepted fixtures. Test-harness entries were removed before the final build.
- Final TypeScript and Vite production build passed; the pre-existing large-chunk warning remains. **32 public read-only browser checks passed** after publication at1440/390px inVI/EN: exact new bundle, filters,31→45-minute /75,000 VND sample,125→135-minute /225,000 VND sample, independent sample visibility and layout. No failed HTTP responses, unhandled app exceptions, or attempted business writes. Public screenshots were inspected; this is browser emulation, not physical-device acceptance.
- All **39 payment rows** retained the same ID/status/provider/amount fingerprint across rollout. No old financial rows, booking states, rental prices or rental modes were rewritten. Live activity after this point remains possible; this is a point-in-time verification.

Evidence: `docs/assets/court-discovery-2026-12-02/`. The frozen workspace is `/tmp/arena-discovery-release-20261202-fa3tjnh2`.

## Rollback

Server backup: `/opt/arenapulse/releases/arena-court-discovery-20261202-1805/backup` (restricted directory/files). It contains the exact prior SMS JAR, protected configuration backup, validated custom PostgreSQL dump and migration/financial fingerprints. Deployment held `/var/lock/arenapulse-deploy.lock`, required the expected baseline SHA, atomically replaced the JAR and checked readiness. The automatic previous-JAR restore was not required.

The previous public index is backed up at S3 key `releases/arena-court-discovery-20261202-1805/previous-index.html` and in the local frozen workspace. Restore the index only after checking the current ETag, preserve HTML no-cache/content type, then invalidate CloudFront. No immutable old assets were deleted and no static public files were replaced.

For backend rollback, retain additive V55 metadata and newer customer/financial activity; restore only the prior compatible JAR after reviewing later releases. **Do not restore the entire database over live bookings or payments.**
