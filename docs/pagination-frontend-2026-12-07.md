# Frontend Pagination Integration & Web Consumer Report (2026-12-07)

**Owner:** Antigravity (Frontend Web scope)  
**Coordinate with:** Codex (Backend additive `/page` routes, SQL pagination/filtering, build & browser verification)  
**Status:** Strict fail-closed `normalizePageResponse` enforced + all **21** confirmed additive `/page` adapters implemented + all authorized Web tables wired locally. Zero edits to `marketplaceApi.ts`, global shared domain types (`shared/types/marketplace.ts`), global locale files (`vi.json`/`en.json`), backend, mobile, lockfiles, env, or deployments.

---

## 1. Critical Infrastructure Hardening Applied

1. **Strict fail-closed envelope validation ([pagination.ts](file:///Users/munonguyen/Downloads/DYNAMIC-PRICING-YIELD-MANAGEMENT-ENGINE/frontend/src/shared/types/pagination.ts)):**
   - `normalizePageResponse` rejects raw arrays, non-objects, non-array `items`, missing or non-safe-integer `page`/`size`/`totalElements`/`totalPages`, `size` outside `1..100`, non-boolean `hasNext`/`hasPrevious`, `items.length > size`, `items.length > totalElements`, non-empty `items` when `totalElements === 0` or `page >= totalPages`, `items.length > Math.min(size, totalElements - page * size)` on in-range pages, `totalPages !== (totalElements === 0 ? 0 : Math.ceil(totalElements / size))`, `hasNext !== (totalPages > 0 && page + 1 < totalPages)`, and `hasPrevious !== (page > 0)`.
   - Never defaults `totalElements` to `items.length` or fabricates missing pagination metadata.
2. **Render-time scope & filter identity gating ([usePaginatedQuery.ts](file:///Users/munonguyen/Downloads/DYNAMIC-PRICING-YIELD-MANAGEMENT-ENGINE/frontend/src/shared/hooks/usePaginatedQuery.ts)):**
   - Stores `dataState: { scope, resetKey, response }` and `errorState: { scope, resetKey, cause }` and gates rendered rows/errors/page strictly by current `(normalizedScope, combinedResetKey)` identity so previous-tenant or previous-filter rows never flash for even one frame.
   - Rejects stale async responses/errors via `mounted`, `signal.aborted`, `seq === requestSeqRef.current`, and captured scope/resetKey identity checks.
3. **Full-body timeout & abort propagation ([paginationApi.ts](file:///Users/munonguyen/Downloads/DYNAMIC-PRICING-YIELD-MANAGEMENT-ENGINE/frontend/src/shared/api/paginationApi.ts)):**
   - Wraps both `fetch(...)` and `response.json()` inside a single outer `try { ... } finally { clearTimeout; removeEventListener }` block.
4. **`hasPrevious` alignment with backend `page > 0` ([PaginationBar.tsx](file:///Users/munonguyen/Downloads/DYNAMIC-PRICING-YIELD-MANAGEMENT-ENGINE/frontend/src/shared/components/ui/PaginationBar.tsx)):**
   - Keeps previous navigation consistent with `page > 0` even when `totalPages === 0` or on an overshot page.

---

## 2. All 20 Confirmed Additive `/page` Domain Adapters ([paginationApi.ts](file:///Users/munonguyen/Downloads/DYNAMIC-PRICING-YIELD-MANAGEMENT-ENGINE/frontend/src/shared/api/paginationApi.ts))

| Adapter | Route & Server Filters | Wired Consumer(s) |
| --- | --- | --- |
| `fetchAdminUsersPage` | `GET /api/v1/admin/users/page?q&status&role` | [AdminExecutivePortal.tsx](file:///Users/munonguyen/Downloads/DYNAMIC-PRICING-YIELD-MANAGEMENT-ENGINE/frontend/src/web/roles/admin/components/AdminExecutivePortal.tsx), [AdminAccountManager.tsx](file:///Users/munonguyen/Downloads/DYNAMIC-PRICING-YIELD-MANAGEMENT-ENGINE/frontend/src/web/roles/admin/components/AdminAccountManager.tsx) |
| `fetchAdminTenantsPage` | `GET /api/v1/admin/tenants/page?q&status` | [AdminPartnerGovernance.tsx](file:///Users/munonguyen/Downloads/DYNAMIC-PRICING-YIELD-MANAGEMENT-ENGINE/frontend/src/web/roles/admin/components/AdminPartnerGovernance.tsx) |
| `fetchAdminResourceGroupsPage` | `GET /api/v1/admin/resource-groups/page?tenantId&q&status` | Adapter exported (ready for admin resource-groups table) |
| `fetchAdminLedgerEntriesPage` | `GET /api/v1/admin/ledger-entries/page?tenantId&accountCode&direction&q` | [AccountantAuditPortal.tsx](file:///Users/munonguyen/Downloads/DYNAMIC-PRICING-YIELD-MANAGEMENT-ENGINE/frontend/src/web/roles/accountant/components/AccountantAuditPortal.tsx) (`FINANCE_LEDGER` double-entry sub-tab) |
| `fetchAdminAuditLogsPage` | `GET /api/v1/admin/audit-logs/page?tenantId&action&q` | [AdminExecutivePortal.tsx](file:///Users/munonguyen/Downloads/DYNAMIC-PRICING-YIELD-MANAGEMENT-ENGINE/frontend/src/web/roles/admin/components/AdminExecutivePortal.tsx), [AccountantAuditPortal.tsx](file:///Users/munonguyen/Downloads/DYNAMIC-PRICING-YIELD-MANAGEMENT-ENGINE/frontend/src/web/roles/accountant/components/AccountantAuditPortal.tsx) (`AUDIT_TRAIL` sub-tab) |
| `fetchLessorApplicationsPage` | `GET /api/v1/internal/lessor-applications/page?status&q` | [AdminKycReviewPanel.tsx](file:///Users/munonguyen/Downloads/DYNAMIC-PRICING-YIELD-MANAGEMENT-ENGINE/frontend/src/web/roles/admin/components/AdminKycReviewPanel.tsx), [ModeratorTrustCenter.tsx](file:///Users/munonguyen/Downloads/DYNAMIC-PRICING-YIELD-MANAGEMENT-ENGINE/frontend/src/web/roles/moderator/ModeratorTrustCenter.tsx) (`IDENTITY_KYC` partner apps) |
| `fetchMyTicketsPage` | `GET /api/v1/bookings/my-tickets/page?status&q` | [AccountCenterPage.tsx](file:///Users/munonguyen/Downloads/DYNAMIC-PRICING-YIELD-MANAGEMENT-ENGINE/frontend/src/web/roles/user/pages/AccountCenterPage.tsx) (`BOOKINGS`) |
| `fetchPaymentHistoryPage` | `GET /api/v1/payments/history/page?status&q` | [AccountCenterPage.tsx](file:///Users/munonguyen/Downloads/DYNAMIC-PRICING-YIELD-MANAGEMENT-ENGINE/frontend/src/web/roles/user/pages/AccountCenterPage.tsx) (`PAYMENTS`) |
| `fetchAccountNotificationsPage` | `GET /api/v1/account/notifications/page?roleScope&unreadOnly` | [AccountCenterPage.tsx](file:///Users/munonguyen/Downloads/DYNAMIC-PRICING-YIELD-MANAGEMENT-ENGINE/frontend/src/web/roles/user/pages/AccountCenterPage.tsx) (`NOTIFICATIONS`; global `unreadCount` preserved from `/account/notifications`) |
| `fetchVenueOrdersPage` | `GET /api/v1/checkins/orders/page?tenantId&status&q&groupId&from&to` | [LessorPartnerPortal.tsx](file:///Users/munonguyen/Downloads/DYNAMIC-PRICING-YIELD-MANAGEMENT-ENGINE/frontend/src/web/roles/lessor/components/LessorPartnerPortal.tsx) (`ORDERS_CHECKIN`) |
| `fetchCheckInHistoryPage` | `GET /api/v1/checkins/history/page?tenantId&method&groupId` | [LessorPartnerPortal.tsx](file:///Users/munonguyen/Downloads/DYNAMIC-PRICING-YIELD-MANAGEMENT-ENGINE/frontend/src/web/roles/lessor/components/LessorPartnerPortal.tsx) (`QR_CHECKIN` history) |
| `fetchLessorReviewsPage` | `GET /api/v1/lessor/reviews/page?tenantId&star&unrepliedOnly` | [LessorReviewManager.tsx](file:///Users/munonguyen/Downloads/DYNAMIC-PRICING-YIELD-MANAGEMENT-ENGINE/frontend/src/web/roles/lessor/components/LessorReviewManager.tsx) |
| `fetchMyComplaintsPage` | `GET /api/v1/complaints/page?reservationId` | [CustomerComplaintPanel.tsx](file:///Users/munonguyen/Downloads/DYNAMIC-PRICING-YIELD-MANAGEMENT-ENGINE/frontend/src/web/roles/user/components/CustomerComplaintPanel.tsx) |
| `fetchFinanceComplaintsPage` | `GET /api/v1/finance/complaints/page?status&q` | [ComplaintReviewPanel.tsx](file:///Users/munonguyen/Downloads/DYNAMIC-PRICING-YIELD-MANAGEMENT-ENGINE/frontend/src/web/roles/accountant/components/ComplaintReviewPanel.tsx) |
| `fetchCustomerRefundsPage` | `GET /api/v1/finance/refunds/page?tenantId&pendingOnly&q` | [CustomerRefundPanel.tsx](file:///Users/munonguyen/Downloads/DYNAMIC-PRICING-YIELD-MANAGEMENT-ENGINE/frontend/src/web/roles/accountant/components/CustomerRefundPanel.tsx) |
| `fetchPayOsReviewPage` | `GET /api/v1/finance/payos/review/page?q` | [PayOsReviewPanel.tsx](file:///Users/munonguyen/Downloads/DYNAMIC-PRICING-YIELD-MANAGEMENT-ENGINE/frontend/src/web/roles/accountant/components/PayOsReviewPanel.tsx) |
| `fetchModerationPendingPostsPage` | `GET /api/v1/moderation/posts/page` | [ModeratorTrustCenter.tsx](file:///Users/munonguyen/Downloads/DYNAMIC-PRICING-YIELD-MANAGEMENT-ENGINE/frontend/src/web/roles/moderator/ModeratorTrustCenter.tsx) (`PENDING_POSTS`) |
| `fetchModerationFlaggedCommentsPage` | `GET /api/v1/moderation/comments/page` | [ModeratorTrustCenter.tsx](file:///Users/munonguyen/Downloads/DYNAMIC-PRICING-YIELD-MANAGEMENT-ENGINE/frontend/src/web/roles/moderator/ModeratorTrustCenter.tsx) (`FLAGGED_COMMENTS`) |
| `fetchModerationOpenReportsPage` | `GET /api/v1/moderation/reports/page` | [ModeratorTrustCenter.tsx](file:///Users/munonguyen/Downloads/DYNAMIC-PRICING-YIELD-MANAGEMENT-ENGINE/frontend/src/web/roles/moderator/ModeratorTrustCenter.tsx) (`OPEN_REPORTS`) |
| `fetchSearchCourtsPage` | `GET /api/v1/search/courts/page?q&sport&tenantId&formatCode&players&rentalMode` | Exported search-hit adapter; general cards use the full listing adapter below. |
| `fetchPublishedListingsPage` | `GET /api/v1/listings/page?q&sport&tenantId&formatCode&players&rentalMode&from&to` | `MarketplaceExplorerSection.tsx` general catalogue; real check-in/slots/prices/media/rating/playProfile from the bounded backend response. Nearby remains separate. |

---

## 3. Final Wiring Summary (`46cb92f7`)

- **[PayOsReviewPanel.tsx](file:///Users/munonguyen/Downloads/DYNAMIC-PRICING-YIELD-MANAGEMENT-ENGINE/frontend/src/web/roles/accountant/components/PayOsReviewPanel.tsx):** Wired to `fetchPayOsReviewPage` (`usePaginatedQuery`, 15s polling, debounced `q` search, `PaginationBar`, global `totalElements` badge). Preserved the unresolved queue copy, amber status banner, and disabled `"Financial resolution required"` / `"Cần quy trình xử lý tài chính"` CTA verbatim.
- **[AccountCenterPage.tsx](file:///Users/munonguyen/Downloads/DYNAMIC-PRICING-YIELD-MANAGEMENT-ENGINE/frontend/src/web/roles/user/pages/AccountCenterPage.tsx) (`NOTIFICATIONS`):** Wired list to `fetchAccountNotificationsPage` + `PaginationBar` with `handleRowsRemoved` clamping when marking items read under `unreadOnly=true`. Preserved the authoritative global `unreadCount` badge from `/account/notifications` (`loadUnreadCount`, sequence-guarded per `session.userId`) — never derived from page length.
- **[LessorReviewManager.tsx](file:///Users/munonguyen/Downloads/DYNAMIC-PRICING-YIELD-MANAGEMENT-ENGINE/frontend/src/web/roles/lessor/components/LessorReviewManager.tsx):** Wired to `fetchLessorReviewsPage` (`tenantId`, `star`, `unrepliedOnly`) + `PaginationBar` with global total badge and `handleRowsRemoved(1)` clamping after replying when `unrepliedOnly=true`.
- **[AccountantAuditPortal.tsx](file:///Users/munonguyen/Downloads/DYNAMIC-PRICING-YIELD-MANAGEMENT-ENGINE/frontend/src/web/roles/accountant/components/AccountantAuditPortal.tsx):**
  - Migrated double-entry ledger `accountCode`, `direction`, and debounced `q` to `fetchAdminLedgerEntriesPage`; removed client-side `.filter(...)` double-filtering and current-page disclosure banner.
  - Migrated audit trail debounced `action` and debounced `q` to `fetchAdminAuditLogsPage`; removed client-side `.filter(...)` double-filtering and updated search copy to global search.
  - Preserved revenue/commission/reconciliation aggregates untouched.

---

## 4. Remaining Scope Boundaries & Honest Validation Limits

- **No additive `/page` route (intentionally untouched):** `AccountantAuditPortal.tsx` order revenue sheet (`revenueReport.orderRows`) & commission audit (`fetchCommissionAuditStrict`), `ModeratorTrustCenter.tsx` personal identity / bank KYC sub-lists & toxic keyword rules, `LessorPartnerPortal.tsx` `QR_CHECKIN` pending queue / `LIVE_COURTS` / `WEEKLY_SCHEDULE`, and `VenueOperationsDashboard.tsx`.
- **Remaining local-only filter disclosure:** `MarketplaceExplorerSection` (`selectedLocationId`, `availabilityFilter`, `timePeriodFilter`, `durationFilter`, `checkinFilter`, `sortBy`) still explicitly discloses local current-page refinement while general discovery (`q`, `sport`, `tenantId`, `formatCode`, `players`, `rentalMode`) paginates globally via SQL.
- **Honest validation limits:** Unregistered in `scripts/agent-sync.py` and zero terminal commands executed in this headless Antigravity turn (command permissions denied; not retried or bypassed). TypeScript (`tsc --noEmit`), Vite production build, unit tests for strict `normalizePageResponse` rejection cases, and Chromium verification are delegated to Codex.


## Codex integration and validation addendum

Antigravity authored the full-listing adapter and consumer replacement inline in bridge run `05d3ff40-9fcb-487e-8e28-340bbeca315e` after a prior file-read permission denial. This final turn used no tools or file edits. Codex integrated the patch, aligned demand-tag literals/thresholds with the existing type, preserved raw slot prices/availability/check-in values, and derived time periods in Asia/Ho_Chi_Minh. The backend includes `playProfile` in the same response, so no extra profile request or old-listing overwrite is needed. There is no fabricated QR mode, provider verification, or empty-availability fallback for sparse search hits.

`AdminAccountManager` retains an unpaged `/admin/tenants` request for its role-assignment selector, separately from the paginated user table. Some catalogue filters/sorts remain explicitly scoped to the loaded page as described above.

Codex independently validated `tsc -b && vite build` in an isolated copy and Chromium against synthetic API fixtures; see [build evidence](assets/pagination-2026-12-07/frontend-build.json) and [browser evidence](assets/pagination-2026-12-07/browser/validation.json). No production deployment occurred. Earlier Antigravity validation limits remain an authorship record, not a claim that those checks were run by Antigravity.


## Compact numbered navigation

The shared page-number strip now renders `1 2 3 … 10` at the start of a ten-page result, `1 … 4 5 6 … 10` around the middle and `1 … 8 9 10` near the end. The current/first/last pages remain accessible; a gap of one page renders as a number. Mobile shows the same compact numbers with icon-only Previous/Next and unchanged screen-reader labels. Actual totals determine the last number; no artificial tenth page is added to a smaller result.

Row counts remain at the original 20 / 50 / 100 settings. Antigravity authored the token algorithm and responsive guidance inline in bridge run `4672e7bb-51c5-4286-98e5-99849741e856`; Codex integrated it and verifies the real component at first/middle/last pages and narrow widths.

The compact strip passes all 13 Chromium scenarios, including a sweep over every active page for totals 1–50. Machine-readable results remain in `assets/pagination-2026-12-07/browser/validation.json`; the one-off screenshot gallery was removed as generated evidence. Capture responses are synthetic and read-only; this evidence does not describe production behavior.
