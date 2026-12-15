# Isolated venue-news release

The V69 one-time release is pinned in Jenkinsfile to the reviewed parent, backend tree and frontend tree. Jenkins runs the regular advisor verification, backend packaging and Web build, then applies a small reviewed overlay on the installed Community release and publishes the Web assets. The full backend JAR is not installed because its unreviewed worktree includes migrations V56–V66.

publish.sh transfers only the three reviewed V69 services, the public news controller/repository, three translations and migration V69. overlay.py pins the exact deployed V68 base JAR and 28-file compiled payload, rejects an unexpected payload, and verifies every archive entry after composing the candidate. The remote installer accepts only a V68 database or a V69 retry with no failed migration and no failed V56–V66 entry. It takes and verifies a copy of the previous JAR plus a PostgreSQL custom-format backup before switching. It applies V69 through the usual Flyway startup. If health or migration checks fail, it restores the old JAR and checks readiness. It never restores or rewrites application data as part of normal news installation.

Before restart the installer reads the live /api/v1/advisor/config boolean. If enabled, both advisor services must already be active. After restart the boolean must equal the value just read, and both advisor services remain active when enabled. No advisor environment, unit, key or provider setting is modified. A failed release is rolled back to the previous backend JAR.

Post-switch checks require V69, all three new relational tables, an operational public news API and HTTP 401 from each new protected endpoint without a token. A successful deployment writes installed.sha256 under /opt/arenapulse/releases/news-<commit> and keeps the previous JAR/database backup there. Retry of the same already-installed revision verifies both the release and the current advisor state.

The product and privacy requirements, storage design, explicit not-yet-implemented retention process and verified test boundaries are documented in docs/venue-tournaments-2026-12-14.md.
