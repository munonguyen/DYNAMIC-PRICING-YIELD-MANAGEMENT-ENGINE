# Venue news, fixtures and tournament registration

## Product outcome

The existing /news article page now carries three related experiences instead of representing sporting activity with generic article cards.

- News remains editorial. Match results, event notices, schedules and tournament invitations are distinguished by sport, state and date.
- A no-button score ticker automatically scrolls today's posted final scores. A one-animation 6.5-second lead rotation advances headlines and recent results. It avoids advancing while the page is hidden, on keyboard focus or while a pointer is touching it. Reduced-motion preference disables animation. Cards animate into view.
- Upcoming fixture cards show sport and format, local Vietnam date and time, named court, venue and address, teams where relevant, and the venue owner or staff author. Dedicated date filters show the schedule.
- Signed-in venue managers and staff use the private operator desk to publish a fixture, notice, final score or tournament. Server-side tenant grants choose the legal venues and assign author identity. A tournament supplies sport, form, entry mode, capacity, deadline, fee/prize disclosure, venue/court and optional organizer question.
- Participants use singles, doubles or team registration. Team size is validated and editable. Football, basketball and volleyball choose team mode as a starting default. The operator may change it. A person's first roster entry is the organizer contact/captain. Only names, an optional player position or number, contact phone/email, and an explicitly selected organizer question are collected.
- Each manager/staff member can filter their venue's tournaments and view a paged roster, participant answers and captain contact. The roster endpoint is private and tenant-scoped. Public event JSON includes an aggregate count, never the private roster.
- Following is opt-in and account-bound. It is stored in PostgreSQL with the published venue. The new-post checkbox fans a notice into the existing personal notification service, which uses configured MongoDB storage or the existing PostgreSQL fallback. The delivery queue is relational, idempotent and retryable. The poster does not receive their own notification, and recipients who disabled in-app notifications are skipped. Turning off follow removes pending deliveries.
- ?demo=1 is a deliberately isolated preview with plausible scores, fixtures, varied sports and native/external tournament forms. Its signup state exists only in browser memory. It makes zero news API calls and no writes. The default page does not insert or misrepresent sample scores as actual results.

## Storage and concurrency decision

Keep article, event, role, participant-entry, venue-follow and delivery-queue state in the existing PostgreSQL application. The migration adds venue_tournament_entries, venue_news_followers and venue_news_delivery. The event is still an editorial JSON document. Its public registration count is calculated from persisted entries. Each accepted place, duplicate/team uniqueness guard and roster read uses the event row as the transaction lock. Two users competing for the last place therefore serialize against the same event. A unique participant key rejects resubmission. This reuses the application's existing relational identity and foreign keys. MongoDB remains useful for the existing user-notification payload store when configured, not as a second source of truth for capacity or registered teams. See PostgreSQL's primary documentation for transaction locking and isolation at https://www.postgresql.org/docs/current/explicit-locking.html and https://www.postgresql.org/docs/current/transaction-iso.html.

## Access, personal data and safeguards

- Only an authenticated active venue MANAGER or STAFF member can publish for or inspect a venue. A selected UI role by itself does not grant access. Articles are bound to the tenant that authorized the author at write time.
- Registrations are private, no payment is collected, and duplicate account or team submissions are rejected. The participant can withdraw before the registration deadline. A cancellation permits withdrawal. The server sets submission and consent timestamps and a named consent-language version (venue-tournament-entry-v1). A consent field is required before submission, and organizers can audit the version recorded with the entry.
- The application does not ask for date of birth, identity-document images or payment information. The participant submitting a team entry confirms that team members have agreed to provide their names and positions. Contact details belong to the captain.
- An operator must still approve a retention period, participant privacy notice and member authorization language. This version has no automated time-based deletion/archive or user self-service deletion of a tournament registration. Registration records cascade if their parent article or account is deleted. Do not claim legal compliance solely from the checkbox. Vietnam's Personal Data Protection Law No. 91/2025/QH15 is published by the National Assembly and took effect on 1 January 2026. Review the current official text and the organization's actual legal basis and process before collecting real registrations. See the official text at https://vanban.chinhphu.vn/?docid=214590&pageid=27160&typegroupid=3.
- Notifications are application inbox entries, not push, SMS or email delivery. Existing user notification preferences are honored. The active database and delivery scheduler must be healthy for eventual fan-out.

## Release boundary and verification

V69 only adds the three news tables and compiles the reviewed editorial-service, tournament, delivery, repository and controller classes into the exact installed Community base. The release must not deliver the full backend artifact, whose working tree includes unrelated and unreleased migrations V56–V66. It verifies the parent JAR hash and every candidate archive entry, backs up the current JAR and checksummed PostgreSQL dump, checks the resulting V69 schema, exercises the new routes unauthenticated for HTTP 401 and restores the prior JAR if readiness checks fail. The installer samples the actual /advisor/config boolean before restart and verifies the same value afterward. It leaves the advisor's host configuration and services untouched.

A separate production Web build publishes the news UI after Jenkins tests. The runtime preview URL is https://arenapulse.online/news?demo=1. Sample entries never touch the public database. The demo link is useful for visual review only, not evidence of a real result or an operating tournament.

Validated locally against isolated PostgreSQL 16: 51 Spring integration tests on the source backend and 51 on the compiled Community-base overlay, including last-place concurrency, private roster authorization, opt-out fan-out, withdrawal and re-registration. Both V68 base and V69 candidate started on scratch databases. The V68 base also started against the migrated V69 schema. The clean staged Web tree built successfully. Playwright checks verified 16 fixture/signup/role/state cases and four Chromium/WebKit viewports, including a zero-write seven-fixture sample. This is pre-production evidence, not deployment evidence.

## Remaining operational check

After publication, verify Jenkins's exact commit and successful frontend and scoped-backend stages, public asset hashes, live /api/v1/news, V69 migration status, new unauthenticated API statuses and the same advisor enabled state. The final release manifest must identify the actual overlay JAR hash, backup path and deployed Web bundle. Do not run test signups or create example results in the live tenant database.


## Internal workspace update, 16 December 2026

The venue portal and mobile menus now open News & Tournaments inside the manager/staff workspace. The selected venue is passed into the workspace and filters the publishing picker, posts and tournament list. Changing venue or account remounts the workspace and clears private roster state. Publishing stays inside the workspace and offers a separate public-news link.

Managers can edit and cancel any event authored within their own venue. Staff can edit and cancel their own events, and all active staff assigned to the venue can read its private tournament roster. The server checks current tenant grants and preserves the original byline. An original author with a current venue grant can still cancel an event after the venue is suspended. The managed event list is capped at 500, the author's personal list at 100, and dashboard labels explicitly describe the displayed subset.

Private rosters use a compact expandable row per entry, 25 entries per page, with a visible page count. Expanded details include the team roster, captain contact, organizer answer and recorded consent timestamp/version. External registration requires an HTTPS signup URL or organizer phone. Native signup normalizes common phone punctuation before submitting digits to the server. Existing entrants prevent incompatible format, entry-rule or capacity changes. Posting a future fixture announces its named court and does not reserve a bookable slot.

V71 adds a durable recipient queue for registered participants when a tournament changes its schedule, court, deadline, fee or cancellation status. Entrants receive these updates even if they do not follow the venue. Identical repeated saves and cancellation do not enqueue a duplicate update. Inbox preferences still apply. A dedicated article-ID lookup resolves notification links to the public article without storing a long slug in the notification entity ID.

Source verification includes 53 PostgreSQL integration tests and the 16 existing browser scenarios. The additional management suite checks Chromium and WebKit at 390px and 1280px, venue isolation, loading failures/retry, and pagination of 27 team entries. Release-specific evidence and the actual deployment outcome are recorded in docs/deployment-news-2026-12-16.md.
