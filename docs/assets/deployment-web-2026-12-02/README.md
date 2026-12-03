# Release evidence — Web S3 + backend, 2 December 2026

Final state: `VERIFIED`. See `../../deployment-web-2026-12-02.md` for scope, activation limits and rollback.

- `release-manifest.json`: immutable frontend source/build hashes, actual artifact IDs, public SHA checks and prerequisites still missing.
- `server-verification.json`: exact running JAR, schema V54, preserved original environment and monetary row fingerprint comparison; no secret values.
- `migration-integrity.json`: all 47 previous migration resources unchanged; V50–V54 additions.
- `runtime-upgrade-acceptance.json`: final 8 groups against actual baseline/release JARs, disposable PostgreSQL and loopback SMTP. Fixture-only diagnostics stay in the restricted release workspace.
- `runtime-upgrade-acceptance.py`: local executable-artifact runner, expects the prepared release workspace marker; no production credentials.
- `browser-validation.json`, `browser-smoke.mjs`, PNGs: 31 public navigation/layout checks with a throwaway browser, no business submissions or imported user cookies.

No native package/OTA, live SMTP/SMS delivery or actual bank payment/refund/payout was verified by these files.
