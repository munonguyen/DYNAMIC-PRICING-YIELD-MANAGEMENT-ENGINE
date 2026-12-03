# ArenaPulse — production social profiles, 2 December 2026

Status: backend and frontend published; final CloudFront/browser verification is recorded in the release manifest below. This is a **profile-only** release, not deployment of the full dirty worktree or the unfinished VietQR/checkout-contact changes.

## Release scope and identity

- Release: `social-profile-20261202-120311`, Vietnam time (UTC+7).
- Production: `arenapulse.online`; S3 `arenapulse-online-fe-592229131176`, CloudFront `E1CBOJA74ST4DL`, EC2 `i-0f7bf841e79281a1a` (`ap-southeast-1`).
- Backend base SHA-256: `80e587b0b47499e0ed88f4ee433df2269b9fd2d89549c45bc7ce1ca8a95ed27c` (Google-login release, schema V45), rechecked on the server before replacement.
- Backend release SHA-256: `591da52e2c1d9a435861d58d724df1afcaf2e361ccef5a40043fcd895821784c`.
- Web entry: `assets/index-BQoyAzMy.js`; stylesheet: `assets/index-Cmh8uLjS.css`.
- HTML SHA-256: `abdb2d22e9c84cfc49420e8e17116fdb3e4f379775cb3a7ac68a17a3d2cc8da6`.

The backend overlays 25 selected class files on the verified deployed JAR. All unrelated classes/resources/libraries, including AuthService, Google OAuth, contact-verification and payment services, remain byte-identical. All 43 prior migration files are unchanged. The ABI audit inspected 763 existing application classes and found no unreplaced callers of removed symbols.

The frontend was reconstructed from 133 hash-verified pre-contact originals and adds only 11 profile-related source deltas. It preserves the existing registration/Google/contact/password and payment contracts. It does not publish the main worktree's new registration-email activation, PHONE-OTP checkout policy or in-progress VietQR changes. This explicit scope is necessary because those source changes are separate from this tested profile release.

## Features now published

Owners can change/remove avatar and cover, edit name/bio/city/hometown/website/favorite sports and private date of birth/gender, and view their community posts. Public author links open `/profile/{userId}`; visitors see only public details and approved posts. Backend authorization derives ownership from the session. Contact/password forms retain their production behavior and remain separate.

JPEG/PNG uploads are limited to 8 MiB, 12,000 pixels per dimension and 20 megapixels, normalized to JPEG avatar 512×512 or cover 1600×600, with JPEG EXIF orientation applied and original metadata removed. Versioned URLs and transaction-aware replacement/removal are implemented.

## Database and persistent storage

Flyway advanced V45 → **V49**, applying exact source migrations V46 (indexes), V47 (additive operating-hours column/default), V48 (additive email-proof column/challenge constraint) and V49 (profile fields/media table/index). Schema V48 alone does **not** activate the unreleased contact-verification business policy; those application classes are unchanged in this artifact.

Profile media is configured through `/etc/systemd/system/arenapulse-backend.service.d/social-profile.conf`:

`PROFILE_MEDIA_BASE_DIR=/opt/arenapulse/data/uploads/profiles`

The path is on the existing persistent EC2 EBS filesystem, owned by the `ubuntu` service account with mode 700. A temporary filesystem write probe as that account succeeded and was removed. Nginx already permits 25 MiB requests. Production business verification is read-only: no customer accounts/bookings/posts/uploads/OTP requests or bank callbacks were created for this release check. Real multipart persistence and cleanup were tested with the executable release JAR against disposable PostgreSQL.

## Validation and release evidence

- Existing source validation: 79 selected backend tests and 34 browser-component checks passed, as recorded in the profile source report.
- Release-specific validation: selected-source Java 17 compilation against exact production dependencies; JAR entry integrity/ABI audit; **11/11 real HTTP runtime acceptance groups** on the executable JAR and disposable PostgreSQL; frontend TypeScript/Vite build; **16/16 scope checks**.
- The executable runtime check covers migration/JPA boot, real register/login/session, public/private profile authorization, immutable contacts, invalid values, actual avatar/cover upload/replace/remove, old URLs, SVG rejection, timeline moderation/author filtering/pagination, safe public handles, search/catalogue and unconfigured local Google status.
- Production backend checks confirm service active, private profile 401 without a session, nonexistent public profile 404, court search 200 and Google enabled. Public artifact hashes, CloudFront completion and actual-domain browser checks are in `assets/deployment-social-profile-2026-12-02/release-manifest.json`.
- No native binary or OTA update was published. The native image-picker feature needs a new binary; this Web/backend release does not claim native-device acceptance.

## Backup and rollback

Backend JAR, original `.env`, any previous profile drop-in and custom-format PostgreSQL dump are stored in `/opt/arenapulse/releases/social-profile-20261202-120311/backup` (directory 700, files 600). The database backup was validated with `pg_restore --list` before swapping JAR. Google secrets/configuration were preserved and are not included in this report.

The rollout holds `/var/lock/arenapulse-deploy.lock`, checks the baseline/release SHA-256, atomically swaps JAR and restores the previous JAR/profile drop-in if readiness checks fail. Additive migrations are retained during application rollback; do not automatically restore a database dump over newer customer activity.

Frontend upload kept old assets/public objects, uploaded hashed assets first and changed `index.html` only after backend readiness. The index update used the previous S3 ETag as an `If-Match` guard. The previous index and its metadata are retained in the restricted local release workspace identified in the manifest. Frontend rollback restores that HTML with `no-cache,no-store,must-revalidate`, then invalidates CloudFront; no need to delete newer chunks.
