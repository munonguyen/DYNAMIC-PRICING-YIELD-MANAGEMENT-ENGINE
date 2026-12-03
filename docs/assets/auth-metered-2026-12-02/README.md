# Auth/metered verification — 2 December 2026

`verification.json` indexes the final evidence. `final-auth-payment-regression-summary.json` records 111 passing cases; `metered-test-summary.json` records 16. Both final runs package successfully and match current main-source files. Web build/native typecheck and the newly built worktree JAR are recorded separately.

`test-summary.json`, `password-reset-test-summary.json` and `metered-diagnostic-summary.json` are initial or intermediate diagnostics. They do not supersede the two final reports. Raw request/OTP/token logs remain outside the repository in temporary fixture directories.

No production deployment, live payment, live SMTP or physical-device acceptance was performed. Metered UI/financial completion remains explicitly unfinished. See `../../password-reset-metered-handoff-2026-12-02.md`.
