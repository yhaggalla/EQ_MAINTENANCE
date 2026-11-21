# Local development (foundation, P04)

Everything here runs on 127.0.0.1 and affects only processes and databases the helper itself created. Nothing is deployed and no
shared or production database is touched.

## Prerequisites

- .NET SDK 10.0.404 (pinned by `global.json`; `rollForward: latestPatch`), installed machine-wide on 21 November 2026 next to SDK 8.0.428.
- Node 24.15.0 / npm 11.12.1 (Vite 8 needs Node 20.19 or 22.12+).
- A local SQL Server for the disposable database: LocalDB `(localdb)\MSSQLLocalDB` by default.

## Commands

| Task | Command (repository root) |
| --- | --- |
| Validate everything (build, tests, lint, typecheck, host build, bundle guard) | `.\tools\validate.ps1` |
| Create the empty disposable database `EqMaintenanceDisposable_Local` | `.\tools\eq-local.ps1 DbCreate` |
| Apply migrations (disposable target only) | `.\tools\eq-local.ps1 DbMigrate` |
| Start the host on `http://127.0.0.1:5310/eq-maintenance` | `.\tools\eq-local.ps1 Start` |
| Start host and Vite dev server (5311, proxies `/eq-maintenance/api` to 5310) | `.\tools\eq-local.ps1 Start -Web` |
| Prototype layout review with synthetic sessions (no host) | `.\tools\eq-local.ps1 Start -Prototype` then `?role=admin|management|eq-team|fac-team|none|unauth|notready` |
| Stop only what `Start` recorded | `.\tools\eq-local.ps1 Stop` |
| Drop the disposable database | `.\tools\eq-local.ps1 DbDrop` |

`Start` records each process's PID and start time in `tmp\eq-local\processes.json`; `Stop` kills only entries that still match. It never kills
by port or process name and refuses to start when a port is busy. The user's prototype server on 5312 is never touched.

## Configuration (external, never in source)

The host refuses to start without `ConnectionStrings:EqMaintenance` and `EqStorage:RootPath`; `src/Cict.EqMaintenance.Api/appsettings.Example.json`
shows the shape with placeholders. In Development and Testing the database name must match `EqMaintenanceDisposable_*` on a local server.
Provisioning stays disabled (`EqProvisioning:Enabled=false`). There is no startup migration and no startup seeding: `AdminCli` (`create-disposable`,
`migrate`, `check`, `drop`) is the only way to change a database and refuses any target that is not provably disposable.

## What works until P05

The host has no sign-in: every protected endpoint answers 401 (fail closed). Only health, the SPA shell, static assets and problem responses work. Authenticated behaviour is proven by the automated test
host (header-based test authentication that exists only in `tests/Cict.EqMaintenance.Api.IntegrationTests`).
