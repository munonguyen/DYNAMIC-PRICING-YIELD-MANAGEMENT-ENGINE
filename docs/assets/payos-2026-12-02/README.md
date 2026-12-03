# payOS local verification, 2 December 2026

Authoritative result: `verification.json`. The final core, marketplace and role-play reports record 111 passed and one opt-in browser case skipped, with successful backend packages and matching main-source hashes. No live payment was created.

`baseline-assertion.json`, `broader-regression-summary.json`, `contract-preview-test-summary.json` and `marketplace-metered-test-summary.json` are earlier diagnostics, not final payment-suite results. The old V3 calendar/payout fixture failures and localized PIN assertion were corrected and rerun. The separate metered test still has an unused Mockito stub; its owner was notified. Production metered behavior was not relaxed to satisfy a fixture.

See `../../payos-integration-2026-12-02.md` for activation, cutover, API and financial boundaries.
