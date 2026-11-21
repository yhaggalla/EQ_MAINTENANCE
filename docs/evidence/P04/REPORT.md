# P04 application foundation - evidence summary (21 November 2026)

Runner: Claude Code subagent eq-build-sonnet-medium (claude-sonnet-5-5, effort medium, per agent definition), delegated by the /eq-phase orchestrator. Exact prompt: `docs/runs/P04-20261121-1609.md`. Full handover entry: `docs/HANDOVER.md`; decisions D-246..D-250 in `docs/DECISIONS.md`.

Outcome: complete, builder and orchestrator checks only. No independent review yet; nothing deployed; Portal repository, `documents/` and `As-bulit drawing/` untouched; the user's prototype server on 5312 untouched.

## Toolchain

The user installed the official .NET SDK 10.0.404 machine-wide (winget `Microsoft.DotNet.SDK.10`, `C:\Program Files\dotnet`) on 21 November 2026, next to SDK 8.0.428; runtimes Microsoft.NETCore.App / Microsoft.AspNetCore.App 10.0.15. `global.json` pins 10.0.404 for this repository only (D-246, resolving D-02).

## Built

- .NET 10 solution `Cict.EqMaintenance.sln`: Domain, Application, Infrastructure, Api (single deployable host), AdminCli; tests: Domain, Application, Architecture, Api.IntegrationTests.
- `/eq-maintenance` path base, `/api/v1`, SPA deep-link fallback, safe static-asset resolution, problem-details errors, security headers/CSP, health live/ready.
- Fail-closed placeholder authentication (401) until P05; no runtime bypass (architecture test enforces); role-ceiling table and Access-matrix evaluator that never widens a ceiling; `GET /session`.
- `eq.UserProfile` / `UserProfileRole` projection and migration source; disposable-database guard (`EqMaintenanceDisposable_*`, local server, marker table); AdminCli create/migrate/check/drop; no startup migration or seeding.
- Protected storage abstraction (`IFileStore`, path validation); startup configuration validation that never echoes values; placeholder-only `appsettings.Example.json`.
- React/TS/Vite front end `src/eq-web` with pinned 3D dependencies (three 0.186.1, R3F 9.8.1, drei 10.7.9); EQ | FAC shell and tabs; shared state screens; HTTP client boundary; prototype fixture adapter isolated in `src/eq-web/prototype` with a bundle guard.
- `tools/eq-local.ps1` (task-owned start/stop and disposable DB commands), `tools/validate.ps1`, `docs/LOCAL_DEVELOPMENT.md`.

## Checks

| Check | Builder | Orchestrator rerun |
|---|---|---|
| `tools/validate.ps1` (build, tests, typecheck, lint, vitest, host build, bundle guard) | VALIDATION PASSED (`validate-run.txt`) | VALIDATION PASSED, all 7 steps |
| `dotnet test` | 200 passed, 0 failed, 0 skipped | 200 / 0 / 0 |
| Real host + built SPA under the subpath via curl | `subpath-checks.txt` | not rerun |
| Browser deep-link reload (signed-out shell, return URL) | `shell-signed-out-5310-subpath.jpg` | not rerun |
| Prototype build shell (Management) on 5311 | `shell-prototype-management-5311.jpg` | not rerun |
| Leftover `EqMaintenance*` databases on LocalDB | none | none |
| Secrets scan of new files | - | none; one obviously fake connection string inside a guard-rejection test |

Not covered: real sign-in (P05), Access-matrix persistence (P06), CSRF/origin checks and the provisioning route (P05). LocalDB `(localdb)\MSSQLLocalDB` (13.0) is shared with other local dev databases; only `EqMaintenanceDisposable_*` databases were created and dropped.

Next prompt: P05 (Portal sign-in and provisioning).
