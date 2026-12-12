# ArenaPulse news and advisor chat release — 12 December 2026

Production Web and backend release arena-news-ai-20261212-161149Z is deployed and verified.

The backend JAR was built as an overlay on the exact active production JAR. It adds the venue-event news API and the authenticated advisor gateway while retaining the rest of the deployed runtime. The installed SHA-256 is 097ef82157f2f39d6ce243a1427ce102dc23caff6e39e53fea91e2c1620a1a82. The existing server service is active.

The production database was V55 with 53 migration-history rows and no failed migrations. This release applied only V67, which adds author and tenant ownership columns/indexes to editorial_articles. Schema is now V67 with no failed migrations. V56–V66 were deliberately excluded because they contain unreleased refund, complaint, phone-verification, audit and payment-saga work. Future releases must explicitly plan those outstanding migrations; do not assume a full source JAR can apply them as ordinary pending versions after V67.

Before replacement, the prior JAR, protected runtime configuration and custom-format database dump were backed up on the EC2 host under /opt/arenapulse/releases/arena-news-ai-20261212-161149Z/backup. The dump SHA-256 is 3f6f6fd2fbcbc395bdd53fb641fadf86a3cc36fe92b8a33a09b88d018ef1aaa9; pg_restore listed 630 entries. The app JAR rollback path was also boot-tested against a local V67 database. Runtime configuration hashes did not change.

The 39 payment rows retained their status/provider/amount fingerprint and the reservation count remained 48 during rollout. No public payment callback or business transaction was sent.

The advisor gateway is live but disabled. Production GET /api/v1/advisor/config returns enabled=false; the Spring AI sidecar and a model provider were not activated, and no model request was made. The Web presents separate AI-advisor and venue-staff tabs. The default chat transport remains Socket.IO; the staff tab shows the browser network Online/Offline state and an offline reconnect message. Staff messages are not queued for later delivery while offline.

Web assets were published to S3 bucket arenapulse-online-fe-592229131176. Of 152 non-index files, 84 were byte-verified and reused and 68 new immutable assets totaling 3,811,193 bytes were uploaded. No old objects were deleted. The previous index was saved to releases/arena-news-ai-20261212-161149Z/previous-index.html. index.html was replaced with If-Match against the previous ETag 20f888aaf6f28cd1a92f328572babc94. The new index SHA-256 is 076c3ae16b11edc4f1e236e58b54429c301f97b7a760ab6d8856ab3281e7679d. CloudFront invalidation I832BVCBNGV1M36LPKC9UCF55A completed.

This was a Web release; no mobile binary or OTA was published. Production verification matched the deployed HTML, main JavaScript, stylesheet and NewsPage chunk byte-for-byte. Public /api/v1/news returned 200, advisor config returned 200/disabled, and anonymous publishing context returned 401 as required. The release checks used HTTP and asset hashes; no post-deploy browser session was run.

Validation evidence: 75 targeted backend tests passed on disposable PostgreSQL; 17 advisor-sidecar tests passed without contacting a model; the frontend TypeScript/Vite production build transformed 2,330 modules. The source report records 10 isolated fixture-based news UI checks.

Detailed manifests and public verification are in docs/assets/deployment-news-ai-2026-12-12. The backend database backup remains restricted on EC2 and was not copied into the repository.
