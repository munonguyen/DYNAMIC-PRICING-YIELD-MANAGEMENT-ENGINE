# Court discovery: formats, people and hourly sample

Research and implementation: **2 December 2026**, Asia/Ho_Chi_Minh. Applies to the five sports currently offered by ArenaPulse. The catalogue defines normal playing formats, not fire-code occupancy or a certification of a venue's dimensions.

| Sport | Format | Players per side | Players simultaneously on one court |
|---|---|---:|---:|
| Football | 5-a-side / 7-a-side / 11-a-side | 5 / 7 / 11 | 10 / 14 / 22 |
| Pickleball | Singles / doubles | 1 / 2 | 2 / 4 |
| Badminton | Singles / doubles | 1 / 2 | 2 / 4 |
| Tennis | Singles / doubles | 1 / 2 | 2 / 4 |
| Basketball | Half-court 3×3 / full-court 5×5 | 3 / 5 | 6 / 10 |

## Primary sources

- [The FA, small-sided law 3](https://www.thefa.com/football-rules-governance/lawsandrules/laws/football-5-5/law-3---the-number-of-players): five/seven on each side, substitutes excluded.
- [IFAB, law 3](https://www.theifab.com/laws/latest/the-players/): maximum eleven per side, including the goalkeeper.
- [USA Pickleball, summary](https://usapickleball.org/rules/summary/): singles and doubles; these formats use the same court dimensions.
- [BWF laws, effective 26 April 2025](https://extranet.bwf.sport/docs/document-system/81/1466/1470/Section%204.1%20-%20Laws%20of%20Badminton%20-%2026%20April%202025%20V5.0%20(2)%20.pdf): definitions of singles and doubles. Do not use future January 2027 rules as current rules.
- [ITF, 2026 rules](https://www.itftennis.com/media/7221/2026-rules-of-tennis-english.pdf): singles/doubles, court and service rules.
- [FIBA, 3×3 rules explanation](https://www.fiba.basketball/en/news/fcom-3x3-v2-inside-fiba-3x3-rules-of-the-game): three players per side on half court.
- [FIBA, basketball](https://about.fiba.basketball/en/our-sport/basketball): two teams of five. The official 2026 rule changes effective 1 October 2026 also retain this definition.

Sources were researched using TinyFish and checked against the federation pages/PDFs. Values are small factual paraphrases; no rulebook is reproduced.

## Product decisions

1. **Sport → format → simultaneous people**, with a separate billing-mode filter. “Sân 7 người/đội” means 14 people in play, not seven in total. Numbers exclude substitutes and spectators. Physical-court inventory remains separate.
2. A lessor explicitly declares the formats that each physical court in a homogeneous group actually supports. If courts differ, create separate groups. Multiple supported rulesets may be declared only when the physical courts actually support them. Per-unit overrides, dimensions, playing-surface certification and total venue occupancy are not implemented by this metadata.
3. Existing real listings remain **unknown** until the owner confirms them. No migration guesses from sport, photos, text, physical-court count or historic seeds. Unknown listings stay discoverable without a format/people constraint, and are excluded when a specific declaration is required.
4. Cards and detail views display the declaration; the manager editor can save or clear it. Creating a court first obtains the real backend UUID, then offers a separate declaration step. A failed declaration never repeats group creation.
5. Backend search uses canonical PostgreSQL declarations and filters **before pagination**, with a separate true total count. Existing keyword search also recognizes declared format aliases. The UI applies matching semantics and cancels stale search requests.
6. Owner read/write requires MANAGER of that tenant or platform ADMIN. A row lock plus expected version rejects stale/concurrent writes with 409. The user must explicitly reload; the client never overwrites a newer declaration automatically. Public metadata is restricted to active, published groups in active tenants.

## Two different meanings of hourly rental

The existing 1h–5h booking selector is a **fixed slot**: start/end are selected in advance. It does not demonstrate billing from real START to STOP.

The new always-visible sample on `/courts?sample=hourly` explains the second model. It is clearly separate from real listing results/counts, has no booking ID or payment actions, and works even when filtering returns no live METERED listings. Pickleball singles/doubles is illustrative only.

Example settings: 100,000 VND/hour; 15-minute billing block and minimum; 240-minute cap. Used 31 minutes rounds to 45 minutes, producing **75,000 VND**. The 325,000 VND difference against a hypothetical 400,000 VND cap is an arithmetic illustration, **not an initiated or completed refund**. The sample has no QR, bank call, voucher, hold or real START/STOP operation.

Do not enable real METERED courts based on the sample. The earlier deployment handoff still identifies unfinished booking UI/retry keys, final settlement/voucher posting, missing-STOP handling and real refunds. Metadata and an interactive calculator do not complete those workflows.

## API and storage

- `GET /api/v1/catalogue/court-formats`: versioned eleven-option catalogue.
- `GET /api/v1/catalogue/court-play-profiles?groupIds=...`: public batch, max 100 IDs per request.
- `GET/PUT /api/v1/inventory/groups/{id}/play-profile`: authenticated owner metadata, `formatCodes` and `expectedVersion`.
- `GET /api/v1/search/courts`: `q`, `sport`, `tenantId`, `formatCode`, `players`, `rentalMode`, `limit`, `offset`.
- Additive V55 `court_play_profiles` table. Existing rentals, prices, financial ledgers and court inventory are not rewritten.
- Canonical catalogue: `src/main/resources/catalogue/court-formats.json`; matching frontend constants are checked by the contract test.

## Verification and limits

Evidence is under `docs/assets/court-discovery-2026-12-02/` and the deployment report. Initial discovery+regression run: 126 passing tests. Metered regression: 16 passing tests; Surefire evidence was recovered after a full disk interrupted only packaging/report output. After the independently deployed SMS update, the combined source passes **175 tests** with no main-source drift. The exact merged executable separately passes the V54→V55 runtime acceptance; all non-discovery JAR entries, including SMS, are preserved byte for byte.

The responsive Web UI has 20 pure contract/arithmetic checks and browser coverage of filters, unknown declarations, sample arithmetic, owner CAS/reload and the post-create step. Browser checks use a separate Chrome profile with synthetic local API fixtures; they do not prove real bank settlement, OTP delivery, a native mobile build or physical-device acceptance.
