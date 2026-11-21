# Repair-R03 integrated walkthrough (orchestrator, 21 November 2026)

Fresh `tools/p05/eq-portal-local.ps1` run (Identity 5180, portal-web 5174, EQ 5310; isolated `EqMaintenanceDisposable_*` LocalDB databases, synthetic users, generated local-only secrets), EQ working tree after the EQ repair and Portal branch `feature/eq-maintenance-p05` after the Portal repair.

| Run | Result |
|---|---|
| Attempt 1, Portal unpinned (built with SDK 10.0.404) | HTTP 50/67: every PortalAdmin user creation returned 500 (`ReadOnlySpan<Guid>` TypeLoadException in an EF Core 8 `Contains` query compiled by C# 14). Not a repair defect; see D-268. Browser not run. |
| Attempt 2, Portal `global.json` pinning SDK 8 (8.0.428) | HTTP **67/67** (`walkthrough-http.json`), browser **23/23** (`browser/`) |

Browser coverage includes R03 F6 first login (B0.1-B0.5: EQ deep link -> sign-in -> temporary password -> `/change-password` -> sign-in -> same deep link with query; no secrets in web storage, HttpOnly cookies) and R03 F3 unconfirmed sign-out (B1.8a warning, session still open; B1.8 retry ends the session).

Afterwards: all three task processes stopped, both disposable databases dropped (0 `EqMaintenance%` databases on LocalDB), `tmp/p05-runtime` deleted, port 5312 untouched. Evidence scan for JWTs, generated passwords and private-key headers: 0 hits.
