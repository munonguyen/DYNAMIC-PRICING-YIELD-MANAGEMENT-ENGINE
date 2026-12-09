# Backend ErrorCode release — 3 December 2026

Verified at **21:43:48, 3 December 2026 (UTC+7)**. Release **`arena-errorcode-20261203-213532`** is installed and `arenapulse-backend` is **active**. This record describes this backend release only; other agents' Web releases and unreleased financial/contact work have separate provenance.

## Exact release identity

| Item | Verified value |
| --- | --- |
| Instance | `i-0f7bf841e79281a1a` / `13.229.109.188` |
| Installed JAR | `/opt/arenapulse/app.jar` |
| Installed SHA-256 | `28751ac0538bfc03730943edf8014a7707e230b932222adca957d2d43d45d183` |
| Previous JAR SHA-256 | `0ec0fe5150a73de310256033fdd3b880df23b89825737801fb3b0615770a1990` |
| Release directory | `/opt/arenapulse/releases/arena-errorcode-20261203-213532` |
| Private rollback backups | `/opt/arenapulse/releases/arena-errorcode-20261203-213532/backup` |
| Database | Flyway V55; 53 history rows; zero failed migrations |
| Flyway history digest before/after | `d2dea538492a3e7c46cd710b221e194c` |
| Database dump SHA-256 | `fa174f35750066c4b88015a690e0e656541a9c1374b27378afed96b52a77270a` |

The private backup contains the previous JAR, configuration archive and a custom-format database dump. The dump header and `pg_restore --list` passed. No database restore was performed. Configuration contents, credentials and the database dump were not exported into repository evidence.

## Shipped behavior and source boundary

- `ErrorCode` centralizes 123 definitions containing the existing wire code, default message and HTTP status. The source refactor covers 137 named error constructions in 32 caller files, including the last six in `ContactVerificationService`.
- `AppException` and specialized exceptions accept typed definitions. Compatibility getters/constructors, null wire codes, explicit message overrides, lazy locale selection and the legacy login-403/activation-401 alias remain supported.
- `GlobalExceptionHandler` uses the catalog. Existing JSON shape, validation details, `Allow` header, safe infrastructure messages and missing multipart → 400 remain intact.
- Three additive `error-codes*.properties` bundles supply 19 existing missing message keys in VI/EN. `Messages` still prioritizes the primary message source and uses this fallback only for an unresolved key. Existing `messages*.properties` were not overlaid.

This is **not a deployment of the entire uncommitted worktree**. It overlays verified classes/resources onto the exact previous production JAR. Its 56 changed entries and four added entries leave all other entries, dependencies and database migrations byte-identical. Nested Spring Boot library JARs remain `STORED`; Java class version is 61 (Java 17). Compiled inner/synthetic classes were considered together with their owning classes.

For 47 original source preimages, 81 of 82 original class files reproduced production bytes exactly. The remaining Contact class differed only in debug line/local-variable metadata; full verbose bytecode comparison excluding those tables retained matching constant pool, instructions, stack maps, annotations and method parameters. No unverified preimage was accepted.

Three staged source variants were compiled outside the repository so unrelated work could remain local:

| File | Production variant retained |
| --- | --- |
| `CheckoutPaymentService.java` | Existing deployed refund/payment logic plus ErrorCode substitution; unreleased repository progress/outstanding changes were excluded. |
| `ModerationService.java` | Existing deployed moderation logic plus ErrorCode substitutions; unrelated local locking/counter/action work was excluded. |
| `ContactVerificationService.java` | Existing deployed password-reset email-purpose forwarding plus ErrorCode substitutions; local additional registration-purpose forwarding was retained in source but excluded from this artifact. |

The current working files were not restored from HEAD or replaced by these staged variants. Source snapshot validation and artifact acceptance are separate evidence. The Contact reservation was reassigned only for the exact file on the user's instruction, with receipt `3d58806b-a8bb-4125-9b0f-66ce28aa211b`; the former owner's acknowledgment is not claimed. The earlier three-file handoff `e0ce651f-e7f5-4620-bb84-5423efc4da84` remains recorded separately.

## Validation

- Latest frozen source: **271 unit/HTTP + 68 disposable-PostgreSQL tests = 339 passed**, zero failures/errors/skips. All 683 snapshot file hashes still matched at post-deployment readback. Historical suites are not added to this total.
- Final candidate: **817 main classes / 1,009 exception references** checked, no unresolved method/field/handle descriptors. All **123** catalog defaults resolve in VI/EN directly against the candidate artifact.
- Actual JAR: **16 passed acceptance groups** across the initial ten groups and a six-group targeted follow-up. Fixtures used isolated PostgreSQL, real Redis and memory SMTP; no public gateway, real delivery or customer records were used. Checks cover both Turnstile gates, native proof single-use, registration and pending login, multipart 400, contact 503 VI/EN, rollback on continuation-store failure, Redis failure, schema/provider/Google/reset parity and exact production-baseline comparison.
- Production: **12/12 safe HTTP contract probes** across `arenapulse.online` and `www.arenapulse.online`, each in VI/EN: anonymous `/api/v1/users/me` → 401/`AUTH_SESSION_REQUIRED`; login without proof → 403/`AUTH_TURNSTILE_REQUIRED`; empty registration body → 400/`VALIDATION_FAILED`. Response fields/statuses were checked. These probes cannot create an account or send OTP/payment requests.
- Public policy remains `enabled: true`, `registrationEnabled: true`, `action: login`; provider remains PAYOS and Google remains enabled. Twelve runtime configuration file hashes/modes and the complete Flyway history digest match preflight.
- Root and www index SHA-256 remained `5bd005250d12b5c51538545557c95cd81496ac5f84a2d7680a2e803af004f5d6` during this rollout. No Web/S3/CloudFront or mobile artifact was published by this task.

## Rollout and recovery record

The first attempt stopped while validating the already-created database backup, **before replacing the JAR**. The verifier read five bytes through a buffered file and reused its descriptor for `pg_restore`, which saw the wrong OS offset. A fresh SSH inspection confirmed the old JAR hash, active service and both enabled Turnstile gates. The verifier was corrected to open a fresh descriptor; `--resume-backup-validation` reused the existing uploaded artifact and backups, rechecked all guards and then continued. The failed attempt and readback remain in the evidence directory.

The server held an exclusive deployment lock, verified baseline/upload/backup hashes, runtime configuration, schema and free space, then atomically replaced the JAR on the same filesystem with preserved owner/mode. Restart readiness, configuration/schema parity, public probes and final server inspection passed. The rollback path is checksum-guarded against overwriting a newer release; it was prepared but did not need to run. No migrations, configuration changes or business financial operations were executed.

## Known baseline limitation

The initial actual-JAR harness stopped on an assertion that assumed a failed registration database INSERT could not leave an email continuation. A focused comparison reproduced the same behavior in the exact previous production JAR and candidate: a credential-bound continuation may remain for up to **300 seconds**, while no account/session exists and an email challenge still returns **401** without sending OTP. The follow-up verifies this parity and lack of account/session/OTP issuance; it does not call the initial full harness a pass or claim the continuation was cleaned up. Auth cleanup is separate follow-up work.

This release does not establish live SMTP/SMS delivery, payOS collection/refund/payout, physical check-in or end-to-end customer financial correctness. Existing activation limits from the current system/payment and prior deployment reports continue to apply.

## Evidence and reproduction

Evidence directory: `docs/assets/error-code-refactor-2026-12-03/final-release/`.

- `release-manifest.json`, `production-before.json`, `server-install-result.json`, `server-final-verification.json`, `public-verification.json`.
- `artifact-integrity.json`, `production-preimage-check.json`, `contact-preimage-debug-comparison.json`, `artifact-linkage-messages.json`.
- `source-localized/source-snapshot.json`, `source-localized/unit-http-final/summary.json`, `source-localized/contact-payment-postgres/summary.json`.
- `runtime-acceptance.json` (retains the stopped initial expectation), `runtime-followup.json`, `validation-summary.json`.
- `server-install-failure.json`, `server-uncertain-readback.json`, `contact-static-verification.json`, `contact-scope-reassignment.json`.

The bounded preparation, assembly, runtime and guarded rollout evidence is stored under `docs/assets/error-code-refactor-2026-12-03/`; one-off deployment scripts were removed after the recorded release. Do not replay an install or rollback without inspecting the current server state and latest release manifest.
