# Internal Role Web UI Audit & Upgrade Handoff — 4 December 2026

> [!IMPORTANT]
> **Scope & Verification Status (Local Source Only — No Deployment / No Production Writes)**
>
> - **Active assignment:** Codex → Antigravity bridge message `45bf4bbd-6c15-40a4-bb50-db2629114870` (resuming interrupted run `78468fcf`), followed by final business integration corrections in `04c4c6a5-91b5-469d-a5b2-f24278206d64`.
> - **Command execution & bookkeeping blocker:** Per [codex-antigravity-sync-2026-12-01.md](codex-antigravity-sync-2026-12-01.md), headless Antigravity turns do not have terminal command approval (`denied_actions: command`) and must not bypass permissions. Consequently, Antigravity task bookkeeping in `scripts/agent-sync.py` remains **unregistered** (Codex cannot claim as `antigravity`), and `tsc`, Vite `npm run build`, and Playwright fixture screenshots (`docs/assets/internal-role-ui-2026-12-04/`) were **not executed** in this turn. Codex runs `tsc`/Vite and validation. All prior dirty files were preserved without checkout/revert.
> - **Production boundary:** This work modifies local frontend source only. Deployed production runs schema `V55` (see [deployment-web-2026-12-02.md](deployment-web-2026-12-02.md)) and does not expose local `V56–V58` complaint/refund-receipt endpoints. No backend Java/SQL, shared types/API, shared i18n JSONs, package manifests, customer `USER` pages, or `mobile/` files were edited under this assignment.

---

## 1. Allowed Files Upgraded (7 Web Internal Portal Components)

### 1.1 Accountant — `frontend/src/web/roles/accountant/components/AccountantAuditPortal.tsx`
- **Honest sync & unknown-reconciliation states:**
  - `loadAllRevenueData` now tracks `partialLoadIssues` instead of silently swallowing rejected sub-requests, clears `revenueReport` / `reconciliation` to `null` on failure, and shows an explicit amber warning banner with a Retry control.
  - Replaced default-`true` `isLedgerBalanced` with `ledgerBalanceState: boolean | null`. When reconciliation is unloaded, Hero and Sidebar show neutral **"Chờ đồng bộ sổ cái" / "Ledger sync pending"** and `—` instead of `0₫` or a false balanced badge.
  - Fixed Hero Tax headline value to display `formatVnd(headlineVat)` (respecting `isTaxUnconfigured`) instead of `headlineNetAfterVat`.
- **External bank payout recording clarity (never implies automated bank transfer):**
  - Replaced `<Send />` + "Settle & Pay" actions with `<FileCheck2 />` + **"Ghi nhận đã chuyển khoản" / "Record external transfer"** and **"Ghi sổ khoản đã chi" / "Record bank payout"** (and removed the now-unused `Send` import).
  - Replaced blocking `window.prompt` on payout-request rejection with an accessible inline reason input, confirm/cancel controls, and `rejectBusy` double-submit guard.
  - Upgraded both Payout and VAT modals with `role="dialog"`, `aria-modal="true"`, `aria-labelledby`, `Escape` key closing, `max-h-[90dvh] overflow-y-auto`, `grid-cols-1 sm:grid-cols-2`, explicit amber recording-only external bank transfer disclaimer, required UNC reference with localized placeholder, `htmlFor`/`id` bindings, and `min-h-11` controls.
- **Signed actual monetary values preserved (integration correction `04c4c6a5`):**
  - Removed `Math.max(0, ...)` clamping on actual reported `headlineNetAfterVat = headlineRevenue - headlineVat`, and on actual displayed net revenue/profit after gateway fees (`headlineRevenue - revenueReport.estimatedGatewayFeeCost` and `headlineNetAfterVat - revenueReport.estimatedGatewayFeeCost`).
  - Preserved negative sign display on `headlineVat` (Sidebar & Waterfall Step 4) and `p.realizedCommission` in Partner Settlement (no longer clamping negative commission reversals to `0₫` or double-negating `--`).
  - Kept the interactive break-even simulator (`simResult`) completely separate and unchanged.
- **Responsive `390px`/`1440px` tables, forms & accessibility:**
  - Added `min-w-[960px]` / `min-w-[980px]` / `min-w-[760px]` + `tabular-nums` inside `overflow-x-auto` containers on Partner Settlement, Order Revenue Sheet, and Double-Entry Ledger tables, plus an explicit empty row on the filtered Double-Entry Ledger table.
  - Converted `COMMISSION_RULES` form rows from `grid-cols-2` to `grid-cols-1 sm:grid-cols-2` with `min-h-11` inputs.
  - Made `AUDIT_TRAIL` search responsive (`w-full sm:w-auto sm:min-w-[260px]`) and replaced clickable `<div onClick>` audit rows with keyboard-accessible `<button type="button" aria-expanded={open}>`.
  - Added `role="alert"` / `role="status"` on error/success banners and `min-h-10 min-w-10` dismiss targets.

### 1.2 Accountant — `frontend/src/web/roles/accountant/components/PayOsReviewPanel.tsx`
- **Truthful unresolved-review state (integration correction `04c4c6a5`):**
  - Because the backend now returns HTTP `409` for every unresolved `REVIEW_REQUIRED` closure (no note-saving endpoint or allocation/refund evidence workflow exists yet), removed the misleading save-and-close form, `closePayOsReview` submit handler, and optimistic row removal.
  - Replaced the row action with a disabled button (`disabled` / `aria-disabled="true"`: **"Cần quy trình xử lý tài chính" / "Financial resolution required"**) plus a plain-language operator status banner (polished in `3cfc2a6c` to avoid exposing HTTP `409`, `REVIEW_REQUIRED`, or endpoint details) explaining that unresolved funds require Finance verification with allocation/refund evidence and remain open because completion is not yet available in this panel.
- Kept manual **Refresh queue** (`min-h-11`), queue count badge (`tabular-nums`), `role="status"` loading state, stale-snapshot warning on poll failure, empty-state container, and readable `min-w-[680px]` table layout.

### 1.3 Admin — `frontend/src/web/roles/admin/components/AdminPlatformDashboard.tsx`
- **Removed fabricated / fallback metrics:**
  - Removed hardcoded `+12.4%` momentum fallback (`momentumPct: number | null`, renders `—` when `<4` days or zero baseline).
  - Removed hardcoded `10.0%` take-rate fallback (`takeRatePct: string | null`, renders `—` when `grossGmv <= 0`).
  - Fixed `100%` court share when total series revenue is `0₫` (now renders `0%` bar and `—` labels when `seriesRevSum === 0`).
  - Stopped defaulting `customerRefunds` to `0` when `reconciliation` is `null` (renders `—`), and separated `withdrawableBalance` clearly as **Partner available balance** distinct from held escrow and customer refunds.
  - Fixed `isLowTier` to recognize backend `'OFF_PEAK'` alongside `'LOW'` and `'THẤP ĐIỂM'`.
- **Honest sync telemetry & responsive layout:**
  - Replaced misleading `"Session-Synced Data"` / hardcoded `"✓ Real-time"` indicators with truthful `Live API` vs `Snapshot` labels tied to `isLiveDb`.
  - Wrapped the hourly occupancy bar chart in `overflow-x-auto` with `min-w-[520px]` so columns do not crush at `390px`.
  - Added `min-w-[680px]` and an empty-state row to the Court Performance table, plus explicit disclosure notes when Top-6 partners or Top-7 court groups truncate longer lists.

### 1.4 Admin — `frontend/src/web/roles/admin/components/AdminExecutivePortal.tsx`
- Added `analyticsLoading` and `analyticsError` states with an explicit `role="alert"` error + **Retry** card when `fetchPlatformAnalytics` fails (instead of silently hiding the dashboard).
- Fixed Operations nav badge to reflect published/total court groups (`publishedCount/totalGroups`) instead of `totalProviders`.
- Removed double-colon (`::`) punctuation on the hero session badge.
- Fixed Sidebar and Finance Ledger double-entry badges so `needsCheck` uses amber and unloaded `reconciliation` uses neutral slate instead of green.
- Replaced misleading `"Session Synced"` footer text when `!accountsLive` with an amber warning (`Account directory not synced` / `Chưa đồng bộ danh sách tài khoản`).
- Added `role="status"` + `aria-live="polite"` on toast notifications and an empty-state card in the Commission Schedule list when `tenants.length === 0`.

### 1.5 Staff — `frontend/src/web/roles/staff/components/VenueOperationsDashboard.tsx`
- **Separated verified online collections from order-level counter estimates (integration correction `04c4c6a5`):**
  - Verified against [marketplace.ts](../frontend/src/shared/types/marketplace.ts) that `LessorBookingOrder` carries `remainingAtVenue` (not an authoritative `counterCollected` field), while `VenueOperationsSnapshot.counterRevenue` provides server-reported counter totals in the top KPI cards.
  - Updated `channelMix` so neither `COMPLETED` nor `CONFIRMED` `remainingAtVenue` is claimed as actual collected counter revenue: `COMPLETED` orders render as **Estimated counter balance (completed — unverified)** / **Phần tại quầy ước tính (đơn hoàn tất — chưa xác nhận thu)**, and `CONFIRMED` orders render as **Outstanding at counter (not yet collected)** / **Còn phải thu tại quầy (đơn chưa nhận sân)**, accompanied by an explicit explanatory note distinguishing server-reported counter receipts in the top cards from order-level remaining balances below.
  - Hid zero-volume legacy payment rows (`VIETQR`, `MOMO`, `VNPAY`) when `amount === 0`, keeping `payOS (verified online)` prominent.
- **Honest totals & time-band accuracy:**
  - Fixed `resolveOrderHour` to return `null` instead of silently bucketing missing hours into `18:00` (`EVENING`), and corrected the `16–19h` band label locally to **Early evening** / **Chiều tối**.
  - When `data.totalRevenue` is absent, explicitly tagged the fallback `data.revenue[key]` figure as **(online only) / (chỉ online)** and replaced `break-words` with `tabular-nums` so VND amounts do not split mid-digit.
  - Raised the refresh icon button to `min-h-11 min-w-11`.

### 1.6 Staff — `frontend/src/web/roles/staff/components/BookingOrderDetailModal.tsx`
- Added optional `allowEditAddOns?: boolean` (default `true`; passed as `false` by `LessorPartnerPortal` because add-on editing after confirmation is unsupported by the backend).
- Eliminated the false `"Saved"` (`savedAddOnsNotice`) banner when add-on editing is unsupported: steppers are disabled, the Save button is hidden, and a clear read-only counter-reference note is displayed.
- Raised quantity `+/-` stepper buttons from `28×28px` (`h-7 w-7`) to `40×40px` (`h-10 w-10`).

### 1.7 Lessor — `frontend/src/web/roles/lessor/components/LessorPartnerPortal.tsx`
- **Separated held escrow vs withdrawable balance & removed unpaid-hold inflation:**
  - Relabeled Overview KPI Card 2 from misleading "Available balance for payout" to **Held in Escrow (pending release)** with a separate line displaying **Available to request** (`escrowWallet ? formatVnd(escrowWallet.withdrawableBalance) : '—'`).
  - Excluded unpaid `HELD` orders from the local gross revenue fallback (`CONFIRMED` and `COMPLETED` only).
  - Replaced fabricated `?? 4` physical-court count fallback with `l.totalUnits ?? l.upcomingSlots[0]?.totalCapacity ?? 0`.
  - Removed unconditional `✓` prefix on header entity badge unless `activeProvider.verified` is `true`.
- **Wallet error handling, payout truthfulness & responsive fixes:**
  - Added `escrowWalletLoading` and `escrowWalletError` with a `role="alert"` error + **Retry wallet sync** banner in the Escrow Wallet tab; renders `—` instead of `0₫` or permanent `"Đang đồng bộ..."` when wallet loading fails.
  - Aligned minimum payout request toast copy (`1,000 VND`) with the actual `amt < 1000` validation and added an upper-bound check against `escrowWallet.withdrawableBalance`, plus an explicit note that payout requests are reviewed by Finance and transferred externally with a bank reference.
  - Styled the `generateDebtQrBtn` (`min-h-10` amber button) and wrapped the QR card cleanly.
  - Overrode the broken VI `"Thay ảnh"` label on the QR/PIN mode toggle locally with **"Đổi chế độ" / "Switch mode"**.
  - Updated the create-staff form to `grid-cols-1 sm:grid-cols-2` for `390px` viewports, added `role="status"` on the global toast banner, and passed `allowEditAddOns={false}` to `BookingOrderDetailModal`.

---

## 2. Transparent Note on Prior Interrupted Run (`78468fcf`)

Before the server restart and narrowed scope in message `45bf4bbd-6c15-40a4-bb50-db2629114870`, the earlier broader assignment (`20e31f81`) had already edited 6 additional files on disk under `frontend/src/web/roles/`:
- `frontend/src/web/roles/accountant/components/CustomerRefundPanel.tsx`
- `frontend/src/web/roles/accountant/components/ComplaintReviewPanel.tsx`
- `frontend/src/web/roles/admin/components/AdminAccountManager.tsx`
- `frontend/src/web/roles/admin/components/AdminPartnerGovernance.tsx`
- `frontend/src/web/roles/admin/components/AdminKycReviewPanel.tsx`
- `frontend/src/web/roles/moderator/ModeratorTrustCenter.tsx`

**No edits were made to any of these 6 files after `45bf4bbd` or `04c4c6a5`, and all prior dirty files were preserved without checkout/revert per `04c4c6a5`.**

---

## 3. Read-Only Handoff Notes (Untouched Files & Backend Boundary)

### 3.1 Backend / Financial Correctness (Owned by Codex — No Frontend Substitutes Added)
- **Payout same-reference replay, staff multi-hour/overnight occupancy, filtered `/admin/resource-groups` SQL parameter ordering, confirmed cashflow date/refund attribution, and unsafe payOS closure** remain server-owned by Codex. Frontend changes strictly preserve existing API payloads and clarify recording-only / note-only semantics.

### 3.2 Codex-Owned `mobile/src/screens/AccountantPortalScreen.tsx` (Read-Only Review — Untouched)
Held by legacy claim `codex-internal-fix-01a23ad2`. Notable UI/safety gaps observed during read-only audit for future alignment:
1. Contradictory UNC copy (`uncSub` tells staff to leave blank to auto-generate while `handleDisburse` rejects blank input).
2. One-tap payout action buttons without confirmation modal, recording-only bank-transfer disclaimer, or double-submit lock.
3. `handleRejectPayout` reuses the UNC reference input as the rejection reason.
4. Missing i18n key `accountantPortal.defaultPayOsNote` sent verbatim to the backend.
5. Silent `.catch(() => [])` on disputes, `0₫` display on load failure, synthetic `VAT-...` generation, and silent `.slice(0, 25)` truncation.

### 3.3 Deferred Shared i18n Fixes (Untouched by Scope Rule)
Local VI/EN overrides were applied inside the 7 allowed components so shared locale JSONs remained untouched. When shared i18n is next owned, fix:
- `vi.json`: `lessorExtra.portal.inventory.changeTag` (`"Thay ảnh"` → `"Đổi chế độ"`), `lessorExtra.portal.toasts.minPayoutError` (`50,000` vs `1,000`), `opsExtra.moderator.trustCenter.common.mute24h` (replace slang `"Khóa mõm 24h"` with `"Tạm khóa đăng bài 24h"`).
- `en.json`: swapped `firstNameLabel`/`lastNameLabel` in `opsExtra.admin.accountMgr`, `"Late evening"` for `16–19h` in `opsExtra.staff.opsDashboard.timeBand.EVENING`.

---

## 4. Required Verification Commands (Blocked in Headless Runner)

Run in an interactive terminal with command permissions (or by Codex during integration):

```bash
# 1. Inspect exact workspace diff & decide on the 6 pre-narrowing files
git status --short
git diff --stat

# 2. TypeScript type-check & production Vite build (Web)
cd frontend && npx tsc --noEmit && npm run build

# 3. Fixture-based responsive visual verification (390px & 1440px, local mock/isolated backend only)
# Save screenshots to docs/assets/internal-role-ui-2026-12-04/ after verifying each portal tab.

# 4. Agent sync bookkeeping (blocked in headless mode)
python3 scripts/agent-sync.py status
```
