# Repair-U2x2 verification

3 December 2026 · Lane B · D-479 through D-485 · Codex CLI `gpt-6.2-sol` / high.

- Isolated .NET build passed with zero warnings and errors. EF reported no pending model changes using the installed EF tools 8.0.26 against runtime 10.0.14.
- Full .NET rerun passed 442/443 (68 domain, 35 application, 14 shared-auth, 10 architecture, 315 API). The opt-in live issuer test skipped. The spare-condition API class passed 7/7 after correcting the setup in two new fixtures.
- Generated rollback SQL passed three LocalDB checks. Either populated date blocked rollback and retained its value. With both dates null, rollback removed the two columns and migration history entry and preserved the rest of the row.
- Web passed 273/273 tests in 24 files, plus typecheck, lint, Vite build and the bundle guard. The focused dialog, inbox and right-card files passed 16/16 tests.
- `tools/p11/spare-condition-approval.mjs` passed the workbook flow. EQ Team submitted a request and the live date stayed unchanged. Admin saw the old and requested dates, then approval applied the fixed date. The harness captured three screenshots at 1440 px and cleaned up its database and storage.

Build outputs, logs and browser evidence are under `tmp/repair-u2x2/`. SQL verification used the `EqU2x2U1203` LocalDB instance. U2 approval remains pending.
