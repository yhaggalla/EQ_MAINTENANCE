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

## Reference data, fixtures and Admin walkthrough (P06)

All commands need `ConnectionStrings__EqMaintenance` pointing at a marked `EqMaintenanceDisposable_*` database on a local server
(`tools\eq-local.ps1 DbCreate` / `DbMigrate` create one). Run from the repository root (or pass `--root`):

```
dotnet run --project src/Cict.EqMaintenance.AdminCli -- import-equipment-types
dotnet run --project src/Cict.EqMaintenance.AdminCli -- import-mechanisms        # [--resolve 011=keep-admin|take-source]; exit 4 = conflicts left
dotnet run --project src/Cict.EqMaintenance.AdminCli -- import-parameters
dotnet run --project src/Cict.EqMaintenance.AdminCli -- register-scene-version   # [--dir artifacts/models/cict-j526a-sts-scene/1]
dotnet run --project src/Cict.EqMaintenance.AdminCli -- seed-fixtures            # optional 67-asset development register
```

Every command is idempotent and prints a JSON report; none runs at host startup. Reviewed migration SQL and rollback:
`docs/evidence/P06/migration/`.

### Local U1 demo data (U2-C05 and U2-C08)

Use a dedicated, marked disposable database and a dedicated protected storage folder before starting the host. Set
`ConnectionStrings__EqMaintenance` for that database and `EqStorage__RootPath` to an absolute folder outside this repository.
Run the imports above. Then run both seed commands from the repository root on Windows.

```powershell
dotnet run --project src/Cict.EqMaintenance.AdminCli -- seed-fixtures
dotnet run --project src/Cict.EqMaintenance.AdminCli -- seed-demo
```

`seed-demo` loads the U1 EQ and FAC records, generates proof images, and promotes the two checksummed scenes into protected storage.
The initial run requires the 67 active development assets and an empty EQ work, recorded specifications, spare and FAC job population.
It validates and activates J526A on QC01–QC14 and draft ZP12-1874 on RTG01–RTG46. Previous demo databases gain the bindings on their
next run. For upgraded five-fixture databases, a verified model association without confirmed scene/template positions is filled from the
confirmed templates. Existing confirmed positions and historical IDs are preserved. A refused seed leaves no partial demo rows or new files.
Completed repeats report `noChange` without writes. Reuse the same protected storage root when starting the host; use `promote-scene-assets`
explicitly to restore missing model files. The demo runs FAC preview and confirm already.

To validate with existing local packages while a preview is open, point `EQ_LOCALDB_INSTANCE` at a task-owned LocalDB instance,
set `EQ_REQUIRE_SQL=1` and run `.\tools\validate.ps1 -IsolatedOutput tmp/<run>`. The backend and web build outputs go under that folder.

`node tools/p06/admin-walkthrough.mjs <outDir>` (after a Debug build and `npm run build:host`) creates its own disposable database,
starts the unchanged host on 127.0.0.1:5387 behind a test-only issuer stand-in on 5386, drives the Admin screens in headless Chrome
(CDP 9346), then stops everything and drops the database. Keys, credentials and tokens stay in memory and are never printed.

## Protected storage, drawing import and evidence (P08)

`EqStorage:RootPath` must be an absolute folder outside the application content root and `wwwroot` (the host refuses to start
otherwise). Everything stored there is served only through authenticated endpoints; there is no static URL for it. Layout:
`sources/<sha256[0..2]>/<sha256>` (imported drawings, rasters, manuals; content-addressed, stored once) and
`evidence/<yyyy>/<documentId>` (EQ work evidence). Keys are generated by the server and never returned by the API.
`EqStorage:MaxEvidenceBytes` (default 20 MiB, 1-100 MiB) limits one evidence file.

Register the supplied references (disposable database; the source folder is only read):

```
dotnet run --project src/Cict.EqMaintenance.AdminCli -- import-drawings --source "Drawings and manuals" --storage-root C:\EqStorage\local
```

`--storage-root` may be replaced by the environment variable `EqStorage__RootPath`; it must be absolute and outside the source folder,
the repository and the web root. Run `import-parameters` and `register-scene-version` first (links go to the CICT-J526A-STS family,
its scene nodes, templates and parameter observations); re-run `import-drawings` after template generation to add template links.
The command imports exactly the files listed in `assets/reference/document-import.json` (regenerate it with
`python -I tools/p08/build_document_import.py` after a reviewed source change): each checksum is verified first (drawing rows must equal
`drawing-register.json`, whose checksum is pinned), `Thumbs.db`, `~$*`, `desktop.ini` and `*.tmp` are never imported, other unlisted
files are only reported, and a repeat run is a no-op. The JSON report lists created/unchanged/skipped/missing/checksum-mismatch
files, link counts and citations of documents that were not supplied (`unresolvedReferences`).

`node tools/p08/evidence-walkthrough.mjs <outDir>` (after a Debug build and `npm run build:host`) runs the D-283 harness with
the full import, evidence upload/preview, refusals, missing-file recovery and the scoped history, using a temporary storage root under
the OS temp folder that it deletes at the end together with its disposable database.

## FAC persistence and workflows (P08B)

Use the same verified disposable database and protected storage as P08. Apply migrations explicitly through AdminCli/eq-local; the app never migrates or imports at startup. On Windows, sign in as app Admin, open **Admin > FAC import**, preview the bundled 114-job reference and every source issue, then confirm. A revised schema-1 JSON may be uploaded (2 MiB); conflicts offer keepAdmin/takeSource. Reruns are allowed only until the first non-import progress on any imported job, including an update later undone. Do not use an unreviewed import as current facility-condition evidence.

FAC Team uses **FAC > Jobs** for progress, day/week completion, hold/release, pictures and one-time jobs. Admin may enable `fac.masterList.manage` for FAC Team under Access; this enables master actions in FAC Jobs and never grants Admin pages/import/list settings. Management and EQ Team remain read-only in FAC. Admin corrections and due dates are in the job record. Photos require the Windows imaging stack (System.Drawing.Common); non-Windows upload returns 503. Staged files expire in 24 hours and purge on later photo uploads; business photo content/history is retained.

Run `node tools/p08b/fac-walkthrough.mjs docs/evidence/P08B/browser` after a full build and web `build:host`. It creates a marked `EqMaintenanceDisposable_P08BWalk_*` database, an OS-temp protected store, four synthetic profiles via real provisioning and test-only issuer/proxy on 5396/5397; headless Chrome uses 9356. All credentials stay in memory. It drops its database, deletes its store and stops its own processes in finally. This is local authenticated integration proof with an issuer stand-in, separate from deployed G1 and production acceptance. Keep those ports free; do not run two walkthroughs concurrently.

## QC and RTG viewer model assets and bindings (P10, U2-C07)

The interactive QC view needs three explicit steps on a disposable database after `register-scene-version` and `seed-fixtures` (or real Admin registration):

```powershell
# 1. Copy the registered GLB + manifest into protected storage (checksums must equal the registration; repeat = no-op)
dotnet run --project src/Cict.EqMaintenance.AdminCli -- promote-scene-assets --storage-root C:\EqStorage\dev   # [--dir artifacts/models/cict-j526a-sts-scene/1]
```

2. Start the host with the same `EqStorage__RootPath`.
3. As Admin, bind each QC with a verified model association: Admin > Equipment > item > 3D model binding > Validate, then Activate (or `POST /admin/equipment/{id}/scene-binding/validate` and `/activate`). Fixtures are not bound automatically.

The draft RTG scene (U2-C07, D-396 to D-399) uses the same steps with `--dir artifacts/models/cict-zp12-1874-rtg-provisional/1` for
`register-scene-version` and `promote-scene-assets`. Registration checks the copy against the rtg-workbench checksum register, creates the
draft RTG family `CICT-ZP12-1874-RTG-PROVISIONAL` when absent and records its 89 source-qualified specifications. Before binding an RTG,
Admin generates the position templates from the scene, marks the manifest classifications applicable, confirms the templates and activates
the family (Admin > Models and applicability), then associates, instantiates and confirms each RTG. `seed-demo` performs all of this on its
own database. `node tools/repair-u2f/verify-scenes.mjs <evidence dir>` checks the bound QC and RTG pages (ports 5471/5472, CDP 9471-9474).

Without these steps the equipment page shows the honest "3D unavailable" reason and every record remains usable. The walkthrough `node tools/p10/viewer-walkthrough.mjs docs/evidence/P10/browser` performs all steps on its own marked disposable database (ports 5416/5417, Chrome CDP 9376-9378) and drops it at the end.

The viewer walkthrough also exercises the C80 workbook navigation and all three scoped panel searches at desktop and phone widths. It binds QC01 and QC02 on a disposable database and creates distinct work on each crane through the authorized API. Pass an evidence directory for the run. Repair-R04's Admin FAC and stale-activation commands and results are in [the repair report](evidence/Repair-R04/REPORT.md).

