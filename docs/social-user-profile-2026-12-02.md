# ArenaPulse social user profiles — 2 December 2026

> **Production update:** the scoped Web/backend profile release is now published; see [deployment report](deployment-social-profile-2026-12-02.md). The source-validation notes below are historical; full contact-policy changes and a native binary are not included in that release.

## Status and ownership

This is **source implementation and isolated validation**, not a production deployment or native-device acceptance report. No public database, customer account, SMS/email provider or payment endpoint was modified for testing.

Antigravity supplied Web/React Native design code in design-only bridge run `9b2bb315-ae81-49f1-83ab-10d8e3fe4938` (completed, no denied actions). Codex reviewed and integrated it with real API hooks and completed backend, Web, native and testing work in parallel. Antigravity did not run builds or edit the worktree in that run. The existing canonical Codex checkout reservation belonged to another active task; this work used a separate session reservation and snapshot, with hash guards and backups before source application. Shared Web/native locale JSON files were not edited by this task.

## User experience

- The account Profile tab now includes a social profile with cover, round avatar, full name, bio, city, hometown, website, favorite sports and a real community-post timeline.
- Owners can edit public details and private date of birth/gender. They can upload, replace or remove avatar and cover. Changes are server-persisted rather than preview-only.
- Community post author names/avatars open a public profile. Web supports `/profile/{userId}` and browser history; native uses a dismissible profile screen modal.
- Visitors see only approved posts and public details. Owners also see their own pending, rejected or moderator-hidden posts with status labels. Counts and reactions come from actual records; there are no invented follower/friend totals.
- Loading, API errors/retry, empty states, pagination, broken-image fallback and localized VI/EN labels are included. Web editor supports a portal, focus containment, Escape and focus restoration. Native editor accommodates the keyboard.
- Updating social details/photo does not reset unsaved contact/password form values. The Web session display name updates; the native global session header can retain its previous name until its existing session refresh/login, while the profile and newly fetched community records use the saved name.

## Privacy and verification

Public profile is an explicit DTO allowlist. It excludes email, phone, date of birth, gender, password, roles and verification/audit proofs. Legacy login usernames resembling an email/phone or an unsupported public handle become `player-{first 8 UUID characters}` rather than exposing a contact login identifier. Names/bio/locations/site/sports are intentionally public fields; the editor states this.

Personal reads and writes derive the owner from the authenticated server principal, never a user ID/verified flag in the request body. Public timeline ownership is also server-derived. Only active users have public profiles/media. Profile/timeline responses are `Cache-Control: no-store`; hooks and wrappers hide previous-identity data immediately on target/session changes and ignore late responses.

Email/SĐT/password remain in the existing account security workflow. This feature does not change registration email verification, verified profile contacts, SMS OTP checkout exemptions, payment confirmation, QR recipients or reservation concurrency rules documented in `checkout-contact-verification.md`.

## API contract

| Method | Endpoint | Access/result |
| --- | --- | --- |
| GET | `/api/v1/account/social-profile` | Authenticated own personal profile |
| PATCH | `/api/v1/account/social-profile` | Own first/last name, bio, city, hometown, website, favoriteSports, dateOfBirth, gender; returns saved personal profile |
| POST | `/api/v1/account/social-profile/media/{kind}` | Own multipart field `file`; returns saved personal profile |
| DELETE | `/api/v1/account/social-profile/media/{kind}` | Own media removal; returns saved personal profile |
| GET | `/api/v1/community/profiles/{userId}` | Explicit public profile |
| GET | `/api/v1/community/profiles/{userId}/posts?cursor=...&limit=15` | Author-filtered, moderation-aware keyset page: items, nextCursor, total; limit capped at 30 |
| GET | `/api/v1/community/profiles/{userId}/media/{kind}/{revision}` | Current normalized JPEG only; unknown/superseded revision is 404 |

Names are required, maximum 80 characters each; bio 300, each location 80, HTTP(S) website 255 without embedded credentials, up to 8 uppercase sport codes. Birthday is optional, from 1900 through yesterday in Vietnam; gender is an optional fixed enum. New profile updates cannot mutate contacts/password/verification proofs.

Community DTO now includes nullable `authorAvatarUrl`; existing feed queries use current names and current avatar revisions. New author/date/ID index supports timeline keyset pagination. Feed cache invalidation is deferred until transaction commit.

## Image storage and release requirements

Migration `V49__social_user_profiles.sql` adds optional user profile columns, `user_profile_media` metadata and the timeline index. Existing accounts start with empty optional details and fallback initials/cover.

Server upload accepts decoded JPEG/PNG only, maximum **8 MiB**, **12,000 pixels per dimension**, **20 megapixels**. It rejects masqueraded SVG/non-images before publication, applies all eight JPEG EXIF orientations, center-crops/resizes avatar to 512×512 and cover to 1600×600, re-encodes JPEG and removes original metadata. Original filenames and originals are never served. Generated UUID paths, per-user database row locks, unique user/kind metadata and transaction cleanup prevent conflicting uploads or orphaning after DB rollback. Partial I/O failure removes its newly generated file. Replacement/removal deletes the old stored image after commit; a previously downloaded browser copy can remain in its cache for up to five minutes.

Storage is `${PROFILE_MEDIA_BASE_DIR:./data/uploads/profiles}` (Spring property `storage.profile.base-dir`). Production must mount persistent, writable storage and back it up together with metadata. Multiple backend replicas need shared storage or a separately designed object-store adapter; ephemeral container filesystems are insufficient. Do not deploy this feature without that volume and migration. No credentials are needed for the local storage implementation.

Native adds SDK-matched `expo-image-picker ~58.0.10` and its loader. Its plugin enables the photo-library explanation and disables this plugin's camera/microphone permissions; the feature uses gallery selection only. A new native binary is required to ship its module/config plugin. TypeScript success does not prove a device picker or existing installed binary works. Web and backend release are also still required.

## Validation

- 15 real PostgreSQL/MockMvc/filesystem integration tests pass: public privacy, contact-like usernames, authentication/ownership, immutable contact proofs, real normalized upload/replace/remove, invalid input, inactive users, DB rollback cleanup, author/moderation filtering, cursor ordering, current feed names/avatars and concurrent upload consistency.
- 29 image processor tests pass, including all eight EXIF transforms in both TIFF byte orders, rotated covers, malformed metadata, size/dimension rejection and metadata stripping.
- 8 account-service and 27 contact-verification regression tests pass. Total selected backend checks: **79** with no failures/errors.
- Web TypeScript/Vite build and native TypeScript checks pass. The host default Homebrew Node binary currently has a missing `libsimdjson.29.dylib`; validation uses the already installed `/opt/homebrew/opt/node@24/bin/node` without changing host packages.
- Browser evidence and final source/application checks are recorded separately in `docs/assets/social-profile-2026-12-02/validation.json`. Browser fixtures mount the actual React view/controller but mock API responses; they do not establish production delivery, storage or native-device acceptance.

Browser validation passed **34/34** checks with zero runtime exceptions, including owner/public privacy, VI/EN 1440/390 layouts, editor keyboard/focus, safe PATCH, duplicate submit prevention, failed-save draft retention, upload/removal/reselection, SVG rejection, cursor/retry and stale-private-response rejection. Selected fixture screenshots are included with the evidence.

## Integrated main validation caveat

After guarded application of 51 feature/evidence files, main backend compilation and Web TypeScript/Vite build pass. The profile snapshot native TypeScript check passes, but **integrated main native TypeScript is blocked** by a separately modified checkout file: `mobile/src/screens/CheckoutScreen.tsx:875:43` references missing `styles.paymentMethodTitle`. That file changed after the profile snapshot, belongs to the active VietQR checkout task and is excluded from this feature's application manifest. Its owner must resolve that compile error before a combined native release. This profile task does not claim a passing main native build or a new device binary.
