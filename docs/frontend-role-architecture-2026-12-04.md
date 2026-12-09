# Frontend Per-Role System & Layout Architecture (4 December 2026)

This document records the clean-code frontend layout boundary for each role system under `frontend/src/web/`.

## Shared Shell & Navigation Registry (`frontend/src/web/layouts/`)

- `WebAppShell.tsx` — Top-level application frame (Header, `<main>`, Toast/Connectivity banner, Footer).
- `FairwayHeader.tsx` — Consumes `roleNavigationRegistry.ts` instead of hardcoding per-role menu arrays inline.
- `RoleSystemFrame.tsx` — Semantic outer landmark (`data-role-system="<role>"`) with an isolated `<Suspense>` boundary per role system.
- `roleNavigationTypes.ts` — Shared types (`PageNavItem`, `AdminHeaderTabId`, `InternalNavOption`, `RoleSystemId`, `isInternalRole`).
- `roleNavigationRegistry.ts` — Single dispatch table `getInternalNavOptionsForRole(role, t)` delegating to each role's own `layouts/*Nav.ts`.

## Per-Role Systems (`frontend/src/web/roles/<role>/`)

Every role owns a symmetric structure (`layouts/`, `pages/`, `components/`, `index.ts`) and loads its own lazy chunk via `auth/RolePortalRouter.tsx`:

| Role (`RoleCode`) | Directory | Layout Shell | Navigation Config | Workspace Entry |
| --- | --- | --- | --- | --- |
| Customer (`USER`) | `roles/user/` | `layouts/UserSystemLayout.tsx` | `layouts/userNav.ts` | `pages/{Home,Courts,Checkout,CustomerSchedule,AccountCenter,CommunityHub,News,Rankings,LessorShop,UserProfile}Page.tsx` |
| Lessor (`MANAGER`) | `roles/lessor/` | `layouts/LessorSystemLayout.tsx` | `layouts/lessorNav.ts` | `pages/LessorWorkspacePage.tsx`, `pages/PricingPage.tsx` |
| Staff (`STAFF`) | `roles/staff/` | `layouts/StaffSystemLayout.tsx` | `layouts/staffNav.ts` | `pages/StaffWorkspacePage.tsx` |
| Accountant (`ACCOUNTANT`) | `roles/accountant/` | `layouts/AccountantSystemLayout.tsx` | `layouts/accountantNav.ts` | `pages/AccountantWorkspacePage.tsx` |
| Moderator (`MODERATOR`) | `roles/moderator/` | `layouts/ModeratorSystemLayout.tsx` | `layouts/moderatorNav.ts` | `pages/ModeratorWorkspacePage.tsx` |
| Admin (`ADMIN`) | `roles/admin/` | `layouts/AdminSystemLayout.tsx` | `layouts/adminNav.ts` | `pages/AdminWorkspacePage.tsx` |
| Auth & Router | `roles/auth/` | `InternalPortalAccessGate.tsx`, `FallbackAuthModal.tsx` | — | `RolePortalRouter.tsx` (lazy per-role dispatcher; `GovernancePage.tsx` & `MonteCarloAndRoleCenterSection.tsx` kept as thin backward-compatible facades) |

## Architectural Improvements

1. **Eliminated 952 KB monolithic `GovernancePage` bundle**: `RolePortalRouter` uses `React.lazy(...)` per role workspace so each role downloads only its own system chunk.
2. **Decoupled data hooks from `auth/`**: Admin reconciliation polling and Moderator/Admin KYC queue fetching moved out of `MonteCarloAndRoleCenterSection.tsx` into `AdminWorkspacePage.tsx` and `ModeratorWorkspacePage.tsx`.
3. **Removed 250+ lines of inline role branching from `FairwayHeader.tsx`**: Each role defines its own navigation structure inside `roles/<role>/layouts/*Nav.ts`.
4. **Explicit Staff vs. Lessor separation**: `STAFF` now has its own `StaffSystemLayout` + `StaffWorkspacePage` without exposing Lessor pricing/storefront/settlement mutation callbacks.
5. **Symmetric role barrels**: Every role directory (`user`, `lessor`, `staff`, `accountant`, `moderator`, `admin`, `auth`) now exposes a clean `index.ts`.
