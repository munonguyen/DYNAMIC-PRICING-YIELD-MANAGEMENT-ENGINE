# Metered rental — UI contract v0.1 (research preview only)

Owner: Codex, 1 December 2026. This is a proposed additive contract, NOT a deployed API. Do not call invented endpoints or change existing fixed-slot checkout/QR semantics.

## Scope for Antigravity

Build additive, controlled UI components and explicitly marked development previews for customer, staff and lessor on responsive web and React Native iOS/Android. Preserve unrelated uncommitted work. Default production behavior stays unchanged. Do not implement financial mutations, gateway calls, real voucher redemption or a fake payment QR. Use a visible `BẢN XEM TRƯỚC — chưa kết nối thanh toán` banner in all fixture previews. Real components receive server DTOs/callbacks; preview state is fixture-only and labeled.

Allowed paths: new `frontend/src/shared/components/metered-rental/` and `mobile/src/components/metered-rental/`; `frontend/metered-rental-preview.html`; new `frontend/src/previews/metered-rental.tsx`; `mobile/App.tsx` for a development-only environment-gated preview (`__DEV__ && EXPO_PUBLIC_METERED_RENTAL_PREVIEW === '1'`). A new `mobile/src/screens/MeteredRentalPreviewScreen.tsx` is allowed. No changes to package manifests/lockfiles, existing checkout/API/domain/i18n files or payment backend. Match existing components/fonts/palette. Use native/platform accessible controls; no new dependency. No native camera promise from a bundle test.

Claim those scopes yourself with agent-sync. Report completion via bridge with file list, build/typecheck commands, screenshot locations if available, and limitations. Do not await a nested bridge request back to yourself. Codex will review and test independently.

## Required UI

1. Customer booking: `Thuê theo giờ thực tế`, 100,000 VND/hour, starts at 21:00, choose a maximum end/reservation cap; disclose billing unit, minimum, refund policy, and prepayment separately from estimated/final rental price. Example cap four hours => prepayment 400,000, not a fee of zero.
2. Voucher entry with accessible label, Apply/Remove, loading, invalid/expired/minimum-ineligible states and sponsor/eligible scope. A component invokes `onApplyVoucher(code)`, never decides a real code is valid locally. Change/removal clears stale estimate; pending hides final-discount claims. Example fixture `ARENA50`: fixed 50,000 on eligible rental >=200,000; nonstacking, excludes extras. Until settlement show discount as provisional.
3. READY: QR section says `Chờ nhân viên quét để bắt đầu`; fixture preview has a clearly non-scannable placeholder, not a real check-in/payment QR. State requires verified funds and contact. No customer “start billing” mutation.
4. ACTIVE: server start, elapsed estimate, rate, prepaid budget, reserved/hard end and warning before exhaustion. Client timer is display-only. No claim that leaving app, network loss or app background stops billing. Show `Nhân viên quét kết thúc` / staff flow link.
5. Staff: explicit `Bắt đầu thuê` vs `Kết thúc thuê` action, preview and confirmation; never one toggle that changes action on duplicate scan. STOP confirmation contains server statement: start/end, billable duration, gross, provisional/applied voucher, final due, already prepaid, remaining due/refund, refund status. Disabled busy/repeated action, insufficient funds, wrong venue, offline/error handling.
6. Completed: 3h ×100k =300k before voucher, valid 50k =>250k due, 400k prepaid =>150k refundable. Distinguish `Chờ hoàn` / `Đang hoàn` / `Đã hoàn có xác nhận` / `Cần đối soát`. Never say money returned just on STOP or request submission.
7. Lessor settings preview: FIXED_SLOT vs METERED, hourly rate, billing-unit/minimum, max duration, end cap and prepayment requirement. Existing fixed-slot policy remains intact; no save-to-real-backend.

## Shared view semantics (implement local types inside the new component folders)

```ts
type Phase = 'AWAITING_PREPAYMENT' | 'READY' | 'ACTIVE' | 'SETTLEMENT_PENDING' | 'COMPLETED' | 'REVIEW_REQUIRED';
type FundingState = 'NOT_FUNDED' | 'PENDING' | 'VERIFIED' | 'INSUFFICIENT';
type RefundStatus = 'NONE' | 'DUE' | 'PROCESSING' | 'VERIFIED' | 'FAILED';
type VoucherStatus = 'NONE' | 'CHECKING' | 'RESERVED' | 'APPLIED' | 'INVALID' | 'EXPIRED' | 'INELIGIBLE';
interface MeteredRentalView {
  reservationId: string;
  phase: Phase;
  fundingState: FundingState;
  serverTime: string; // ISO UTC, display Asia/Ho_Chi_Minh
  scheduledStartAt: string;
  startedAt: string | null;
  stoppedAt: string | null;
  reservedUntil: string;
  hourlyRate: number; // integer VND
  billingUnitSeconds: number; // proposal: 60
  minimumBillableSeconds: number; // proposal: 60
  prepaidAmount: number; // only actual verified funds, not a pending top-up
  grossAmount: number; // server amount / estimate for ACTIVE
  discountAmount: number;
  amountDue: number; // net total rental charge, before allocating prepayment
  additionalDue: number;
  refundDue: number;
  refundStatus: RefundStatus;
  voucher: { code: string; status: VoucherStatus; message: string; sponsor: 'PLATFORM' | 'VENUE' } | null;
}
```

`billingUnitSeconds=60`: server rounds elapsed seconds up to completed minutes then computes integer VND with HALF_UP once. Snapshot at booking. Clock on client may animate estimates but MUST NOT submit timestamps/price as authoritative. Time may span midnight. Client labels monetary lines independently, never conflate pending funds or refundable funds with available revenue.

## QA expectations

- Web 1440px and mobile browsers 360/390px: no horizontal overflow, all actions visible, inputs usable with keyboard, loading/error/empty voucher states.
- Native typecheck plus both iOS and Android Metro/export bundles. Report explicitly if not run on device/emulator.
- Preview route reachable from Vite dev URL `/metered-rental-preview.html` without authentication or production API requests; dev-only access, never silently exposed as a live booking page.
- UI consumes one authoritative model; fixture state changes must remain in the preview module. No Date.now-based amount settlement in production component.
- Evidence must list exact commands, exit results, URLs/flags used and screenshots. Do not claim a visual review from a compile-only check.
- READY → START must begin with `startedAt=serverTime` and zero elapsed/gross; it must never jump to the 3h30 warning fixture. STOP uses the fixture's authoritative `serverTime-startedAt`, including midnight rollover, and does not mislabel a dynamic STOP statement as a fixed 3-hour preset.
- Mobile-web screenshots must verify the customer, staff, and lessor flows at 360/390 CSS px, including visible controls and STOP-statement values. iOS/Android bundle exports prove Metro compatibility only; do not describe them as camera, device, deep-link, or production-payment acceptance.
- Tests must exercise prepayment pending vs verified, offline/wrong-venue guards, voucher checking/invalid/expired/minimum-spend and voucher removal, STOP/no-voucher, refund still due, and 3h30 settlement arithmetic. A successful STOP creates no claim that a refund has already reached the payer.
- Shared customer and staff components must not use a fixed 3-hour billable fallback when the DTO is missing; show an explicit pending/unknown server statement. While a voucher is only RESERVED, the budget estimate must not subtract a provisional discount as if it were final.
- Final STOP rows with `INELIGIBLE`, `EXPIRED`, or `INVALID` voucher status must display that status instead of labeling the voucher “applied”.
