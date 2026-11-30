# ArenaPulse project continuity

This repository implements ArenaPulse at https://arenapulse.online.

For Android/Google Play build, release, layout-quality, or policy work, read [Android Play readiness, 1 December 2026](docs/android-play-readiness-2026-12-01.md). It records the current Expo/Play requirements and mobile source findings; refresh current Play policy before a later submission.

Before continuing payment, booking, check-in, commission, wallet, refund or deployment work, read:

- [Current system and payment handoff, 30 November 2026](docs/arena-current-system-2026-11-30.md).
- [Rental payment workflow](docs/rental-payment-workflow.md).
- [Research on QR recipients, collection and settlement](docs/payment-fund-flow-research-2026-11-30.md). This is a proposed business/financial structure, not evidence of a live escrow contract. Do not infer regulated custody or delayed settlement capability from QR generation, a DB flag, or sandbox credentials.
- [Verified checkout contacts and OTP delivery](docs/checkout-contact-verification.md). New customer holds remain HELD until contact validation and the payment/direct-confirmation conditions pass. The latest local source requires a real-delivery verified email matching the checkout email; phone verification cannot substitute. This email-only rule is recorded in section 23 of the handoff and is **not in the deployed V45 backend**. The deployed contact-proof behavior and missing live OTP credentials are described in the deployment report. Never trust client verification flags or sandbox OTPs.
- [USER/STAFF payment and QR acceptance, 30 November 2026](docs/payment-roleplay-acceptance-2026-11-30.md). Keep QR nonce/tenant binding and cash-receipt guards. The isolated browser/bank fixtures are not proof of live bank settlement or physical camera acceptance.
- [Internal role data aggregation audit, 30 November 2026](docs/internal-role-data-audit-2026-11-30.md). That report is the pre-fix baseline with 10 financial/analytics read-model discrepancies. Later uncommitted source fixes have separate evidence in `docs/assets/internal-role-fixes-2026-11-30/`: all 25 audit expectations and all 120 tests in the recorded selected Maven run passed on disposable PostgreSQL. These fixes have no deployment manifest; do not describe them as production behavior.

The handoff distinguishes source-code behavior, verified deployment observations, and unresolved work. Refresh observations when changing the relevant implementation. The five original user-supplied workflow diagrams are retained under `docs/assets/payment-workflow/`.

Read the handoff's opening status and latest dated section before its historical observations: earlier “not deployed” notes were superseded by the V45 deployment and subsequent frontend-only releases. Compare the deployment report and release manifests; never infer that the base Git commit alone identifies the deployed, uncommitted worktree. The December 1 public recheck is recorded in `docs/assets/handoff-2026-12-01/public-state.json`. OTP contact-verification evidence is separate from consent to escrow rules: the latter remains a UI checkbox without a persisted backend acceptance record. Sandbox gateway availability is not evidence of live collection or settlement.

Keep booking confirmation, money collected, and partner disbursement as separate facts. Payment QR display and browser redirects are not evidence of collection. For new reservations, rental commission uses the frozen rental price and commission rate, including rentals collected entirely at the venue. Preserve the legacy fallback for reservations without that snapshot until an explicit migration is designed.

For customer-facing direct-payment UI, show the full frozen rental price (for example, 260,000 VND) with “thanh toán trực tiếp tại sân”, including the choice, summary, confirmation and conditions. Do not present 0 VND as the rental amount just because no online payment is collected. Keep the actual collected amounts and staff-receipt requirements unchanged.

Use isolated test databases and sandbox payment fixtures for verification; do not simulate callbacks against the public deployment as part of routine tests.
