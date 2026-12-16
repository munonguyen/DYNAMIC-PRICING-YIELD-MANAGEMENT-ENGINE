# ArenaPulse internal news release, 16 December 2026

## Scope

The release adds the internal News & Tournaments portal for managers and staff, tenant filtering, manager correction of staff posts, compact private rosters, explicit API retry states, external-signup contact validation and entrant update notifications. Existing automatic news rotation, score ticker and the isolated sample remain available.

Only reviewed news source is committed. Unrelated local payment, advisor, observability and chat changes are excluded. The backend is an overlay against the observed production JAR, with all other archive entries preserved byte for byte. Migrations V69 and V71 are included. Unreleased V56–V66 and V70 are excluded. PostgreSQL remains the source of truth for entries and capacity, with the existing notification service handling inbox storage and preferences.

## Verified preparation

- Production baseline SHA-256 is 48b2441032e585aa481dcf348bb4223171abfaaaa3174d7b3d4836d4e4d70da7. Its service was active with schema V69 and zero failed migrations.
- Scoped payload includes 31 files. Payload SHA-256 is ddb80be886432fcfc58694debfc5aed26e46e1c0e0a7a3ba492ed331d91edf6f.
- Candidate JAR SHA-256 is 285e3ff524b7abbb9bf71794d57cf39e75d6283caa9585a72208ee5ec4385997.
- All 53 source integration tests and all 53 tests against the exact production-overlay classes passed on disposable PostgreSQL 18. The source test database is separate from production.
- The clean staged frontend TypeScript and Vite build passed. Manager and staff portal menu checks also passed at 390px with zero overflow or runtime errors. Existing large-chunk warnings remain.
- All 16 public, publishing, signup, ticker, Vietnam-date and sample browser scenarios passed with isolated fixtures.
- All 12 additional management checks passed in Chromium and WebKit at 390px and 1280px, including API failures/retry and 27 team entries paginated 25 plus 2. No horizontal overflow or browser runtime errors were observed.

## Deployment outcome

Pending the CI/CD run and production readback. Preparation results above do not establish publication.

## Operational limits

Sample data is available through /news?demo=1 and stays in browser memory. No fictitious result, tournament or registration is inserted into a real venue. A fixture post does not reserve a court slot. Notifications are application inbox messages. No email, SMS, external push or payment collection is added. Automatic retention of registration records remains unimplemented.
