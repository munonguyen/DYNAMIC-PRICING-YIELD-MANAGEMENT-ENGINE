# ArenaPulse identity — approved 2 December 2026

The owner approved the architectural **A** with the lime court-line accent in chat (“logo này cũng ổn rồi”). This delivery applies that exact symbol to the local source. **It has not been deployed or released to installed mobile apps.**

## Master and usage

- [Editable Figma master](https://www.figma.com/design/3rt9Qgwlg5eMLu1XSgqAHt), approved generated symbol `1:2`; identity board `2:2`.
- Forest `#16422C`, lime `#B8F36B`, white `#FFFFFF`. Keep the accent lime on both light and dark surfaces. Use white for the A and wordmark on dark surfaces; forest on light surfaces.
- The symbol uses the same two vector paths in Web, React Native, favicon and exported assets. No gradients, shadows or effects are required. Preserve proportions and surrounding whitespace.
- The wordmark is **ArenaPulse**. Domain display is optional and uses `.online`; the mark does not depend on a domain suffix. The UI uses the existing application font; standalone lockups have outlined Inter Bold lettering.
- The monochrome Android icon intentionally contains one solid A silhouette for platform tinting. Full-color icons keep the approved lime signature.

Fosta generation was attempted first and failed because its local key was unavailable. The owner chose **Nam Nguyễn's team** for Figma. Figma's paid vector-generation tool created the approved artwork; PNGs are renders of that vector, not replacement artwork drawn in code.

## Delivered surfaces

| Surface | Source / asset |
| --- | --- |
| Web header, footer, login and role center | `frontend/src/shared/components/ui/ArenaPulseLogo.tsx`; existing consumers propagate the change through public and internal role shells |
| Native header and login, all role shells | `mobile/src/components/common/ArenaPulseLogo.tsx` |
| Browser icon and Apple touch icon | `frontend/public/favicon.svg`, `frontend/public/apple-touch-icon.png`; linked in `frontend/index.html` |
| Native installed icon | `mobile/assets/arenapulse-icon.png`, 1024×1024; explicitly referenced by `mobile/app.json` |
| Android adaptive / themed icons | `mobile/assets/brand/{adaptive-icon,monochrome-icon}.png`, 1024×1024; transparent foreground with forest background configured separately |
| Google mobile return page | `frontend/public/auth/google/mobile.html`; static brand image and favicon, authentication script unchanged |
| Booking QR and PIN emails | `src/main/resources/templates/email/booking-ticket-pass.html`, `src/main/resources/brand/arenapulse-logo-light.png`, `QrTicketEmailService.java` |
| Upload to payOS manually | `frontend/public/brand/arenapulse-payos.png`, 1024×1024 with white background |

Downloadable vector/PNG lockups and transparent symbol: `frontend/public/brand/`. Full lockup PNGs are 1392×264 with alpha; the symbol PNG is 1024×1024 with alpha. The email image is displayed at 232×44 and embedded with its own `cid:arenapulseBrand`. Ticket QR still uses `cid:arenapulseTicketQr`, with its original attachment behavior. PIN emails now use multipart MIME for the inline brand image and contain no ticket QR or attachment.

The Web component uses `flex w-fit` so caller-provided responsive `hidden` classes work correctly. Visual review caught duplicate login logos from the old `inline-flex` class overriding `hidden`; the reviewed desktop and 390px login now show one logo each.

Provider logos, customer/venue images, API/payment behavior and unrelated text were outside this visual change. Pre-existing i18n, Expo/EAS configuration and email verification changes were preserved. Some existing `.vn` marketing copy remains outside the logo component; this is not a domain-copy migration.

## Verification

Evidence is in [`assets/brand-2026-12-02/`](assets/brand-2026-12-02/):

- `asset-manifest.json`: 14 delivered asset SHA-256 hashes, PNG dimensions and color modes. PNG decoding, transparent corners for lockups and all native icon references passed.
- Web TypeScript check and Vite production build passed with Node 25 at `/usr/local/bin/node`. Vite retains its existing large-chunk advisory.
- Native TypeScript check passed. Expo/Metro exported **both Android and iOS Hermes bundles**; Expo public config resolves all three icon paths. This is not an AAB/IPA build or device visual acceptance.
- All **5 tests** in `QrTicketEmailAndMoMoTest` passed on an isolated source copy under `/tmp/arenapulse-brand-20261202/backend-check`. GreenMail receives mail locally; the gateway transport in the existing payment tests is mocked. QR mail retains the inline ticket QR and PNG attachment; PIN mail retains its PIN, decodable inline logo and absence of ticket QR/attachments. No public callbacks or real mail delivery were exercised.
- Isolated Chrome reviewed the local production Web build at 1440px and 390px, plus actual-component light/dark size samples, login and the OAuth return page. Screenshots were inspected. No horizontal document overflow or JavaScript runtime exceptions were observed in these views; login has one visible logo at each width. Logo samples and OAuth have no broken images. Homepages were run without a backend and show the expected offline notice and unrelated unavailable media; those captures validate branding/layout only.

`verification.json` records the commands, results and relevant source hashes. `browser-checks.json` records DOM measurements. `brand-board.png` is the Figma identity board; `*-mobile.png` / `*-desktop.png` are local Web captures. Additional SVGs retain the platform icon compositions for future re-export.

## Coordination and release boundary

Read-only audit identified the shared brand consumers. Antigravity's bounded UI task returned `BRAND_UI_BLOCKED` because its headless terminal could not self-claim; it supplied a patch proposal but made no edits/builds. Codex integrated and independently verified the final implementation. The acknowledgment receipt is `81a333b0-c477-4044-a85b-a0fb18523645`.

This Codex thread used local identity `codex-brand-01a2351e` to preserve the separate active Codex password-reset task. Its exact scopes were registered through the shared coordinator's lock/conflict checks; no other task was released or overwritten. All edits stayed in the recorded brand scopes, including the existing email test.

The repository already contains extensive uncommitted changes. A future deployment must select/review the brand changes against the actual deployed baseline; the full dirty worktree and base commit alone do not identify this delivery. Static payOS artwork is prepared locally; no payOS account settings were changed. Native app icons require a new native build/install to appear.
