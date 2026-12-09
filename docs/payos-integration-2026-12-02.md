# payOS-only payment integration — 2 December 2026

Status: implemented in local source. **Disabled by default; not deployed or verified with a live merchant.** No real payment link, bank transfer, webhook registration, payout or refund was created. Private `.env` credentials were not printed, copied into tests or changed.

## Active payment contract

`PAYOS` is the only provider for new online checkout, deposit, full rental payment, remaining balance and commission-debt collection. Web and native Mobile use the same backend contract. The old standalone VietQR, MoMo and VNPAY services, gateway properties, signatures/mappers, callback controllers, customer adapters, accountant QueryDR/refund forms and unused logos were removed. Historical financial rows, migration files and provider labels used to read history remain intact. `LegacyPaymentHistoryRepository` performs read-only cutover checks; it cannot create or confirm a legacy payment.

The implementation reuses booking ownership, frozen rental prices/commission snapshots, tenant policy, real-delivery PHONE OTP/contact proof, hold/inventory, ticket/PIN, staff receipt and balanced-ledger rules. It does not implement regulated custody, automatic bank payouts or automatic refunds. Existing payout/refund request records do not prove a bank movement. Internal ledger account names retain their accounting meaning.

| Method / path (under `/api/v1`) | Authorization | Result |
| --- | --- | --- |
| `GET /payments/providers?groupId=…` | Existing discovery rules | `PAYOS` only when configured and accepted by the venue |
| `POST /payments/payos/create` | Booking owner | Create/resume a pending deposit or full-price attempt |
| `POST /payments/balance/{reservationId}/payos` | Booking owner | Create/resume the remaining balance; `/payments/payos/balance/{reservationId}` is also accepted |
| `GET /bookings/{reservationId}/payment-status` | Booking owner | Persisted financial and booking state; no gateway write |
| `POST /payments/payos/webhook` | Verified payOS signature | Validate and reconcile a signed bank event |
| `GET /payments/payos/readiness` | Platform ADMIN / ACCOUNTANT | Configuration booleans only; does not authenticate to payOS |
| `GET /payments/payos/review` | Platform ADMIN / ACCOUNTANT | Up to 100 unresolved exceptions |
| `PATCH /payments/payos/review/{id}` | Platform ADMIN / ACCOUNTANT | `{ "note": "…" }`, 1–500 characters; records a note and closes the queue item without changing money |
| `POST /tenants/{id}/commission-debt/qr` | Venue MANAGER / platform ADMIN | payOS QR for current commission debt; confirmed once through the same signed webhook |

The create body is `CreateQrPaymentRequest`: reservation ID, amount, customer name/phone, optional verified profile email, VAT fields and booking note. The amount must match the frozen deposit or full rental price; `FULL_PREPAY` requires full payment. Client verification flags cannot authorize checkout.

Responses use `BookingPaymentStatus`: `paymentQr.payload`, signed receiving-account details in `paymentQr.transfer`, and `paymentUrl`. Balance fields are under `balancePayment`. The hosted URL is restricted to HTTPS `pay.payos.vn`. Bank QR codes are not court-entry tickets. Browser return/cancel parameters never confirm collection; clients poll the authenticated status endpoint.

## Integrity and cutover behavior

- Raw webhook input is limited to 64 KiB and strict UTF-8. Duplicate JSON keys, trailing data, unsupported types, unsafe integers and ambiguous signature values are rejected. The complete signed wire `data`, including supported unknown scalar fields, is verified before extracting business fields. Comparison uses constant-time HMAC-SHA256 verification. The official published signature vector is tested independently of the HTTP fixture.
- Events bind to a persisted channel fingerprint, numeric order, payment-link ID, receiving account, currency, amount, bank reference and Vietnam timestamp. A signed success event and a registered payment are required; the callback cannot choose another tenant/reservation.
- The attempt is saved before bank HTTP. Network requests run outside database transactions. A database lease serializes creates. A lost/uncertain response remains pending; recovery queries the same numeric order before retrying that same order. Official lookup code `101` is treated separately from authorization/rejection errors. No fallback to another gateway/account occurs.
- Initial QR expiry is bounded by the hold and play window. An expired balance or commission link can be replaced only after a signed lookup proves `EXPIRED`/`CANCELLED` and zero collected amount. A local timer alone cannot authorize a second collection or cash receipt.
- Reservation/tenant locks, a unique channel/reference pair and a canonical payload digest prevent duplicate ledger entries. Identical webhook retries are idempotent; changed replays are rejected. Wrong account/link/currency/amount, unknown orders, extra transfers and late/unavailable bookings are queued for review without reopening or crediting the booking incorrectly.
- Commission repayment debits gateway clearing and credits venue payable once. It does not send money to the lessor. A changed debt amount or mismatched transfer requires reconciliation.
- New online attempts and direct confirmation remain blocked when the same reservation has an unresolved historical gateway attempt. Historical rows are neither relabelled as payOS nor marked paid during migration.
- New migrations are `V52__payos_collection.sql` (links/events/sequence) and `V53__payos_only_checkout.sql` (tenant provider defaults/acceptance). They were exercised only on disposable databases. Earlier migration history is unchanged.

## Activation after a reviewed release

The root `.env` is imported by Spring. Deployment needs its own secure backend environment. Copy names from `.env.example`; do not add payment secrets to `VITE_*` or `EXPO_PUBLIC_*` variables.

```dotenv
PAYOS_ENABLED=false
PAYOS_CLIENT_ID=<new channel Client ID>
PAYOS_API_KEY=<new API Key>
PAYOS_CHECKSUM_KEY=<new Checksum Key>
PAYOS_RETURN_URL=https://arenapulse.online/checkout
PAYOS_CANCEL_URL=https://arenapulse.online/checkout
```

1. Replace the API/Checksum keys exposed in the earlier screenshot before live use. The checksum key must have at least 32 characters. Readiness only checks configuration completeness.
2. Reconcile outstanding legacy payment links and plan the old callback cutoff before deploying removal of their routes. Obtain actual bank evidence for unresolved historical items; do not convert pending attempts into success or silently create replacement collections.
3. Review the release against the actual production JAR and migration manifest. The shared worktree contains other uncommitted work; its base Git commit does not identify a deployable release. Coordinate V50/V51/V52/V53 ordering through Flyway; do not enable out-of-order migration to bypass release review. Preserve the order sequence on backup/restore and use one merchant channel per authoritative database.
4. Deploy the reviewed backend and matching Web/Mobile contract, configure new secrets, intentionally enable `PAYOS_ENABLED=true`, and restart. The backend uses the fixed official `https://api-merchant.payos.vn` origin and does not follow redirects.
5. Register the deployed public HTTPS webhook in payOS:

   ```text
   https://arenapulse.online/api/v1/payments/payos/webhook
   ```

6. With separate authorization, verify one controlled payment end to end and reconcile it with actual receiving-bank records. QR display, a browser redirect and fixture success do not prove live settlement. This task did not perform those production actions.

payOS testing uses its production API for real transactions. Automated acceptance here uses signed in-process fixtures and disposable loopback PostgreSQL instead.

## Validation and coordination

The default isolated suite results are retained in `docs/assets/payos-2026-12-02/`; its one-off runner has been removed from the repository.

The historical runner snapshots `pom.xml` and `src`, excludes `.env`, strips payment/mail/Spring credential environment variables, starts disposable PostgreSQL, runs tests and packages the JAR. It records source hashes/drift and shuts down the database. Configure the PostgreSQL executable directory through `ARENA_PG_BIN` if necessary. `ARENA_PAYOS_TESTS` selects extra suites; `ARENA_PAYOS_REPORT` gives their separate summary filename. `ARENA_PAYOS_SOURCE_ROOT` is a diagnostic preview override and is explicitly labelled as such in its report.

See `assets/payos-2026-12-02/verification.json` and the final JUnit summaries for exact outcomes. Final results: 111 passed, one opt-in browser case skipped, and successful backend packages; Web production build and native TypeScript passed. The separately owned `MeteredRentalServiceTest` has one Mockito unused-stub error at line 144 (two other cases pass); its owner was notified, so this is not a claim that the entire dirty worktree test suite is green. The core suite uses real Spring controllers, contact guards, PostgreSQL transactions/migrations and finance ledger, with only external HTTP/SMS/SMTP/session boundaries replaced by fixtures. Broader role-play exercises court ticket/PIN/tenant/cash guards. Physical bank applications, a real camera and production settlement are separate acceptance steps.

Antigravity supplied read-only architecture/UI findings (receipts `74f1c183-d0c4-44e2-ad38-f9258544d726`, `a608b9f8-2c2f-4c05-810e-527764421293`); it did not edit or run tests. The four shared dependency hunks in `BookingOrchestratorService`, `CheckInService`, `InventoryService` and `PaymentRepository` were first compiled in an explicitly marked preview, then applied after unchanged-preimage checks to unblock the two concurrent Codex tasks. The other metered behavior and its reservation were preserved. Peer messages were queued; a VS Code hosted thread could not be awakened through the local daemon. No peer acknowledgment is implied by that queue receipt.

A pre-existing JDBC JSON `?` operator in the partner-balance query was interpreted as a fourth bind parameter. Commission acceptance exposed it; the query now uses equivalent `jsonb_exists` semantics. PIN tests retain their failed-attempt/lockout assertions and avoid depending on the active language of an error message.

## Primary references checked on 2 December 2026

- [payOS API](https://payos.vn/docs/api/) and [OpenAPI specification](https://payos.vn/docs/redocusaurus/payos.yaml).
- [Webhook signature verification](https://payos.vn/docs/tich-hop-webhook/kiem-tra-du-lieu-voi-signature/).
- [Official Java SDK](https://github.com/payOSHQ/payos-lib-java), inspected at `b4e380c04490e153e7f539e4a8c66d830ff3f946`. The implementation uses the existing Java HTTP/Jackson/JCA dependencies to avoid introducing a conflicting SDK dependency.
- [payOS testing environment](https://payos.vn/docs/moi-truong-test/).
