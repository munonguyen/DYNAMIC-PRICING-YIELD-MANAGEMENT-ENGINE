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

## Incremental Web S3 update — 10:45 UTC+7, 3 December 2026 (Phone Web polish)

- Release `arena-mobile-web-20261203-104326` deployed the verified phone Web polish to S3/CloudFront only. See [full release and rollback report](deployment-mobile-web-2026-12-03.md).
- Published 42 immutable assets, reused 77 files and conditionally replaced index; no object deletion or other static replacement. Index SHA-256 `6e128d3a879132dd14dd7073f90e0a302580de00a7de5e093dbe3fb7eb2c05ac`.
- CloudFront invalidation `I67XFWKAKNQ2F9V8HM51DQY4U2` (`/*`) Completed. 61 public file/route hashes and 384 live browser checks PASS at 360/390/430/1440 px in VI/EN; 0 runtime/HTTP errors and no business write requests.
- No backend/schema/native release or real OTP/payment/refund/payout test was performed. Existing service activation boundaries remain outside this UI release.
