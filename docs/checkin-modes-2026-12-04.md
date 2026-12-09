# Three check-in modes and ticket email — 4 December 2026

Codex integrated the backend handoff `b5edfb3b-3a3f-4764-9672-2919bceeaa5a` locally. **92 backend tests and one separate migration test pass**, Web TypeScript/Vite and Mobile TypeScript pass, and six staff browser scenarios pass at 390px Vietnamese / 1440px English. No backend deployment, production migration, real email or financial action was performed.

## Contract

| Current court mode | Customer QR token | Customer PIN | Staff check-in |
| --- | --- | --- | --- |
| `QR_STAFF` | Present | Absent | QR scan |
| `PIN_COUNTER` | Absent | Present | Six-digit PIN |
| Legacy `MANUAL` | Absent | Present | Six-digit PIN; existing separately authorized manager manual override remains unchanged |
| `QR_AND_PIN` | Present | Present | Either QR scan or six-digit PIN; one successful check-in consumes the reservation for both methods |

Mode validation now covers group creation, group settings and venue settings. The create mapper preserves `QR_AND_PIN`; it continues to normalize legacy `MANUAL` group creation to `PIN_COUNTER`. Flyway **V62** widens the two mode constraints without changing existing rows. `check_ins.method` still stores the actual method (`QR_SCAN`, `PIN_COUNTER`, `MANUAL`), not the configuration mode.

Both `TicketPassService` and the customer ticket read model suppress the credential forbidden by the current court mode. Ticket history does not reissue credentials for completed/cancelled/held/unpaid bookings. Snapshot assembly rejects a missing persisted nonce rather than inventing a nonce that cannot verify. The existing QR issuance endpoint retains its response shape: PIN-only mode has a null QR token. The shared expiry timestamp remains populated for PIN-only tickets too.

Staff QR inspect/scan rejects PIN-only courts, and PIN verification rejects QR-only courts. Current court configuration remains authoritative, including after a mode change; this is not a frozen booking-mode policy. The existing tenant checks, reservation lock, nonce binding, PIN brute-force protection, payment confirmation, active-payment-attempt and counter-receipt guards remain in force. QR completion now also marks the PIN consumed. The check-in record and completed reservation prevent replay in the opposite direction.

## Email and notifications

The boarding-pass layout supplied in `docs/email-design-booking-ticket-pass-2026-12-04.html` is now the runtime resource at `src/main/resources/templates/email/booking-ticket-pass.html`. The appended integration guide was removed; it must never be shipped inside email comments. Visible confirmed/language/brand text is localized. QR-only mail has no PIN; PIN-only/MANUAL mail has no QR CID or QR attachment; dual mail includes both and explains that they allow one check-in. Existing verified-current-profile recipient and SMTP rules remain unchanged.

`TicketEmailTemplateRenderer` escapes untrusted text and substitutes template tokens once, so a user-supplied token-like string cannot be reinterpreted as another template field. Brand/QR images are CID inline parts, with no remote image/tracking dependency. Generated previews use inert fixture credentials and embedded preview images, not valid tickets.

All **40 `notif.*` literals** currently used by backend source now exist in the default, Vietnamese and English bundles. Notification text distinguishes a booking confirmation, collected payment, refund obligation and completed refund. Existing raw-key rows in `user_notifications` were not rewritten; this fixes newly generated notifications.

For `BOOKING_QR_EMAIL_REQUESTED`, `PROFILE_EMAIL_VERIFICATION_REQUIRED` now records a terminal failure on the first attempt with that reason, **without setting `published_at` or claiming delivery**. SMTP/other failures retain the existing bounded retry. After the customer verifies the current profile email, they can request a fresh send; the old terminal event is not automatically replayed. No email verification bypass or fallback to an arbitrary checkout recipient was added.

## Ownership and Antigravity

Before editing, the four exact message-bundle/template scopes were transferred from the old `codex-payos-01a2351e` reservation under the current user's explicit handoff. The transfer recorded preimage hashes and preserved all other scopes, without claiming an acknowledgment from the former owner. Current task files were claimed as `codex`; existing dirty source was preserved. The [task-specific patch](assets/checkin-modes-2026-12-04/task.patch) compares this task's preimages, not the whole dirty worktree against HEAD.

The initial Antigravity review run `e7784512-0547-4606-acda-32874cb5ce45` is **blocked** because a `read_file` action was denied, although it returned useful findings. That status is not treated as a completed review. Codex independently verified the source and addressed the email-comment and missing-nonce findings.

Antigravity then delivered two scoped UI corrections in run `08a22e78-498a-467e-8d54-3cba76bb35f0`: `LessorPartnerPortal.tsx` and `BookingOrderDetailModal.tsx` now offer both scanner and PIN verification for dual-mode orders, including order detail, live courts and quick actions, with local VI/EN labels. It reported no command access and no claim/build/test/deploy; Codex did not register under its identity. Independent Codex integration validation is recorded below.

Antigravity's earlier handoff reports a Web S3 publication (ETag `3885a4d46ddcd0e467e677275b741d43`, CloudFront `IA27J744PZN0SU8ZTKQL36VNII`) in `deployment-web-2026-12-02.md`. That reported Web publication does **not** include this new V62/backend/template implementation or these later staff UI corrections. Native TypeScript changes are not a native binary release.

## Validation

[Backend acceptance](assets/checkin-modes-2026-12-04/accepted/summary.json): 92 tests, zero failures/errors/skips. This comprises 13 self-contained real-PostgreSQL check-in/HTTP/read-model/outbox cases, 6 mode/renderer/retry tests, 5 local GreenMail MIME cases, 2 PIN security cases, 1 notification-bundle test, 37 payOS regression cases, 14 financial-readiness cases and 14 payment-workflow validation cases. GreenMail is loopback SMTP, despite legacy test names mentioning a mailbox. No message was delivered externally.

[Migration acceptance](assets/checkin-modes-2026-12-04/migration/summary.json): one isolated V61→V62 case. It creates existing MANUAL/PIN rows, migrates, verifies they are unchanged, accepts dual mode on both tables and rejects unknown modes. This does not validate a complete production V55→V62 rollout; the intervening unreleased features require their own release review. The [source verification](assets/checkin-modes-2026-12-04/verification.json) records zero drift from the final tested snapshot and matching main/resource sources for migration testing.

[Staff browser acceptance](assets/checkin-modes-2026-12-04/browser/summary.json): six scenarios over QR-only/PIN-only/dual. Actual React components and the real Web helper are used with fixture APIs; dual order action opens both tabs and switches to the six-digit PIN form. No runtime errors or page overflow. Camera hardware, mixed-group venue quick actions and full authenticated app navigation were not exercised.

Six bilingual previews were generated with the actual compiled renderer. [Four visual/credential checks](assets/checkin-modes-2026-12-04/email-previews/visual-checks.json) confirm no page overflow and correct QR/PIN visibility; four representative screenshots were inspected. This is Chromium preview acceptance, not Gmail/Outlook/Apple Mail client certification.

Checks used existing Node 24 because the default Node 25 installation has a missing simdjson library. Web `tsc -b` / Vite and Mobile `tsc --noEmit` passed; Vite retains the existing large-chunk warning. `git diff --check` passed. No full repository suite or physical camera/native-device acceptance is claimed.

Kết quả kiểm thử đã được lưu trong `docs/assets/checkin-modes-2026-12-04/`; runner cô lập trước đây không còn được giữ trong repository.

## Apple Mail follow-up — 4 December 2026

Acknowledged Antigravity report `061b9aaf-2920-4145-a486-a1d460297384`. The earlier implementation included the QR image both inline and as a separate downloadable PNG. Antigravity reported that iOS Apple Mail displayed the attachment as another large QR below the email card; Codex verified the duplicate MIME construction in source, without independently reproducing the native-client rendering.

`QrTicketEmailService` now uses `MimeMessageHelper.MULTIPART_MODE_RELATED` and keeps only the QR CID inline image for QR_STAFF/QR_AND_PIN. The extra QR PNG attachment was removed. PIN_COUNTER/MANUAL continue to skip QR generation and have no QR MIME part. The footer table cell and domain link now use `white-space:nowrap`, matching the updated supplied design without replacing earlier localization/security changes.

[Follow-up verification](assets/checkin-modes-2026-12-04/apple-mail-inline/smtp/summary.json): **11 tests pass**, zero failures/errors/skips. Actual loopback GreenMail messages assert a top-level `multipart/related`, one HTML part, no `multipart/mixed`, no attachment disposition, exactly one inline brand image, and exactly one QR inline part/HTML CID reference for QR-capable modes. PIN-only/MANUAL messages have the brand image only. Existing HTML escaping, mode isolation, recipient verification and retry checks remain green. These 11 tests overlap the earlier suites and are not added to their historical count.

The [390px footer checks](assets/checkin-modes-2026-12-04/apple-mail-inline/previews/footer-checks.json) verify Vietnamese QR-only, PIN-only, dual and English QR-only previews without page overflow; the domain occupies one line with computed `white-space:nowrap`. Preview images use inert fixture QR data. This confirms MIME and Chromium layout, not a new physical iPhone/Apple Mail acceptance. The source snapshot, preimages and bounded three-file patch are retained under `apple-mail-inline/`. No production deployment or external email delivery was performed for this follow-up.
