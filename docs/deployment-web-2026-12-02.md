# ArenaPulse Web S3 + backend release — 2 December 2026

Status: **deployed and verified**, Vietnam time (UTC+7). Release `arena-web-20261202-162826`. The user explicitly selected Web S3 **plus the necessary backend** after production checks found password-reset HTTP 404 and the old payment-provider contract.

## Published artifacts

- Website: `https://arenapulse.online`.
- Web index published: `2026-12-02T16:42:26.371469+07:00`; final verification: `2026-12-02T16:48:04.863087+07:00`.
- S3: `arenapulse-online-fe-592229131176`; CloudFront: `E1CBOJA74ST4DL`. Invalidation `I533RE6URGM1EWX08WBJZJI3J7` is **Completed**.
- Web entry: `/assets/index-bvCETnzL.js`; CSS: `/assets/index-rN2Ozqzq.css`.
- Web index SHA-256: `33f3457719d737850fb7df736aa618a3921133fdb8ac71cb14fc70954119ef55`.
- Backend SHA-256: `02d0e64a8959fd0e46ec000ccaf8eb9e77fa3248c46aa550a505fde94b18f224`; running service `arenapulse-backend` on the existing EC2 instance in `ap-southeast-1`.
- Schema: **V49 → V54**, no failed migration. All **47** prior migration resources are byte-identical to the running V49 baseline.

This release publishes an immutable snapshot of the current Web source and the **complete tested backend JAR**, not the earlier social-profile-only overlay. HEAD alone does not identify the dirty source snapshot. The manifest records hashes of every frontend source/build file, the backend artifact and public artifact checks. No native Android/iOS binary or Expo OTA was published.

The coupled release replaces the old standalone VietQR/MoMo/VNPAY runtime integrations with payOS, deploys password reset and registration email activation, the December 2 profile/contact policy, current account/reporting APIs and approved branding. Existing payment/ledger/bank history remains in place. METERED schema and endpoints are included in the JAR, but **the metered product is not complete**.

## Verification

- Exact backend JAR matches the source tested by **127 targeted backend tests**, all passed. Main-source hashes match both final auth/payment and metered test snapshots.
- **8 executable-artifact runtime groups passed** using disposable PostgreSQL and an in-memory loopback SMTP server: real V49 baseline boot/account/profile; actual migration to V54 with existing rows; preserved login/profile/search/Google routes; payOS provider/auth guards without bank requests; JavaMail OTP delivery/reset/replay rejection/two-session revocation; pending signup → email activation; invalid DTO/unknown email envelope; unavailable-mail generic response without a usable OTP.
- The first runtime diagnostics corrected two test fixtures: invalid payment DTO validation runs before controller auth, and duplicate boolean command-line arguments must not be used for the no-mail boot. Product source was unchanged during release preparation. Final evidence is `runtime-upgrade-acceptance.json`.
- TypeScript/Vite Web build passed. Existing chunk-size warning remains.
- **48 public objects** (HTML, every hashed JS/CSS asset and changed static objects) match their local SHA-256; final CloudFront state Completed.
- **31 public browser checks passed** in fresh throwaway Chrome at 1440 and 390px, Vietnamese and English: login, Google button readiness, reset form open/back navigation and layout. No unhandled app exceptions, HTTP failures, login/registration/OTP/payment submission or other business write requests. Four screenshots were inspected; viewport emulation is not physical-device acceptance.
- Remote verification confirms active service, exact release JAR, original server `.env` unchanged, payOS enabled/configured, public providers `["PAYOS"]`, reset invalid DTO now 400, Google enabled and private profile 401 when anonymous.
- All **39 payment rows** retained the same hash over ID/status/provider/amount during rollout. **6 pending legacy-provider rows** remain unchanged for manual reconciliation; they were not relabeled, refunded or marked paid. Current enabled METERED groups: **0**.

Evidence: [release manifest](assets/deployment-web-2026-12-02/release-manifest.json), [server verification](assets/deployment-web-2026-12-02/server-verification.json), [artifact runtime acceptance](assets/deployment-web-2026-12-02/runtime-upgrade-acceptance.json), [browser checks](assets/deployment-web-2026-12-02/browser-validation.json).

## Real-service activation boundaries

**Deployment does not mean real OTP or bank settlement is operational.**

1. **SMTP is still unconfigured** on local and production settings. Password reset deliberately returns a generic 202 envelope even without a mail service; this is not delivery evidence and no usable challenge is created. New password signups stay pending until genuine email verification, so they cannot activate while SMTP is absent. Existing active-account login and Google sign-in remain available. Configure `MAIL_HOST`, `MAIL_PORT`, `MAIL_USERNAME`, `MAIL_PASSWORD`, `MAIL_SENDER` and provider-appropriate TLS, then test with an authorized mailbox. Do not log OTPs or place credentials in source/chat.
2. **SMS is still unconfigured.** Checkout requires real reservation-bound phone verification unless the current genuinely verified email/phone profile and matching phone qualify for the documented exemption. No sandbox flag or client boolean bypass was enabled. Configure `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN` and `TWILIO_FROM` or `TWILIO_MESSAGING_SERVICE_SID` through protected server settings before claiming unverified checkout works end to end.
3. Existing local payOS values were transferred over SSH without echoing them and stored in `/opt/arenapulse/config/payos.env` with mode **600**, loaded by a dedicated systemd drop-in. `PAYOS_ENABLED=true`; the public provider list proves configuration readiness only. Original `.env` and Google configuration were preserved. **Merchant authentication, webhook delivery, a real bank payment, refund and partner payout were not exercised or proven.** Verify the merchant dashboard webhook targets `https://arenapulse.online/api/v1/payments/payos/webhook` and perform a separately authorized live acceptance; no fake callbacks were sent to production during this release.
4. METERED has no enabled production groups and no completed production UI path; this is a database observation, not a global feature flag. Do not enable it as a finished product: production UI/stable retry keys, final financial posting/vouchers, missing-STOP handling and real refund processing remain unfinished. STOP statement/refundDue is not proof of a bank refund.

## Backup and rollback

Durable server backups are in `/opt/arenapulse/releases/arena-web-20261202-162826/backup` (directory 700, files 600): previous JAR, original server `.env`, validated custom PostgreSQL dump and `frontend-rollback.tar.gz` containing old HTML/static metadata. The archive was saved before final handoff. The release workspace is `/tmp/arena-web-release-20261202-7v4aerid`; no secrets were stored in repository evidence.

Frontend publication uploaded 35 new immutable asset objects, reused 1 identical object, prepared 11 changed/new static objects, then replaced `index.html` using the previous S3 **ETag / If-Match** guard. No old assets were deleted. Restore the saved index (and any replaced static objects), preserving its content type and `no-cache,no-store,must-revalidate`, with an If-Match check against the index currently being rolled back; then invalidate CloudFront. Keep newer chunks for any open clients.

Backend rollout held `/var/lock/arenapulse-deploy.lock`, verified baseline/release hashes, validated `pg_dump` with `pg_restore --list`, installed protected payOS configuration, atomically replaced JAR and checked readiness before Web publication. The rollout had an automatic previous-JAR/drop-in restore on readiness failure; it was not needed.

For a later backend rollback, assess post-release payOS activity first. Keep additive schema and financial records; **never restore the whole database over newer bookings/payments**. V53 changes tenant accepted-provider configuration to PAYOS, so a return to old payment code also needs explicit review/restoration of only the relevant tenant/provider configuration from the restricted backup. Current server financial tables were not rewritten during rollout.

## Incremental Web S3 update — 16:56 UTC+7, 2 December 2026 (Customer Schedule UX)

- Scope: **Web S3/CloudFront only** (6 frontend source files changed relative to `arena-web-20261202-162826`: `src/App.tsx`, `src/web/roles/user/pages/CustomerSchedulePage.tsx`, `src/mobile/roles/user/CustomerScheduleMobile.tsx`, `src/shared/utils/customerSchedule.ts`, `src/shared/i18n/locales/vi.json`, `src/shared/i18n/locales/en.json`). EC2 backend JAR (`02d0e64a...`), schema V54, and all real-service activation limits above remain unchanged.
- S3 publication: uploaded immutable hashed assets under `s3://arenapulse-online-fe-592229131176/assets/` (`public, max-age=31536000, immutable`, no `--delete`) and atomically swapped `index.html` using `--if-match "3528cbb28e771db9220dddbeb3b9cca2"` → new ETag `"dc28ccc2703304b982f1670f2e5a303e"` (`no-cache,no-store,must-revalidate`). Previous `index.html` archived at `/tmp/arena-web-s3-rollback-20261202-165538/index.html.prev`.
- CloudFront (`E1CBOJA74ST4DL`) invalidation `I4RDDZ1KHQJXBVTHJ7HLG9IFM0` (`/`, `/index.html`): **Completed**.
- Live HTTPS SHA-256 verification on `https://arenapulse.online`:
  - `/` (`index.html`): `0564491cca63902053ada155ac76e3f2efcb9533693001b3df97475f4d892343`
  - `/assets/index-DHnMn-Z6.js`: `da6369d8c507f20c4f1e12751a2d22a7118296053988fd9fd3b4e09556b2c6d7`
  - `/assets/index-DZT_SGkI.css`: `fce4b0a26f7a38f7f59e0294c8784fa9a311d0b8a9a1f89a7a3da1200c49b04f`
  - `/assets/CustomerSchedulePage-BuhVxao5.js`: `28fa5e823880315aacad2151b84cf4f4102f516e94655b923815215a83457b03`

## Incremental Web S3 update — 17:43 UTC+7, 2 December 2026 (Standalone Profile & Account Menu UX)

- Scope: **Web S3/CloudFront only** (10 frontend source files changed/added relative to the 16:56 update: `src/App.tsx`, `src/web/layouts/WebAppShell.tsx`, `src/web/layouts/FairwayHeader.tsx`, `src/web/roles/user/pages/UserProfilePage.tsx`, `src/web/roles/user/pages/AccountCenterPage.tsx`, `src/web/roles/user/components/UserSocialProfilePanel.tsx`, `src/web/roles/user/components/UserSocialProfileView.tsx`, `src/web/roles/user/components/ContactVerificationCards.tsx`, `src/shared/i18n/socialProfile.ts`, `src/shared/i18n/locales/vi.json`, `src/shared/i18n/locales/en.json`). EC2 backend JAR (`02d0e64a...`), schema V54, and all real-service activation limits above remain unchanged.
- S3 publication: uploaded immutable hashed assets under `s3://arenapulse-online-fe-592229131176/assets/` (`public, max-age=31536000, immutable`, no `--delete`) and atomically swapped `index.html` using `--if-match "dc28ccc2703304b982f1670f2e5a303e"` → new ETag `"0edf7ec9138227550bb809401e00c018"` (`no-cache,no-store,must-revalidate`). Previous `index.html` archived at `/tmp/arena-web-s3-rollback-20261202-174100/index.html.prev`.
- CloudFront (`E1CBOJA74ST4DL`) invalidations `I27XND853NXU1X3AYXYXLEZU3T` and `IEYP0CWPS80QKRDZPFGJXRH15J` (`/`, `/index.html`): **Completed**.
- Live HTTPS SHA-256 verification on `https://arenapulse.online`:
  - `/` (`index.html`): `bdc6fc0c2328088f857b0191abb9bc33c2cbcd9ef4e3d05b8fcb222094d8077b`
  - `/assets/index-CKlAkLzO.js`: `1fecac5389495058409352883dd5e749df8c66c1134d0398ac44b32460a93036`
  - `/assets/index-BdVLH1q3.css`: `ed6026b155749fae2b2d46394e3499bcdc16e62860c94965b63476331308edd2`
  - `/assets/UserProfilePage-BAhol2fi.js`: `c58cbd49f2df60ef7804dbfc2b952637a9050810bf1ccfea95a998eac4aa9267`
  - `/assets/AccountCenterPage-CDyBtni7.js`: `603e2fd0a9939af10e92a6867ce988ba31ce6c4330fd932799edf30b6525f113`
  - `/assets/ContactVerificationCards-CDi9qz08.js`: `33f596355e47680c4cd7c7aad002bf9ad5a84ae57123d029f7029ea55577644a`

## Incremental Web S3 update — 00:08 UTC+7, 3 December 2026 (Public `/privacy` & `/terms` Routes)

- Scope: **Web S3/CloudFront only** (4 frontend source files changed/added: `frontend/src/shared/types/marketplace.ts`, `frontend/src/web/roles/auth/LegalPolicyPage.tsx`, `frontend/src/App.tsx`, `frontend/src/web/layouts/WebFooter.tsx`). EC2 backend JAR (`02d0e64a...`), schema V54, and all real-service activation limits above remain unchanged.
- Verification: `cd frontend && npx tsc --noEmit && npm run build` and `git diff --check` passed. Chrome DevTools live browser inspection was unavailable (`DevToolsActivePort` not present on host), so live DOM rendering was not captured by browser automation; live HTTPS 200 and SHA-256 parity were verified after invalidation.
- S3 publication: uploaded immutable hashed assets under `s3://arenapulse-online-fe-592229131176/assets/` (`public, max-age=31536000, immutable`, no `--delete`) and atomically swapped `index.html` using `--if-match "f77438b0c14d1bbb9fc2584de2a7801e"` → new ETag `"32569fe20acea088521feeec709b2a1b"` (`no-cache,no-store,must-revalidate`). Previous `index.html` archived at `/tmp/arena-web-s3-rollback-20261203-000823/index.html.prev`.
- CloudFront (`E1CBOJA74ST4DL`) invalidation `IB2Q9K1OIDBJ7IBRM63Y029285` (`/`, `/index.html`, `/privacy`, `/terms`): **Completed**.
- Live HTTPS SHA-256 verification on `https://arenapulse.online`:
  - `/`, `/privacy`, `/terms` (`index.html`): `5d5b4aec6b222cc6bc0971962234d5bc6f7fc6fb26b3584ea0b3fdb64b9f9895`
  - `/assets/index-B_uDjOgl.js`: `042f08c20dab2ec44a3712d3886c411b8a9e5351539ee5095d9a8abc38aee4c6`
  - `/assets/index-DIH3VG0g.css`: `858ae82421300043dfd3608d15fe545b5b93a617f467fafc9cb73d4e0c00fefa`
  - `/assets/LegalPolicyPage-DnPRNE7y.js`: `2feaf5f7bd540097c2e095a31da259992c7cabed2bee3dad3b8eb83be508b947`

## Incremental Web S3 + CloudFront Function update — 00:22 UTC+7, 3 December 2026 (Owner Contact, Public Pricing, Refund Policy & Static `/privacy`, `/terms` HTML)

- Scope: **Web S3 + CloudFront Function `arenapulse-spa-rewrite`** (7 frontend files changed/added: `frontend/index.html`, `frontend/public/privacy.html`, `frontend/public/terms.html`, `frontend/src/web/roles/user/components/PublicPolicyAndContactSection.tsx`, `frontend/src/web/roles/user/pages/HomePage.tsx`, `frontend/src/web/roles/auth/LegalPolicyPage.tsx`, `frontend/src/web/layouts/WebFooter.tsx`). EC2 backend JAR (`02d0e64a...`), schema V54, and all real-service activation limits above remain unchanged.
- Verification: `cd frontend && npx tsc --noEmit && npm run build` and `git diff --check` passed. Direct HTTPS checks confirmed HTTP 200, SHA-256 parity, and full HTML text markers (responsible owner contact, public court pricing table, cancellation/refund policy, privacy policy, and terms of use) on `/`, `/privacy`, `/terms`, `/privacy.html`, and `/terms.html` without requiring client JS execution.
- CloudFront Function `arenapulse-spa-rewrite` published `LIVE`: `/privacy` and `/privacy/` rewrite to `/privacy.html`; `/terms` and `/terms/` rewrite to `/terms.html`; all other extensionless SPA routes rewrite to `/index.html`.
- S3 publication: uploaded immutable hashed assets under `s3://arenapulse-online-fe-592229131176/assets/` (`public, max-age=31536000, immutable`, no `--delete`), uploaded `privacy.html` and `terms.html` (`no-cache,no-store,must-revalidate`), and atomically swapped `index.html` using `--if-match "32569fe20acea088521feeec709b2a1b"` → new ETag `"935fe7a22cd805bff6dcab43755a3295"`. Previous `index.html` archived at `/tmp/arena-web-s3-rollback-20261203-002141/index.html.prev`.
- CloudFront (`E1CBOJA74ST4DL`) invalidation `ID536PLMHBGB54JB3F04KP0T52` (`/`, `/index.html`, `/privacy`, `/terms`, `/privacy.html`, `/terms.html`): **Completed**.
- Live HTTPS SHA-256 verification on `https://arenapulse.online`:
  - `/` (`index.html`): `f5502c89640605089b25d119fcd82851cf31c387121ebcd13511707762c8aeb8`
  - `/privacy`, `/privacy.html`: `57dd5f4e52f96aa0635a6ac3fe8ec14742d1b61819b6ac7b7813ce2df62d3043`
  - `/terms`, `/terms.html`: `10c7835f2fe1e1ac6b9bb51768069f8b02bd8c40ee533e3e970ec09df4463b19`
  - `/assets/index-U4X18zwh.js`: `5dc5ce2850f121b2a1145eb3b4c53366f4507b879e06b29853e1b96ce8afd76a`
  - `/assets/index-BNxIF-qE.css`: `4d0094472445954febb40ae052dbf1f7128b9c59a59fa604be23484203bb67b4`

## Incremental Web S3 update — 09:32 UTC+7, 3 December 2026 (Remove `rememberSession` / `roleAuto` UI row from LoginPage)

- Scope: **Web S3/CloudFront only** (`frontend/src/web/roles/auth/LoginPage.tsx`). Removed the `Duy trì phiên làm việc 8 giờ` (`rememberSession`) checkbox and `Phân quyền tự động theo tài khoản` (`roleAuto`) caption from the login/register form so session handling and role routing operate internally without a redundant form control; the legal terms/privacy consent checkbox (`login-legal-consent`) remains required. EC2 backend JAR (`02d0e64a...`), schema V54, and all real-service activation limits above remain unchanged.
- Verification: `cd frontend && npx tsc --noEmit && npm run build` and `git diff --check frontend/src/web/roles/auth/LoginPage.tsx` passed. Live HTTPS 200, SHA-256 parity, and headless Chrome screenshot inspection of `https://arenapulse.online/login` confirmed the row is removed while `login-legal-consent` renders cleanly.
- S3 publication: synced immutable hashed assets under `s3://arenapulse-online-fe-592229131176/assets/` (`public, max-age=31536000, immutable`, no `--delete`) and atomically swapped `index.html` using `--if-match "935fe7a22cd805bff6dcab43755a3295"` → new ETag `"a01261d6b8b46b5b2430434f00cb4901"` (`no-cache,no-store,must-revalidate`). Previous `index.html` archived at `/tmp/arena-web-s3-rollback-20261203-093143/index.html.prev`.
- CloudFront (`E1CBOJA74ST4DL`) invalidation `IDKY8KVEXQAY5MMHW8MW6UQFFV` (`/`, `/index.html`, `/login`): **Completed**.
- Live HTTPS SHA-256 verification on `https://arenapulse.online`:
  - `/`, `/login` (`index.html`): `2617720260a9ed161aef8e5ce4492ad2640eda7c642e95572f36071762b5dded`
  - `/assets/index-B1im6gCj.js`: `a14e09dbd771d78acce105ef8500f22d72bca1530e462aa84bc9592c811dcab5`
  - `/assets/LoginPage-D4WYGiIu.js`: `bdc4ead0ed644295a76456ea5615a6caf4bcdeb4ed436f0ee18e3d92280e2840`
  - `/assets/index-BNxIF-qE.css`: `4d0094472445954febb40ae052dbf1f7128b9c59a59fa604be23484203bb67b4`

## Incremental Web S3 update — 09:44 UTC+7, 3 December 2026 (Modern Leaderboard Redesign for Web & Mobile)

- Scope: **Web S3/CloudFront + Mobile native source** (`frontend/src/web/roles/user/pages/RankingsPage.tsx`, `frontend/src/shared/utils/rankingUtils.ts`, `frontend/src/App.tsx`, `frontend/src/shared/i18n/locales/vi.json`, `frontend/src/shared/i18n/locales/en.json`, `mobile/src/screens/CommunityScreen.tsx`, `mobile/src/utils/rankingUtils.ts`, `mobile/src/navigation/RootNavigator.tsx`, `mobile/src/i18n/locales/vi.json`, `mobile/src/i18n/locales/en.json`). EC2 backend JAR (`02d0e64a...`), schema V54, and all real-service activation limits above remain unchanged.
- Verification: `cd frontend && npx tsc --noEmit && npm run build` and `cd mobile && npx tsc --noEmit` and `git diff --check` passed. Live HTTPS 200, SHA-256 parity, and headless Chrome screenshots (`1440x1200` desktop and `500x1100` compact mobile) confirmed the redesigned emerald hero crest, Top 3 podium, My Ranking highlight bar, period/scope filters, ranked cards, and milestone banner render cleanly.
- S3 publication: synced immutable hashed assets under `s3://arenapulse-online-fe-592229131176/assets/` (`public, max-age=31536000, immutable`, no `--delete`) and atomically swapped `index.html` using `--if-match "a01261d6b8b46b5b2430434f00cb4901"` → new ETag `"7910e1127b181856961e96be323fc6be"` (`no-cache,no-store,must-revalidate`). Previous `index.html` archived at `/tmp/arena-web-s3-rollback-20261203-094125/`.
- CloudFront (`E1CBOJA74ST4DL`) invalidation `I8M16Q4C3IX1H4UX99RJI80EYJ` (`/`, `/index.html`, `/rankings`): **Completed**.
- Live HTTPS SHA-256 verification on `https://arenapulse.online`:
  - `/`, `/rankings` (`index.html`): `e3d22db94b464b7945627080f46f00ab325cac60442e89c4c571ea2382136e84`
  - `/assets/index-Cs-EUGn_.js`: `b7e0546849579e4b8d59b639ddff1135c9bec1ddd355f451fed20c6847214d2f`
  - `/assets/RankingsPage-Cye0tREv.js`: `262f9eaea9499fc707fda2e8634d9c83e46fc78673b3b41413fab0a348edccda`
  - `/assets/index-sh4TuGkN.css`: `49122cbd0928caff714f0b2403164aa2f8abd0487b60f2a68cacab2fdb52e020`

## Incremental Web S3 update — 13:30 UTC+7, 3 December 2026 (Mobile-Web Browser UX Redesign)

- Scope: **Web S3/CloudFront only** (11 frontend files: `frontend/src/index.css`, `frontend/src/mobile/roles/user/userMobileNav.tsx`, `frontend/src/mobile/layouts/MobileBottomTabBar.tsx`, `frontend/src/mobile/layouts/MobileHeaderDrawer.tsx`, `frontend/src/web/layouts/FairwayHeader.tsx`, `frontend/src/shared/components/chat/FloatingChatWidget.tsx`, `frontend/src/web/roles/auth/LoginPage.tsx`, `frontend/src/web/roles/user/components/FairwayHero.tsx`, `frontend/src/web/roles/user/components/HomeShowcaseSections.tsx`, `frontend/src/web/roles/user/components/MarketplaceExplorerSection.tsx`, `frontend/src/web/roles/user/pages/CommunityHubPage.tsx`). Streamlined customer bottom navigation to 5 tabs, modernized the mobile top bar and slide-down drawer, converted mobile chat modal into a bottom sheet, stacked mobile hero search inputs so city labels render untruncated, added horizontal snap-scroll rails for featured courts/partners/locations, compacted mobile Courts & Community headers/filters, and centered the Login OAuth divider. EC2 backend JAR, schema V54, and Turnstile protection remain unchanged.
- Verification: `cd frontend && npx tsc --noEmit && npm run build` and `git diff --check` passed. Live HTTPS 200, SHA-256 parity, and real `390×844` mobile browser CDP audit + screenshot inspection across `/`, `/courts`, `/community`, `/rankings`, `/schedule`, and `/login` confirmed `scrollWidth === 390` (`0px` horizontal overflow) and clean mobile rendering.
- S3 publication: synced immutable hashed assets under `s3://arenapulse-online-fe-592229131176/assets/` (`public, max-age=31536000, immutable`, no `--delete`) and atomically swapped `index.html` using `--if-match "5671981a743619cf4ce35a4b50875176"` → new ETag `"78a14227044faef01da4773d754ab0aa"` (`no-cache,no-store,must-revalidate`). Previous `index.html` archived at `/tmp/arena-web-s3-rollback-20261203-132921/index.html.prev`.
- CloudFront (`E1CBOJA74ST4DL`) invalidation `ICHL5F5LC5Q6OSY1KN88RPQF5X` (`/`, `/index.html`, `/courts`, `/community`, `/rankings`, `/login`): **Completed**.
- Live HTTPS SHA-256 verification on `https://arenapulse.online`:
  - `/`, `/courts`, `/community`, `/rankings`, `/login` (`index.html`): `909da1de846817cb7f1774c32aaf3767ef6098ccea47db81ef66c1475cbd2036`
  - `/assets/index-GDItrElm.js`: `cd5254d414d40651920df145a33875c70d4b9082c5eb24a915ea3c49e8ab7012`
  - `/assets/index-BJnij3fr.css`: `bfeb27cc4e36800d8541212da9320e9861aee8d8fae642ea8c0c73ed8efc3a55`
  - `/assets/CourtsPage-DkSN-uYw.js`: `4d32bcf661afbd0f357eb8bb3a5ad701a6678bb58038c4049b80720e5810f3d7`
  - `/assets/CommunityHubPage-C9ZuGedL.js`: `02b2b00bf819e7d3d1c028ca46df6bb9a7ec67dd26dbd5a31dabbc588ecb3d71`
  - `/assets/LoginPage-B_cfxYHz.js`: `769b847cd9e8a42a2b58ae33d67f7025145a708d407d590b4865efd82ff9089d`

## Incremental Web S3 update — 21:27 UTC+7, 3 December 2026 (System HTTP Alert UI & Status Pages)

- Scope: **Web S3/CloudFront only** (9 frontend files: `frontend/src/shared/utils/systemMessages.ts`, `frontend/src/shared/components/ui/SystemToast.tsx`, `frontend/src/shared/components/ui/HttpStatusPage.tsx`, `frontend/src/shared/types/marketplace.ts`, `frontend/src/web/layouts/WebAppShell.tsx`, `frontend/src/App.tsx`, `frontend/src/shared/i18n/locales/vi.json`, `frontend/src/shared/i18n/locales/en.json`, `docs/deployment-web-2026-12-02.md`). Added full HTTP status handling (`400`, `401`, `403`, `404`, `408`, `409`, `413`, `422`, `429` with `Retry-After`, `500`, `502`, `503`, `504`, and `0`/Offline), upgraded `SystemToast` and `InlineAlertBanner` with HTTP status/code badges, left accent stripe, contextual hints, and recovery CTAs, added `SystemConnectivityBanner` for offline/502–504/429 states, and added `HttpStatusPage` (404 unknown route fallback, 403, 503 catalogue failure). EC2 backend JAR and schema remain unchanged.
- Verification: `cd frontend && npx tsc --noEmit && npm run build` and `git diff --check` passed. Live HTTPS 200, SHA-256 parity, and live JS bundle marker checks passed on `/` and `/duong-dan-khong-ton-tai`. Visual browser screenshots could not be captured because Google Chrome was unavailable on the host (`/Applications/Google Chrome.app` absent).
- S3 publication: synced immutable hashed assets under `s3://arenapulse-online-fe-592229131176/assets/` (`public, max-age=31536000, immutable`, no `--delete`) and atomically swapped `index.html` using `--if-match "4a148fea55b2a06d847e76bca7c32901"` → new ETag `"dcc07998bdc045d9bb08eb25b3360c57"` (`no-cache,no-store,must-revalidate`). Previous `index.html` archived at `/tmp/arena-web-s3-rollback-20261203-212623/index.html.prev`.
- CloudFront (`E1CBOJA74ST4DL`) invalidation `ICLTOCXU57M79ZYBXQ1U5SAXIV` (`/*`): **Completed**.
- Live HTTPS SHA-256 verification on `https://arenapulse.online`:
  - `/`, `/duong-dan-khong-ton-tai` (`index.html`): `5bd005250d12b5c51538545557c95cd81496ac5f84a2d7680a2e803af004f5d6`
  - `/assets/index-BQzI9P1n.js`: `e5b16003013b90462c2da7da4412eb15178c6922d68ed4d76b72947da5a685f9`
  - `/assets/index-DHWpTUSG.css`: `5e0c19d523d56999ca104de5182cd39eb65da388b4d0d1a0c8a3aa1f32a599cb`

## Incremental Web S3 update — 10:45 UTC+7, 3 December 2026 (Phone Web polish)

- Release `arena-mobile-web-20261203-104326` deployed the verified phone Web polish to S3/CloudFront only. See [full release and rollback report](deployment-mobile-web-2026-12-03.md).
- Published 42 immutable assets, reused 77 files and conditionally replaced index; no object deletion or other static replacement. Index SHA-256 `6e128d3a879132dd14dd7073f90e0a302580de00a7de5e093dbe3fb7eb2c05ac`.
- CloudFront invalidation `I67XFWKAKNQ2F9V8HM51DQY4U2` (`/*`) Completed. 61 public file/route hashes and 384 live browser checks PASS at 360/390/430/1440 px in VI/EN; 0 runtime/HTTP errors and no business write requests.
- No backend/schema/native release or real OTP/payment/refund/payout test was performed. Existing service activation boundaries remain outside this UI release.

## Incremental Web S3 update — 22:31 UTC+7, 3 December 2026 (Complaints & Customer Refunds UI/UX Upgrade)

- Scope: **Web S3/CloudFront only** (6 files: `frontend/src/shared/components/complaints/ComplaintPrimitives.tsx`, `frontend/src/shared/components/complaints/ComplaintConversation.tsx`, `frontend/src/web/roles/user/components/CustomerComplaintPanel.tsx`, `frontend/src/web/roles/accountant/components/ComplaintReviewPanel.tsx`, `frontend/src/web/roles/accountant/components/CustomerRefundPanel.tsx`, `docs/deployment-web-2026-12-02.md`). Upgraded complaint & customer refund portals across Customer, Reviewer, and Accountant views: structured `InlineAlertBanner` + `ApiRequestError` localization, one-click `CopyIdButton` with copy feedback, reconciliation progress bar + remaining amount indicator, quick `50%` / `100%` amount presets and `QUICK_BANK_CODES` (`VCB`, `TCB`, `MB`, `ACB`, `BIDV`, `CTG`, `VPB`) pills, auto-expanded customer detail + `NEEDS_INFORMATION` action callout + character counters, mobile queue/detail switch (`← Hàng chờ`) + scrollable status filter chips, and SHA-256 fingerprint badges on evidence files and bank refund receipts.
- Backend compatibility note: Local backend Complaints & Refunds tests (`mvn test -Dtest=CustomerComplaintIntegrationTest,CustomerRefundIntegrationTest`) passed **20/20** (`Tests run: 20, Failures: 0, Errors: 0, Skipped: 0`) against local migrations `V56–V58`, **but EC2 production currently runs `V55` without this unreleased financial/complaint slice deployed** (no EC2 backend or DB change was performed in this Web S3 update).
- Verification: `cd frontend && npx tsc --noEmit && npm run build` (`tsc -b && vite build`, 2280 modules) and `git diff --check` passed. Live HTTPS 200, SHA-256 parity, and bundle marker checks passed on `/` and hashed chunks; visual browser screenshots could not be captured because Google Chrome was absent on the host (`/Applications/Google Chrome.app` absent).
- S3 publication: synced immutable hashed assets under `s3://arenapulse-online-fe-592229131176/assets/` (`public, max-age=31536000, immutable`, no `--delete`) and atomically swapped `index.html` using `--if-match "dcc07998bdc045d9bb08eb25b3360c57"` → new ETag `"8ef62dad04e2acf1e13d4b1b7ccd923e"` (`no-cache,no-store,must-revalidate`). Previous `index.html` archived at `/tmp/arena-web-s3-rollback-20261203-223013/index.html.prev`.
- CloudFront (`E1CBOJA74ST4DL`) invalidation `IAFS33ZPSZGV6N3XBBOGA6334T` (`/*`): **Completed**.
- Live HTTPS SHA-256 verification on `https://arenapulse.online`:
  - `/` (`index.html`): `887d1e2dece86815d450ab5a1f17acb1d4bfc76e6d5a6991ec07e6dade18dcf3`
  - `/assets/index-CL5928gA.js`: `5ae253615804346a40e43e1f8719f0c5d3c2072302ff02ba84faba14bb9b7d92`
  - `/assets/index-DQEaND0i.css`: `9bbde2a2b03d61b9d49850c31dd25402879b9af6e4a0d963292cecf9168d5ef3`
  - `/assets/ComplaintConversation-CBAVEq9v.js`: `1ff929945c49c0f79891c7df39d233ba14f63c58a04450678003864021a2dc83`
  - `/assets/AccountCenterPage-Dbdbzo_p.js`: `436ac55b5b5f597938d8982707e8f0d12b789b6306c0ec19b669d72b16d0935b`
  - `/assets/GovernancePage-BNEF9bfV.js`: `ac3d7b55672bc54dd97001247f08bd6dcc15a0429436d6e2d3bbea5ed84af92c`

## Incremental Web S3 update — 13:54 UTC+7, 4 December 2026 (Checkout Payment Method Redesign & Per-Sport Player Capacity Classification)

- Scope: **Web S3/CloudFront** (plus matching Mobile TypeScript sources under `mobile/`):
  - Web FE (`frontend/src/`): `BookingPipelineAndQrSection.tsx` (redesigned Block 2 into symmetric 2-card interactive selector: **Chuyển khoản ngân hàng** vs **Thanh toán trực tiếp tại sân**, synced 2-way with Block 1, showing full frozen rental price on direct payment; added compact court capacity badge to checkout summary), `CheckoutPaymentQr.tsx`, `MarketplaceExplorerSection.tsx` (always-visible per-sport format & player-count chip bar + collapsible 5-sport capacity guide matrix), `CourtPlayBadges.tsx` (declared capacity vs transparent sport-standard fallback), `HomeShowcaseSections.tsx` (compact player-capacity badge on featured cards), `CreateCourtGroupModal.tsx` (inline per-sport format & capacity declaration during group creation with auto-save to `/play-profile`), `CourtPlayProfileEditor.tsx`, `courtDiscovery.ts`, `courtDiscovery.ts` i18n, `vi.json`, `en.json`, and 1 leftover build-blocking reference in `AccountantAuditPortal.tsx` (`isLedgerBalanced` → `ledgerBalanceState`).
  - Mobile (`mobile/src/`, verified with `npm run typecheck`): `mobile/src/data/courtFormats.ts`, `types/domain.ts`, `services/apiClient.ts` (`getCourtPlayProfiles` + `saveCourtPlayProfile`), `CourtCard.tsx`, `CourtsScreen.tsx`, `CourtDetailScreen.tsx`, `CheckoutScreen.tsx`, `LessorPortalScreen.tsx`, `vi.json`, `en.json`.
- Backend handoff note: Inline `formatCodes` support inside `POST /api/v1/inventory/groups` (`ResourceGroupRequest`) + seeding/backfilling `court_play_profiles` on existing/production court groups remain for Codex BE scope.
- Verification: `cd frontend && npx tsc --noEmit && npm run build` (`tsc -b && vite build`, 2286 modules), `cd mobile && npm run typecheck`, and `git diff --check` passed. Live HTTPS 200, SHA-256 parity, and bundle marker checks passed on `/` and hashed chunks.
- S3 publication: synced immutable hashed assets under `s3://arenapulse-online-fe-592229131176/assets/` (`public, max-age=31536000, immutable`, no `--delete`) and atomically swapped `index.html` using `--if-match "8ef62dad04e2acf1e13d4b1b7ccd923e"` → new ETag `"46856feabc88139b541593da41a41c84"` (`no-cache,no-store,must-revalidate`). Previous `index.html` archived at `/tmp/arena-web-s3-rollback-20261204-135330/index.html.prev`.
- CloudFront (`E1CBOJA74ST4DL`) invalidation `I9IUI5BEHUJ1ZZ95LFNIQVYT9U` (`/*`): **Completed**.
- Live HTTPS SHA-256 verification on `https://arenapulse.online`:
  - `/` (`index.html`): `ccddd37e2bfcd4df438be8f7568c26311ad71e3b3c4716d61d47ea9b9907aeef`
  - `/assets/index-BHHezRic.js`: `171bfbe6f78c9cd9c353dd841ca09af454d3ec1cebb086e7544d741c628141c4`
  - `/assets/index-Co8yvhoJ.css`: `3bae99d55dbc8b784547e8ad3e4f01f0003b9998a25861cb7730a23bb042ef08`
  - `/assets/CheckoutPage-dI8sHM9M.js`: `125cfb02729a901efd3d907d5e1c6170897b72a0557658e3f16b38730f99f74f`
  - `/assets/CourtsPage-BWpuQ4bU.js`: `5ee4242d41a641299a810f2c8927fc00b3a20f62926ea3fbd7c07dfcec1f244f`
  - `/assets/GovernancePage-CJCbJrim.js`: `a73fefc5675c9875abd693c8852a9a64afa32ebed847313416e9237ff174693c`

## Incremental Web S3 update — 14:43 UTC+7, 4 December 2026 (3-Mode Lessor Check-in QR / PIN / Both & Redesigned Ticket Email Template)

- Scope: **Web S3/CloudFront** (plus matching Mobile TypeScript sources under `mobile/` and redesigned HTML email template artifact under `docs/`):
  - Web FE (`frontend/src/`): `shared/utils/checkinMode.ts` (`normalizeCheckinMode`, `checkinSupportsQr`, `checkinSupportsPin`, `resolveTicketPassDisplay`), `shared/types/marketplace.ts`, `App.tsx`, Lessor authoring/management (`CreateCourtGroupModal.tsx`, `CourtPostSpecsEditor.tsx`, `LessorPartnerPortal.tsx` supporting 3 modes: `QR_STAFF` QR-only, `PIN_COUNTER` PIN-only, `QR_AND_PIN` Both QR & PIN), discovery/detail (`MarketplaceExplorerSection.tsx`, `CourtDetailView.tsx`), strict mode-aware customer ticket display across `BookingPipelineAndQrSection.tsx`, `CustomerSchedulePage.tsx`, `AccountCenterPage.tsx`, `FairwayHeader.tsx` (fixing `QR_STAFF` leaking `checkinPinCode`), and VI/EN locales (`vi.json`, `en.json`).
  - Mobile (`mobile/src/`, verified with `npm run typecheck`): `utils/checkinMode.ts`, `types/domain.ts`, `services/apiClient.ts`, `LessorPortalScreen.tsx` (3-option `PillChip` selector), `CheckoutScreen.tsx`, `ScheduleTicketsScreen.tsx`, `vi.json`, `en.json`.
  - Email template design artifact: `docs/email-design-booking-ticket-pass-2026-12-04.html` (boarding-pass HTML/CSS table layout with emerald brand header, 2-column quick summary, perforated divider, structured venue info, 3-row tabular-nums payment breakdown, amber reminder, and all 3 `{{verificationBlock}}` variants for `QR_STAFF`, `PIN_COUNTER`/`MANUAL`, and `QR_AND_PIN`). Not written directly into `src/main/resources/templates/email/booking-ticket-pass.html` because `codex-payos-01a2351e` still holds an active claim on that file in `.git/arena-agent-sync/state.json`.
- Backend handoff note: EC2 backend was not modified in this release. `QR_AND_PIN` persistence (Flyway `CHECK` constraint migration, `UpdateCourtGroupRequest`/`UpdateVenueSettingsRequest` `@Pattern`, `InventoryMapper`, `TicketPassService`/`CustomerTicketReadService` mode-strict payload, `CheckInService`, `TicketEmailTemplateRenderer` 3-mode branch + adopting `docs/email-design-booking-ticket-pass-2026-12-04.html`) and missing `notif.*` keys in `messages*.properties` are handed off to Codex. Live email delivery also remains dependent on EC2 SMTP credentials.
- Verification: `cd frontend && npx tsc --noEmit && npm run build` (`tsc -b && vite build`, 2287 modules), `cd mobile && npm run typecheck`, and `git diff --check` passed. Live HTTPS 200, SHA-256 parity, and bundle marker checks (`Chỉ quét mã QR`, `Cả hai: Mã QR & Mã PIN`, `QR_AND_PIN`) passed on `/` and hashed chunks.
- S3 publication: synced immutable hashed assets under `s3://arenapulse-online-fe-592229131176/assets/` (`public, max-age=31536000, immutable`, no `--delete`) and atomically swapped `index.html` using `--if-match "46856feabc88139b541593da41a41c84"` → new ETag `"3885a4d46ddcd0e467e677275b741d43"` (`no-cache,no-store,must-revalidate`). Previous `index.html` archived at `/tmp/arena-web-s3-rollback-20261204-144241/index.html.prev`.
- CloudFront (`E1CBOJA74ST4DL`) invalidation `IA27J744PZN0SU8ZTKQL36VNII` (`/*`): **Completed**.
- Live HTTPS SHA-256 verification on `https://arenapulse.online`:
  - `/` (`index.html`): `2cf112424a3c045249bb15bc1f3a8db74c3733ebb4a2409ed79c8cad9bc3b79d`
  - `/assets/index-BaFWMioF.js`: `206abf3c80171f57152014c9e8bd7c94233ed4198fead3f0f3f78fb240e5090a`
  - `/assets/index-f25Oqjxh.css`: `7374cca8fc8e86c374afd5c9c2500c56870fdf09957c7dd352dfc40459ee4c53`
  - `/assets/CheckoutPage-rlF1Yggh.js`: `872bdf5cba4b54e3a9230a8708e4a5aacb42ddd6715ad3b824360776ca33adde`
  - `/assets/CustomerSchedulePage-6qjpjm-c.js`: `5c4d049568e2cc52940db44d90b7a483666e36c7883cd0699829e6498e35b584`
  - `/assets/GovernancePage-BdT92cvy.js`: `de226d37cea137ab8871981e24fb8c6248d7ce3033eb1bd986b5731f5cf06bdc`

## Incremental Web S3 update — 15:20 UTC+7, 4 December 2026 (METERED Hourly-Rental 2-Scan START/STOP QR Ticket Pass & Email Template)

- Scope: **Web S3/CloudFront** (plus matching Mobile TypeScript sources under `mobile/` and dedicated METERED HTML email design template under `docs/`):
  - Dedicated METERED email template: `docs/email-design-metered-ticket-pass-2026-12-04.html` (2-scan START & STOP QR boarding-pass layout with hourly rate, rounding increment & minimum billable minutes, prepaid cap vs post-STOP settlement disclosure, `MULTIPART_MODE_RELATED` inline-only QR guidance with zero attachment, and iPhone-safe nowrap footer). Verified with isolated Brevo SMTP test email (`attachment=NONE`).
  - Web FE (`frontend/src/`): `shared/types/marketplace.ts` (`rentalMode`, `meteredHourlyRateVnd`, `meteredBillingIncrementMinutes`, `meteredMinimumBillableMinutes` on `MyTicketRecord`), `shared/utils/checkinMode.ts` (`resolveTicketPassDisplay` returning `isMeteredQr: true` and ensuring QR visibility for `METERED`), `BookingPipelineAndQrSection.tsx`, `CustomerSchedulePage.tsx`, `AccountCenterPage.tsx`, and VI/EN locales (`vi.json`, `en.json`).
  - Mobile (`mobile/src/`, verified with `npm run typecheck`): `types/domain.ts`, `utils/checkinMode.ts`, `CheckoutScreen.tsx`, `ScheduleTicketsScreen.tsx`, `vi.json`, `en.json`.
- Backend handoff note: EC2 backend was not modified and production `METERED` groups remain **0**. Backend enforcement (requiring QR-capable `checkinMode` on `METERED` groups, exposing `rentalMode` & metered rate fields on `TicketPassSnapshot`/`CustomerTicketRow`/`MyTicketResponse`, and rendering `docs/email-design-metered-ticket-pass-2026-12-04.html` in `TicketEmailTemplateRenderer` for `METERED`) is handed off to Codex.
- Verification: `cd frontend && npx tsc --noEmit && npm run build` (`tsc -b && vite build`, 2287 modules), `cd mobile && npm run typecheck`, and `git diff --check` passed. Live HTTPS 200, SHA-256 parity, and bundle marker checks (`Thuê theo giờ · Quét QR 2 lần`, `Lần quét 1 (Bắt đầu)`, `Lần quét 2 (Kết thúc)`) passed on `/` and hashed chunks.
- S3 publication: synced immutable hashed assets under `s3://arenapulse-online-fe-592229131176/assets/` (`public, max-age=31536000, immutable`, no `--delete`) and atomically swapped `index.html` using `--if-match "3885a4d46ddcd0e467e677275b741d43"` → new ETag `"70601102129e6f4df654996471aa837d"` (`no-cache,no-store,must-revalidate`). Previous `index.html` archived at `/tmp/arena-web-s3-rollback-20261204-151957/index.html.prev`.
- CloudFront (`E1CBOJA74ST4DL`) invalidation `I9JANID1LQ6V7XU2LQ761TFRPJ` (`/*`): **Completed**.
- Live HTTPS SHA-256 verification on `https://arenapulse.online`:
  - `/` (`index.html`): `08c1fdbeb6a0cdb6d39937b79189cb1b2d393136b4825e0a611eb7d36e00ec32`
  - `/assets/index-CL_UVjmI.js`: `58f209d6cee632fc8154f347c458db900661ef0ab187ac9338f6bd3e17fd0af3`
  - `/assets/index-DPgD_MEK.css`: `21ad96df838d0a2c0acdd8287c5c54069463d2e99062763be47ff17b7dc19864`
  - `/assets/CheckoutPage-U0nsfqLF.js`: `9a85fd2bbd1b6b370aea559198c50dd4c9c299be6dca1590fbaf518374d470e6`
  - `/assets/CustomerSchedulePage-8Wuj46nD.js`: `5ad4efd98cfd54d6ec43793d7d8ded9ddc556ba1da3ca43f13ee83ca7f1d84f8`
  - `/assets/AccountCenterPage-C6eAHNg-.js`: `99820e2ab80075299285010a0217607ec39a4d8b2b74a105675f90f3bb83f658`

## Incremental Web S3 update — 15:57 UTC+7, 4 December 2026 (Clean-Code Per-Role Frontend Layout & Lazy Workspace Architecture)

- Scope: **Web S3/CloudFront** (clean-code architectural refactor, zero visual/functional regressions; documented in `docs/frontend-role-architecture-2026-12-04.md`):
  - Shared layout primitives & registry (`frontend/src/web/layouts/`): `roleNavigationTypes.ts`, `RoleSystemFrame.tsx`, `roleNavigationRegistry.ts`, and slimmed `FairwayHeader.tsx` (-253 lines of inline per-role nav branching).
  - Explicit symmetric per-role system layouts (`layouts/<role>Nav.ts`, `layouts/<Role>SystemLayout.tsx`), lazy workspace pages (`pages/<Role>WorkspacePage.tsx`), and barrel exports (`index.ts`) for all 6 role systems: `user`, `lessor`, `staff`, `accountant`, `moderator`, `admin`.
  - Replaced monolithic `auth/MonteCarloAndRoleCenterSection.tsx` (formerly bundled into a 952.13 kB `GovernancePage` chunk) with `auth/RolePortalRouter.tsx` (9.56 kB) + `InternalPortalAccessGate.tsx` + `FallbackAuthModal.tsx` lazily loading each role's own workspace chunk; moved Admin reconciliation polling and Moderator/Admin KYC queue state out of `auth/` into `AdminWorkspacePage.tsx` and `ModeratorWorkspacePage.tsx`. Kept `GovernancePage.tsx` and `MonteCarloAndRoleCenterSection.tsx` as backward-compatible facades.
- Verification: `cd frontend && npx tsc --noEmit && npm run build` (`tsc -b && vite build`, 2308 modules) and `git diff --check` passed. Live HTTPS 200 and SHA-256 parity matched on `/` and all 8 verified chunks (`RolePortalRouter`, `AdminWorkspacePage`, `AccountantWorkspacePage`, `ModeratorWorkspacePage`, `LessorWorkspacePage`, `StaffWorkspacePage`, main JS/CSS).
- S3 publication: synced immutable hashed assets under `s3://arenapulse-online-fe-592229131176/assets/` (`public, max-age=31536000, immutable`, no `--delete`) and atomically swapped `index.html` using `--if-match "70601102129e6f4df654996471aa837d"` → new ETag `"e4b2b96d1baeb1f43f529fc97e7a33a5"` (`no-cache,no-store,must-revalidate`). Previous `index.html` archived at `/tmp/arena-web-s3-rollback-20261204-155658/index.html.prev`.
- CloudFront (`E1CBOJA74ST4DL`) invalidation `I8RV2UU9WOXICQ6FA304FOJ109` (`/*`): **Completed**.
- Live HTTPS SHA-256 verification on `https://arenapulse.online`:
  - `/` (`index.html`): `50060c4a75d84dd773eb34fc0cbf5608ea7e569f1e76dd5ae966f2cf74d173bf`
  - `/assets/index-CJx7c-X0.js`: `671bb475971fbfd8e0bb535bd4ad5a9eca41cf33a43e7973faefadf875603c83`
  - `/assets/index-zw3XDem2.css`: `79f07167348458c3480fdb9cf88b8c700ebd7c48fa35ea7734d5409d370ff74d`
  - `/assets/RolePortalRouter-lmZ8h1Ji.js`: `47a2623c8cd7aceecfe97ae8801343b8ec9e77f5e04a0191384a8e1b38faf423`
  - `/assets/AdminWorkspacePage-ieRuAcE0.js`: `b2738562507f497e59059bd459c7a90067767c9d09995fa6cc16349eaebaf762`
  - `/assets/AccountantWorkspacePage-BEl-f9xX.js`: `d98ec2252c79268f34f8b18efca1c0e4bbd4b1382dda8c37a01d9b7367b94043`
  - `/assets/ModeratorWorkspacePage-deT_p8Hc.js`: `f8980e2d31256ee2d344130cbda507001b1a0c6e31ede2758e470e1d1c50887f`
  - `/assets/LessorWorkspacePage-CptEYV-a.js`: `9e75c574b9679a7ee606cc640551f0db4f0ebfc32b42532306d1721696d4bd73`
  - `/assets/StaffWorkspacePage-uh7djAKL.js`: `49a2ca353df8f2559255230bfae530c9a410612b57de6b12086bf066c2b80e44`

## Incremental Web S3 update — 16:19 UTC+7, 4 December 2026 (Complete Web VI/EN UI Localization & Dynamic Content Translation Hooks)

- Scope: **Web S3/CloudFront**:
  - Eliminated remaining hardcoded Vietnamese UI strings in `WebFooter.tsx`, `LegalPolicyPage.tsx` (both Responsible Owner and Public Pricing & Refund Policy cards), and `PublicPolicyAndContactSection.tsx` (localized `rangeVi`/`rangeEn` and `baseVi`/`baseEn`), adding matching VI/EN keys in `vi.json` and `en.json` (`5409/5409` exact parity, `0` Vietnamese diacritic leaks in `en.json`).
  - Upgraded `frontend/src/shared/i18n/dynamicTranslator.ts` (skips ASCII/already-English strings, batches >60 items in slices of 60 into `/api/v1/i18n/translate-batch`, caches up to 500 entries in `localStorage`).
  - Wired `useDynamicTranslatedLookup` in `CourtDetailView.tsx` (`description`, `specs.surface`, `specs.lighting`, `specs.dimensions`, `specs.roofType`, `specs.venueRules`, `specs.highlights`, `specs.amenities`), `CourtShopeeReviewSection.tsx` (`commentText`, `lessorReply`, `quickTags`), and `CommunityHubPage.tsx` (`title`, `body`, `districtArea`, parent & reply comment bodies).
- Backend handoff note: EC2 backend was not modified. Live `/api/v1/i18n/translate` still falls back to static dictionary + diacritic-stripping because `app.i18n.translator.endpoint` is unconfigured, and `InventoryService` only stores `translations.name` on creation (omitting `description`, `specs`, and updates). Handed off to Codex to wire a real translation provider + persist full `translations` on create/update.
- Verification: VI/EN locale parity check (`5409/5409`, `0` missing, `0` leaks), `cd frontend && npx tsc --noEmit && npm run build` (`2308` modules), and `git diff --check` passed. Live HTTPS 200, SHA-256 parity, and bundle marker checks (`Responsible owner`, `Public Pricing & Cancellation / Refund Policy`, `95,000 – 220,000 VND / hr`) passed.
- S3 publication: synced immutable hashed assets under `s3://arenapulse-online-fe-592229131176/assets/` (`public, max-age=31536000, immutable`, no `--delete`) and atomically swapped `index.html` using `--if-match "e4b2b96d1baeb1f43f529fc97e7a33a5"` → new ETag `"5c29415a6a43b96657ec8409c75986fd"` (`no-cache,no-store,must-revalidate`). Previous `index.html` archived at `/tmp/arena-web-s3-rollback-20261204-161907/index.html.prev`.
- CloudFront (`E1CBOJA74ST4DL`) invalidation `I9V0NUIGGP07WDQ2WRD5Q1DN9Y` (`/*`): **Completed**.
- Live HTTPS SHA-256 verification on `https://arenapulse.online`:
  - `/` (`index.html`): `75259c593253fbdc3232b6c29f30f231e3f96736ad8768d22a206ea79b82c163`
  - `/assets/index-nNed_3I4.js`: `74dd905c74d4c7ff38e2540273901838dab7e363db82e776c35c690b4e4cf271`
  - `/assets/dynamicTranslator-m0HUZRDy.js`: `5167856cbaf367c894f3d04a6768e82117a590e6990c2d318e21e63d66b69729`
  - `/assets/LegalPolicyPage-DbEK5jaK.js`: `e26481690381b02543a508ea5daf7d3cf55c1279b063b61bbe18e3a4f13dbeb9`
  - `/assets/CourtsPage-DkuH20ed.js`: `c00d7010a3897cb0427b2093d0f16d1faa3bd83a80cf04062b4095ea99c72600`
  - `/assets/CourtShopeeReviewSection-DGdbLsBF.js`: `a77272e080a7fb5c8cf554fe098e76ead2d5e8214e29c09081410d753494a1b8`
  - `/assets/CommunityHubPage-DVMTm8ra.js`: `bd3ecbb08fe354bfc6876439e4845cbd47545cc6623634ce452208b4ba85700b`

## Incremental Web S3 update — 16:52 UTC+7, 4 December 2026 (Hardened Lessor Identity & Venue Credibility Onboarding UI)

- Scope: **Web S3/CloudFront** (100% backward-compatible with current V55 production backend):
  - New modular KYC components: `frontend/src/web/roles/lessor/components/KycDocumentUploadCard.tsx` (live image thumbnails, PDF preview, 10 MB validation, mobile camera capture `capture="user"` / `capture="environment"`, duplicate-file warning badge), `VenueLocationPickerCard.tsx` (on-site GPS capture with accuracy warning >150m, Google Maps link/coordinate parser with Vietnam bounding-box check, Verify on Maps preview), and `frontend/src/shared/api/lessorKycApi.ts` (browser SHA-256 deduplication + backward-compatible 6-file multipart submission).
  - Upgraded `LessorOnboardingSection.tsx` + `RolePortalRouter.tsx` + `lessorLegalValidator.ts` + `marketplace.ts`: signed-in Account Identity Binding banner, live CCCD DOB/Gender consistency pill, mandatory **Selfie holding front of ID card** (`selfieWithCccd`), client-side SHA-256 duplicate blocking across all 6 slots, mandatory **GPS/Maps venue pin** + **Storefront/signage photo** (`facadePhoto`), live **Bank Account Holder ↔ Representative/Entity** match indicator, **4-Layer Trust Summary** before submission, and live **6-Point Trust Readiness Checklist** (`0/6 → 6/6`).
  - Full VI/EN locale parity (`5461/5461`, `0` missing, `0` Vietnamese chars in `en.json`).
- Backend handoff note: EC2 backend was not modified. Real OTP delivery for lessor onboarding (disabling `kyc.otp.sandbox-hint:true` and sending real Brevo/eOTP OTP), DB persistence & 6-file SHA-256 enforcement for `selfieWithCccd` + `facadePhoto` + GPS coordinates, copying verified coordinates to `Tenant` on approval, per-user pending deduplication, `GET /api/v1/lessor-applications/me`, and internal document-preview endpoint for Admin/Moderator are handed off to Codex.
- Verification: VI/EN locale parity (`5461/5461`), `cd frontend && npx tsc --noEmit && npm run build` (`2311` modules), and `git diff --check` passed. Live HTTPS 200, SHA-256 parity, and bundle markers (`Ảnh chân dung cầm CCCD mặt trước`, `Ảnh mặt tiền & bảng hiệu cơ sở sân`, `Xác minh vị trí thực địa cơ sở (GPS / Google Maps)`) passed.
- S3 publication: synced immutable hashed assets under `s3://arenapulse-online-fe-592229131176/assets/` (`public, max-age=31536000, immutable`, no `--delete`) and atomically swapped `index.html` using `--if-match "5c29415a6a43b96657ec8409c75986fd"` → new ETag `"0cf3b3f3e66806a78ddfa0450e16fbc8"` (`no-cache,no-store,must-revalidate`). Previous `index.html` archived at `/tmp/arena-web-s3-rollback-20261204-165122/index.html.prev`.
- CloudFront (`E1CBOJA74ST4DL`) invalidation `IAIFI90OR4ACX2UOTNZHQ3HP7X` (`/*`): **Completed**.
- Live HTTPS SHA-256 verification on `https://arenapulse.online`:
  - `/` (`index.html`): `eb4b1256d918973e820e3e3b450b8579eb9256eb51daec2a3a557837e0d74bd3`
  - `/assets/index-DiiHjGtL.js`: `92cc0d535c63693f0c1b8ceb086d5e1516a6e5f2be0a2183d549fe3f3ac49f26`
  - `/assets/index-Z-Vh_Tdo.css`: `409123f19f9065ccec19314898fe60c20a57a0b4421258a1d4a6c7e3fef6b88b`
  - `/assets/LessorOnboardingSection-Bt5VLvkk.js`: `fc14fbcfed34c76d95db12881bfd0096ef11fc60531f248abe78a95d7d44ebd1`
  - `/assets/RolePortalRouter-D4Mctdgw.js`: `bf7afe3ee9d15a8f2645cbd3dedbd4f2b8deb9ddbae61b1fb3b7dd13e7544489`
  - `/assets/lessorLegalValidator-UM-0S04_.js`: `8329b0da1b9b6f68d7c4b3eb2bfb38a036d2c4b761ee94ab1cfedcc55ebdd850`

## Incremental Web S3 update — 19:25 UTC+7, 4 December 2026 (Complete Nearby Venue Discovery FE — Web + Mobile)

- Scope: **Web S3/CloudFront** + **Mobile FE source** (fail-closed, zero GPS persistence, preserves all `data-testid` contracts in `docs/nearby-court-discovery-2026-12-04.md`):
  - Web (`frontend/src/shared/api/nearbyCourtsApi.ts`, `frontend/src/shared/types/marketplace.ts`, `frontend/src/web/roles/user/components/nearby/useNearbyCourts.ts`, `NearbyControls.tsx`, `NearbyProximityStrip.tsx`, `MarketplaceExplorerSection.tsx`, `CourtDetailView.tsx`):
    - Separated HTTP 404/502/503/504 into explicit `'service_unavailable'` error state so the UI truthfully states when the backend nearby endpoint is not yet deployed/available instead of conflating it with generic network errors.
    - Added 1-tap radius pills (`1, 3, 5, 10, 25, 50 km`), live GPS accuracy & 5-minute freshness countdown pill (`±XXm · còn ~X phút`), and 1-tap **"Mở rộng lên X km"** recovery button when 0 hits are found within the selected radius.
    - Added `NearbyProximityStrip` (`data-testid="nearby-venue-strip"`) grouping nearest venue complexes with distance badges, court-group counts, quick focus, and destination-only Google Maps directions (`mapsDirectionsUrl`).
    - Added destination-only **"Chỉ đường ↗"** link in `CourtDetailView.tsx` via `mapsVenueDirectionsUrl` (prefers verified venue coordinates when returned by BE; falls back cleanly to venue name/address without leaking user origin).
  - Mobile source (`mobile/src/services/nearbyCourtsApi.ts`, `mobile/src/screens/CourtsScreen.tsx`, `mobile/src/components/courts/CourtCard.tsx`): added opt-in **"Gần tôi"** (`Near me`) discovery toggle, radius chip selector (`1–50 km`), fail-closed nearest-first sorting, explicit `service_unavailable` / permission / unsupported messaging, and per-card distance pill + Google Maps directions action (`Linking.openURL`).
- Backend handoff note: EC2 backend was not modified. Live PostgreSQL already has valid `latitude`/`longitude` on all `4/4` active production `tenants`, but live `POST https://arenapulse.online/api/v1/search/courts/nearby` still returns `HTTP 404 NOT_FOUND` because the nearby controller/query only exists in local source. Handed off to Codex: (1) deploy nearby backend endpoint with edge rate-limiting & request-body GPS log redaction, (2) expose `venueLatitude`/`venueLongitude`/`locationVerificationStatus` on `PublishedListingResponse` & `MyTicketResponse`, (3) sync verified KYC GPS pins to `Tenant` on approval and guard stale pins on address edits, (4) optionally move availability/time/price sorting into global geo SQL + cursor pagination.
- Verification: `cd frontend && npx tsc --noEmit && npm run build` (`tsc -b && vite build`, `2312` modules), `cd mobile && npm run typecheck` (`tsc --noEmit`), and `git diff --check` passed. Live HTTPS 200, SHA-256 parity, and bundle markers (`Mở rộng lên`, `Các cơ sở gần bạn nhất`, `HTTP 404/503`, `nearby-venue-strip`, `nearby-controls`) passed.
- S3 publication: synced immutable hashed assets under `s3://arenapulse-online-fe-592229131176/assets/` (`public, max-age=31536000, immutable`, no `--delete`) and atomically swapped `index.html` using `--if-match "0cf3b3f3e66806a78ddfa0450e16fbc8"` → new ETag `"47e86d95552a703970666af3db8c9898"` (`no-cache, no-store, must-revalidate`). Previous `index.html` archived at `/tmp/arena-web-s3-rollback-20261204T122348Z-index.html`.
- CloudFront (`E1CBOJA74ST4DL`) invalidation `I15RCTI72Z1KITILMU4ETKFIGV` (`/*`): **Completed**.
- Live HTTPS SHA-256 verification on `https://arenapulse.online`:
  - `/` (`index.html`): `248b6ac069932abb6ab6fc640c8290407def0420d0c2ddfe0a9558b595529ae0`
  - `/assets/index-C1yZp4rC.js`: `1056045bf3fd195342e76d2017fa961c9f18352a4a0a3907f844d709d0d934f9`
  - `/assets/index-BWbCeYjf.css`: `c1b65400b3d79362b44ed3d0e9f1b719c91edfd93a02c037b09fdc7052867bdf`
  - `/assets/CourtsPage-BMTDzuCa.js`: `138add719fc0004f51498600b23be1e95524416e63ba134f7dfe4042cbcd145b`
