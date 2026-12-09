# Internal finance and operations — 4 December 2026

Local source fixes and the Antigravity UI handoff were integrated and checked on isolated fixtures. **96 backend tests passed**, zero failures/errors/skips, plus TypeScript/Vite and **16 React browser scenarios** (Vietnamese at 390px, English at 1440px). This is not a production release or evidence of real bank collection, refund or payout.

## Production boundary

The earlier read-only observation at **13:57 UTC+7 on 4 December** recorded active backend SHA-256 `28751ac0538bfc03730943edf8014a7707e230b932222adca957d2d43d45d183`, schema **V55**, no unbalanced journals, no online SUCCESS rows missing gateway proof, no pending payOS/review rows and zero enabled METERED groups. See [aggregate evidence](assets/internal-finance-readiness-2026-12-04/production-readonly.json) and the [exact backend release](deployment-error-code-2026-12-03.md). These observations do not prove any new local fix is deployed or that real delivery/settlement works.

The repository contains substantial pre-existing uncommitted work, including V56–V61 and customer refund/complaint/contact changes. The current diff against HEAD mixes those changes with this task. No blanket checkout, commit, migration, deployment, production callback or financial write was performed here. Do not deploy this worktree by assuming HEAD identifies its contents.

## Corrected behavior

| Trigger | Result after correction |
| --- | --- |
| Retry an already recorded payout, including after the available balance is exhausted or the request becomes SETTLED | Read the durable settlement receipt before mutable bank/balance eligibility checks. Preserve its journal, timestamp, amount and remaining-balance snapshot; no second posting. |
| Reuse the bank reference with a different amount, request, period or note | HTTP 409; no second payout. A journal missing its receipt also requires reconciliation. New payouts still require verified bank details and sufficient available funds under the existing tenant lock. |
| STAFF opens the second hour of a rental or a day following its start | Operational orders use the full reservation end. Legacy rows without `slot_end` derive it from the group slot length and reservation duration. The overnight union no longer depends on the first time-slot row overlapping today. |
| ADMIN filters resource groups by tenant | Bind tenant UUID after the language arguments, matching the SQL placeholders. |
| A payment/refund is confirmed on a different day from the reservation lifecycle event | Period online collection and daily collected/refunded amounts use `payment_confirmation_facts.financially_confirmed_at`, grouped in Asia/Ho_Chi_Minh, independently of order events. Days containing only cashflow are included. Unverified and other-tenant payments are excluded. |
| A booking has multiple reservations and only one receives a refund | Attribute verified refund clearing entries by reservation and tenant. A refund for one rental no longer appears against its siblings. Confirmation proof and a clearing ledger entry are required for a paid-refund figure. |
| STAFF lists several rentals sharing one booking collection | Allocate the booking collection over the rental prices using cumulative integer allocation ordered by reservation UUID. The sum preserves every dong, including fractional shares, instead of showing the whole booking amount on each row. This is a reporting allocation, not separate bank receipts for each rental. |
| Finance tries to close an unresolved payOS review item using only a note | HTTP 409; the item stays unresolved and visible. The UI disables that unavailable completion action. No note is silently saved or claimed to settle the money. |

Order counts, GMV and order-level details retain their reservation-event basis; partner/sport/order allocations are not interchangeable with period cashflow. Commission remains based on the frozen rental policy and ledger recognition, with existing legacy handling preserved. Estimated counter balances are not receipts. This change does not create a financial-resolution workflow for unallocated payOS funds: allocation/refund evidence and its transaction contract remain future work.

## Verification and reproducibility

[Verified backend summary](assets/internal-finance-readiness-2026-12-04/source-verified/summary.json):

| Suite | Passed |
| --- | ---: |
| InternalAccuracyRegressionTest | 12 |
| RoleHttpRegressionTest | 13 |
| InternalFinanceReadinessIntegrationTest | 14 |
| PayOsCollectionIntegrationTest | 37 |
| CustomerRefundIntegrationTest | 8 |
| CustomerComplaintIntegrationTest | 12 |
| Total | **96** |

The recorded verification used a frozen source snapshot and disposable loopback PostgreSQL 18 with external services disabled; the one-off runner has been removed from the repository. [Source verification](assets/internal-finance-readiness-2026-12-04/source-verification.json) matches all **702 source/resource/test files** against the tested snapshot. Existing 6-case and 10-case payout/operation evidence is retained; these overlapping runs are not added to the total.

The [pre-fix reproduction](assets/internal-finance-readiness-2026-12-04/source-cashflow-repro-resumed/summary.json) exposed confirmation-day/refund attribution and note-only closure failures. One new additional-transfer test initially queried a literal reference despite the fixture helper appending the reservation ID; its lookup was corrected to use the actual emitted reference. The final additional-transfer/repeated-webhook case passes and retains the unresolved queue item without another payment/journal.

An expanded [97-test run](assets/internal-finance-readiness-2026-12-04/source-final/summary.json) also attempted `MultiHourBookingAndHorizonIntegrationTest`. Its sole case stops at line 47 selecting a user from an empty database, before application requests. The same failure was reproduced against the earlier frozen source in [baseline evidence](assets/internal-finance-readiness-2026-12-04/legacy-multihour-fixture-baseline/summary.json). That existing demo-seed-dependent test was not changed or counted as passing. Current full-duration/overnight behavior is covered by the self-contained readiness tests. The full repository suite is not claimed green.

The final backend and browser results remain in `assets/internal-finance-readiness-2026-12-04/`; the one-off runner has been removed.

[Web build evidence](assets/internal-finance-readiness-2026-12-04/web-build.json) records successful TypeScript project build and Vite build. The default Node 25 executable failed to load its missing simdjson dylib; checks used the already installed Node 24 by absolute path without altering the installation. Vite still reports large chunks.

## Antigravity integration

Antigravity edited seven internal Web components for ACCOUNTANT, ADMIN, STAFF and LESSOR, then corrected the payOS completion UI, signed monetary displays and the difference between estimated counter balances and actual server receipts. See its [UI handoff](internal-role-ui-2026-12-04.md). Shared types/locales/manifests and backend remained outside that delegation.

Bridge runs `461af9a1-27b8-4643-8581-4d5043d909d0` and `57eec6fd-05b0-4207-b68a-652a88624e2a` returned concrete file handoffs. Antigravity reported it could edit files but could not run commands in headless mode, so its own claim/build/browser checks were not performed. This limitation was not bypassed and Codex did not claim its identity. Codex ran the integration build and browser checks separately. Earlier queued KYC/capacity reports were acknowledged; their implementation/deployment remains a separate task.

The [browser evidence](assets/internal-finance-readiness-2026-12-04/browser/summary.json) renders actual components with fixture APIs: unresolved/empty payOS queue, accountant partial reconciliation failure with negative revenue, ADMIN empty dashboard and analytics failure, STAFF receipt totals, LESSOR wallet failure, and the read-only order modal. All 16 scenarios have no page overflow or runtime exceptions. Four representative screenshots were visually inspected. The cached Chromium runs under a throwaway profile without a debug endpoint; no signed-in browser, public API or banking operation is used. These are component/state checks, not full authenticated application, physical-device or production acceptance.

After the final payOS banner wording change in bridge run `b656c94b-c44f-4cae-9556-54b521fae13f`, TypeScript/Vite passed again, the four affected payOS scenarios [passed again](assets/internal-finance-readiness-2026-12-04/browser/copy-final-summary.json), and the updated screenshot was inspected. These repetitions are not added to the 16 unique scenarios.
