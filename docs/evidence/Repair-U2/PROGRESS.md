# Repair-U2 — COMPLETE locally (builder evidence), 24 November 2026 01:40 Asia/Colombo

**Final state:** all U2-C items addressed; final build validated (backend 390 + 1 optional skip, web 157); all ten walkthroughs PASS; accessibility 18/18; roles 10/10; perf 17/18 (N2); TV soak 9/10 (T4); acceptance matrix 87 PASS / 6 BLOCKED / 2 NOT RUN / 2 FAIL. See [REPORT](REPORT.md). U2 NOT APPROVED; nothing committed; next is the independent read-only parity review. The sections below are the working log.

## Claude CLI continuation log (23 November 2026, from 20:10 Asia/Colombo)

Runtime: Claude Code CLI `claude-opus-5-5`, effort xhigh (resume prompt `docs/runs/Repair-U2-resume-claude-20261123.md`). Still NOT COMPLETE, U2 NOT APPROVED, nothing committed. The session was restarted twice by the client (a hung model request); task resources were cleaned after each restart.

Done in this continuation:
- Dropped leftover disposable databases on the task-owned instance `EqU2RepairCodex` and removed the matching `eq-p11-*` storage folders.
- Unit test `qc.test.tsx` updated to the U1 tree behaviour (groups fold until opened, prototype `views-equipment.js`); intent kept (Excel filter hides non-workbook items).
- Parity fixes: viewer toolbar visible "Labels" title, Open work on by default (prototype `showWork: true`; P10 driver now ensures it is on), zoom button hooks, viewer root uses the prototype `panel` card; FAC Dashboard/Jobs status icons from the prototype map (Overdue = octagon-x) and gold TV button hook; Admin keeps the EQ section and Fleet/Jobs tabs (prototype); Admin "Equipment register" header with right-aligned Register button and info notice.
- U2-C03 browser reproduction with the U1-C51 dialog PASSED on a task-owned environment (Admin, EQ Team, EQ+FAC created type-wide and single-equipment Projects; Management and FAC Team had no add action). The earlier `path '/'` log was a dead environment (Chrome error page), not app behaviour. The script now also proves a direct POST from read-only roles is refused.
- New `tools/repair-u2/validate-isolated.mjs` (validate.ps1 equivalent with isolated outputs).
- Final chain `tmp/repair-u2/final-chain.sh` started detached at 22:21 (validate, screenshots + U2-C03 repro, P11 suite, a11y, roles, perf, 30-min soak). Progress: `tmp/repair-u2/final-status.log`; outputs under `docs/evidence/Repair-U2/`.

Results of the final chain (22:21-22:50): isolated validation PASSED (backend 390 passed + 1 optional skip, web 156, typecheck/lint/build/bundle clean; `logs/validate-final.log`); screenshots + U2-C03 reproduction PASS; walkthroughs admin 23/23, manual-status 30/30, files-history 28/28, fac-repairs 8/8, guard-repairs 6/6; eq-work, fac, dashboards, qc-viewer, history-race aborted on drivers still expecting P11 markup; accessibility 18/18 (A7 fixed); roles 6/10 (old shell selectors); perf 16/18 (N1/N2 sampling race in the driver). Drivers fixed (D-364); first attempts kept (`walkthroughs/<name>`, `roles-attempt1`, `perf-attempt1`). Rerun chain `tmp/repair-u2/rerun-chain.sh` started detached at ~22:55 (suite reruns, roles, perf, 30-min soak); progress `tmp/repair-u2/rerun-status.log`. Decisions D-352..D-364 written; parity audit rewritten; API/UX docs updated.

Later (22:46-23:45): reruns after driver updates — eq-work 27/27, history-race 8/8, fac 33/33, dashboards 48/48, roles 10/10, perf 17/18 (N2 borderline, kept), soak attempt 1 8/10 (T7 driver selector fixed; T4 smoothness regression measured and analysed, open). qc-viewer needed two more driver fixes (label-covered pick point, Technical tab has no Jobs link, folded tree in no-WebGL); soak rerun started 23:43, qc-viewer rerun to follow. Records written: REPORT, parity audit, DECISIONS (D-352..D-364 + U2 outcome), HANDOVER, IMPLEMENTATION_STATUS, API/DATA/UX docs, CLAUDE.md, AGENTS.md. Remaining: fill the qc-viewer and soak rerun results in REPORT, generate `acceptance-matrix.md` (`EQ_MATRIX_DIR=Repair-U2 node tools/p11/acceptance-matrix.mjs`), final clean-up check.

If resuming after a restart: read `tmp/repair-u2/final-status.log` and `tmp/repair-u2/rerun-status.log`; if the chain died, drop `EqMaintenanceDisposable_*` databases on `EqU2RepairCodex` only, remove `%TEMP%/eq-p11-*` storage of this task, and rerun the missing steps with `STEPS="..." bash tmp/repair-u2/final-chain.sh`.

---

# Repair-U2 paused for Claude CLI — 23 November 2026

**PAUSED at the user's request before 16:53 Asia/Colombo. NOT COMPLETE. U2 NOT APPROVED. P12 not started. Nothing committed.**

Read this latest checkpoint first, then the earlier handover below and docs/runs/Repair-U2-20261123-1437.md. Preserve all uncommitted edits. The user will continue in Claude CLI.

## Codex continuation completed since the earlier handover

- Runtime: separate Codex CLI gpt-6.2-sol / xhigh, thread 01a20810-8f44-7ad3-bdf9-397d3076ceab. Original Claude Code CLI was claude-opus-5-5 / xhigh. CLI event output is in F:/CODEX/EQ_MAINTENANCE/tmp/repair-u2-codex-20261123-163031/events.jsonl. CLI interrupted only after the latest file-change tool completed; final completed edit was styles/compat.css. No edit tool remained in flight.
- Removed obsolete integration selectors from copied U1 v2.css and eq-fleet.css; Architecture tests now pass.
- Corrected shared P09 FAC test fixture access-state cleanup; full SQL integration run subsequently passed. Do not remove role denial assertions.
- Added U1 Admin Positions and Model bindings entry points and the scoped equipment picker. Added U1 keyboard navigation to WorkbookTree. These newer UI changes still need final browser/accessibility verification.
- Continued updating walkthrough selectors for the U1-style dialogs/navigation. Added API_CONTRACT and DATA_CONTRACT documentation for Technical data; UX_SPEC has new parity notes. Records are intermediate; decisions D-352 onward and final parity audit/report are NOT complete.

## Actual check results and limits

| Check | Result at pause |
| --- | --- |
| Isolated backend full run | 390 passed, 1 optional live-issuer skip: Domain 58, Application 35, Architecture 10, SharedAuth 14+1 skip, API SQL 273. Logs in scratch below. This preceded some later edits; do not claim final whole-tree validation. |
| Final isolated backend build | PASS, 0 warnings / 0 errors (backend-final-build.log). |
| Final focused TechnicalData SQL rerun | INTERRUPTED; TechnicalDataTests-final.log has no completion summary. Rerun. |
| Web tests | 156/156 PASS at 16:35; later navigation/tree/CSS edits require appropriate reruns. |
| Web typecheck/lint | Earlier runs clean; final lint log has no error, but ensure final commands exit 0. |
| Isolated final SPA build | PASS (web-build-final.log); bundle guard earlier passed on webroot, rerun on webroot-final. |
| Protected files/history browser | 28/28 PASS in first walkthrough run. |
| First Admin / EQ work / manual status walkthroughs | Aborted (3/6, 3/5, 4/6 in walkthroughs-first.log); investigate selectors and rerun. Do not count as passed. |
| Final role sweep and EQ walkthrough group | Interrupted before result summaries; roles-final.log and walkthroughs-final-eq.log empty at pause. Rerun. |
| Accessibility v2 | 17/18; A7 keyboard visible focus/in-view/trap check FAILED. A later compat.css correction was applied, but not verified. Read a11y-v2/result.json for exact affected controls. |
| New project dialog browser reproduction | NOT VERIFIED. project.log reports path '/' for all roles and no Add control; this is an invalid route/session capture, not proof of permission behavior. Fix setup/route and rerun both scopes for Admin/EQ/EQ+FAC and denials for Management/FAC. |
| Final screenshots, full parity audit, performance | INCOMPLETE. Prototype/app screenshots partly exist; complete remaining screens and measurements. |

## Safe stop and retained resources

- CLI was interrupted at user request; no repair CLI, build/test runner, task host or task browser remains. Parent stopped nine idle MSBuild node processes belonging to the terminated CLI (parent PID 34016), leaving the user's processes alone.
- Task-owned LocalDB instance EqU2RepairCodex is STOPPED. It was retained, not deleted; no database inventory was obtained after stop. Inspect only this dedicated instance on continuation; never MSSQLLocalDB's user preview records.
- Task scratch retained at C:/Users/yasas/AppData/Local/Temp/EqRepairU2-Codex-20261123/. It contains backend/, backend-final/, webroot/, webroot-v2/, webroot-final/, first/final walkthrough folders, state-v2/, u2-env.json and logs. Scratch state can contain runtime configuration; do not print or commit it.
- Original Claude scratch remains as listed in the earlier handover below.
- At post-stop check only the user's original Portal/Identity/EQ listeners were present on 5174 / 5180 / 5310 (PIDs 26608 / 30900 / 30976). No task listeners in the recorded walkthrough port set. Port 5312 unbound; never touched. User preview database EqMaintenanceDisposable_Local, its storage and repository API output/wwwroot remain protected from this task.
- Newer git inventory: docs/evidence/Repair-U2/paused-git-status-20261123.txt. No rollback or commit. git diff --check found only extra EOF blank lines in API_CONTRACT.md and UX_SPEC.md; normalize when finishing those records.

## Claude CLI next actions

1. Read this checkpoint, then docs/runs/Repair-U2-20261123-1437.md and inspect current git diff. Continue ONLY Repair-U2. Do not restart the user's preview or build into src/Cict.EqMaintenance.Api output/wwwroot.
2. Reuse isolated artifacts/webroot through EQ_ARTIFACTS and EQ_WEBROOT; EQ_REPO_ROOT points to this repo, EQ_REQUIRE_SQL=1, EQ_LOCALDB_INSTANCE=EqU2RepairCodex. Confirm disposable DB guards before writes. Review existing commands in the Codex event log rather than guessing environment settings.
3. Rerun focused TechnicalData SQL tests, current web checks and bundle guard. Address A7 and rerun accessibility; rerun interrupted role/Admin/EQ/manual-status checks. Complete FAC/dashboard/QC walkthroughs and spot performance after final edits.
4. Correct the new-dialog project reproduction route/session, verify single-equipment and type-wide creation with reopened/query-confirmed records for approved writers and permission refusals for read-only roles.
5. Finish visual coverage and feature-by-feature parity-audit.md against U1-C01..C90 plus approved additions. Finish REPORT.md, acceptance-matrix.md, D-352 onward and all phase records. Keep U2 NOT APPROVED; independent read-only parity review follows, then U2 repeat. No self-PASS, no P12.
6. Document exact user preview refresh steps only; do not execute them. No commit, push, deployment, external network or protected-source edits.

---

## Earlier Claude handover (preserved)

# Repair-U2 - interim progress (NOT COMPLETE) - handover to Codex CLI

Run prompt: `docs/runs/Repair-U2-20261123-1437.md`. Runtime so far: Claude Code CLI `claude-opus-5-5`, effort xhigh (user choice), two sessions on 23 November 2026, both stopped on the usage limit; continuation in Codex CLI (`docs/runs/Repair-U2-resume-codex-20261123.md`, written by the orchestrator). **Nothing committed. U2 remains NOT APPROVED. No decision numbers (D-352 onward) have been written yet.** All edits listed below are complete (no half-changed file); web typecheck and lint are clean at handover.

## Done

### U2-C01 - approved U1 look (most screens ported)

* Prototype stylesheets copied unchanged into `src/eq-web/src/styles/u1/` (app, v2, jobs, eq-fleet, fac-dashboard-controls, fac-dashboard, qc-viewer, equipment-dashboard; loaded in the prototype's order from `main.tsx`), then `styles/app.css` (legacy, trimmed: base/shell/fleet/FAC dashboard/equipment/admin/badge/pill/work rules removed) and `styles/compat.css` (small adapter for working-app-only elements: Portal controls, sign-out alert, states, `label.field`, Admin helper classes, FAC lane scroll and ticker animation).
* Prototype icons and equipment illustrations generated from the prototype into `src/ui/u1Assets.ts` (`node tools/repair-u2/gen-u1-assets.mjs`); React kit `src/ui/u1.tsx` (Icon, FleetArt, StatusBadge, Seg, KpiTiles, TypeCounts, Notice, Dialog, date/time formatters).
* Ported to the prototype markup and classes: shell/top bar (CICT mark, EQ|FAC switch, tabs with icons and FAC labels "FAC Dashboard"/"FAC Jobs", section-aware "Read-only access" chip, role chip, Portal link and Sign out kept; body `data-page`/`tv` marks); EQ Fleet normal + TV (five KPI tiles with type art, compact filter panel, type groups, compact status cards, Isolated pulse, measured TV paging kept); EQ Jobs frame with four tabs; Spare parts condition (flag tiles, grouped compact register, inline history row, Update condition / Add spare part dialogs); Special/Projects (tiles incl. High priority and Cancelled, filter bar with Kind/Mechanism/one date range, three-column board, compact cards with title link, kind/priority/Hidden marks, eye Show switch, progress bar, Update progress + More menu); job record page; EQ status (tiles, type groups Isolated first, Status history details, Update status dialog); Technical data tab; equipment page (one-row summary header with reason only, Fleet / Update status / Add special job, Mechanisms rail collapsed by default, viewer, side panel with three tabs + one search, spare lines with flag chips, job cards with All/Open/Completed filters, technical sections, floating spare History over the viewer); FAC Dashboard (head tools with filter icon/Pause/Static view/Export/Refresh/TV, seven KPI cards, lanes with rings and moving lists + manual wheel scroll, ticker, Latest proof / Completion trend / Due in the next 8 weeks, static table); FAC Jobs (Filters fold, My work | Board | List, cards with Show, Quick edit/Done/Update progress/Hold one-row actions, dialogs) and FAC job detail header; Admin frame (side subnav EQ settings / FAC settings / Access, new Specifications entry `/admin/eq/parameters` redirecting to the model family's parameters) with legacy Admin classes mapped to the prototype look.
* Viewer (`qc/viewerCore.ts`, `qc/QcView.tsx`): U1-C33/C34 yard (0 m) and sea (-5 m) display context added (not pickable, hidden when an area is isolated, excluded from fitting); U1-C84 Full screen / Exit full screen toggle; duplicate status badge on the model removed (status stays in the header).
* Kept test/driver hook classes on new markup where cheap (`equipment-card`, `active-isolated`, `fleet-kpis`, `kpi`, `fac-kpis`, `lane-viewport`, `lane-duplicate`, `lane-static`, `discipline-lane`, `dashboard-job`, `dashboard-combined`, `proof-carousel`, `mechanism-drawer`, `equipment-record-view`, `motion-paused`, body `dashboard-tv`).
* Prototype-only items not brought into production: PROTOTYPE banner, Prototype controls, persona switch. "Read-only access" chip kept (UX_SPEC s1 production feature).

### U2-C02 - Technical data in EQ Jobs (implemented, backend-tested)

* Domain `ParameterBases.RecordedValue = "recordedValue"`; `CK_ParameterValue_Basis` extended; migration `20261123101518_TechnicalDataRecordedValues` (check constraint only, generated with `dotnet ef --configuration Repair`; those build folders were deleted).
* `Infrastructure/Work/TechnicalDataWork.cs`: read model families with parameters (observations, current value, earlier values with actor/time/reason/source, groups) and record a value (reason required, source optional, number validation, 409 `source_conflict` for differing observations = Admin decision D-217, 409 `version_conflict` against `expectedCurrentValueId`, prior value superseded not deleted, audit `parameter.record`, lock on the definition row).
* Endpoints: `GET /api/v1/eq/technical-data[?model=]` (eq.jobs.view), `POST /api/v1/eq/technical-data/values` (eq.work and eq.jobs.view). Registered in `Program.cs`.
* UI `jobs/TechnicalPart.tsx` (prototype table, Show filter incl. component groups, search, Adjust value dialog, earlier values) at `/eq/jobs/technical`.
* Tests: `tests/.../RepairU2/TechnicalDataTests.cs` (2 tests) and `src/eq-web/src/jobs/repairU2.test.tsx` (Technical data 2 tests).

### U2-C03 - projects

* Reproduction on the **pre-repair** inline form (`tools/repair-u2/repro-u2c03.mjs`, `docs/evidence/Repair-U2/u2c03-repro-before.json`, disposable environment): Admin, EQ Team and EQ+FAC users created a type-wide Project and a single-equipment Project (records EQJ-2026-000005..000010 confirmed through `/jobs?kind=project`); Management and FAC Team get no add action ("Read-only") by the approved role rule. The server accepted every create. Two early script runs that reported "submit disabled" were a script error (they changed the page filter's Kind select, not the form's) and are superseded by the scoped run.
* Likely cause of the user's earlier failure (to confirm with the user): the Portal account held a read-only EQ role at that moment or its session had not yet refreshed after a role grant; the orchestrator's note in DECISIONS (user: "now its loading") is consistent with this. Origin/CSRF refusal (preview opened on `localhost` instead of `127.0.0.1:5174`) remains possible but unproven.
* New U1-C51 Add special job dialog (`jobs/JobDialogs.tsx` `JobFormDialog`): EQ type, then Equipment filtered by type with "All <type> equipment", Kind radios Repair / Replacement / Project, title, description, scope target, planned date, priority, responsible, initial status. Unit tests 2/2 (`repairU2.test.tsx`). **Browser rerun with the new dialog not done yet** (see Remaining 6).

### Other parity fixes already made (for parity-audit.md)

Show switch on EQ and FAC cards (U1-C26/C41/C42); Update progress dialog accepts 100 % and completes the job in the same dialog with lines (U1-C50, D-194); More menu on EQ cards (U1-C79); Management has no Open in Jobs / View in Jobs in the crane panel (U1-C78 follow-up); equipment header shows the reason only (U1-C78 follow-up); one compact panel search (U1-C39); FAC filters behind the filter icon (U1-C44) and no visible FAC heading (U1-C55); FAC due labels in words; Full screen (U1-C84); yard/sea (U1-C33/C34). Fleet URL: writes `layout=table`, still reads `display=rows`, `flag=overdue` and `spare=overdue`. Not yet ported: Positions and Model bindings are still reached from the equipment record in Admin (no top-level entries); prototype tree keyboard model (role=tree) not adopted (D-350 unchanged).

### Tooling (all uncommitted)

* Isolation from the user's running preview (its host runs from `src/Cict.EqMaintenance.Api/bin/Debug` and serves the repository `wwwroot`): `EQ_ARTIFACTS` (host/AdminCli DLLs from `dotnet build --artifacts-path <dir>`) and `EQ_WEBROOT` (passed as `--webroot` plus `ASPNETCORE_STATICWEBASSETS=<webroot>/no-static-web-assets.json`, because in Development the build's static-web-assets manifest otherwise serves the repository `wwwroot`) in `tools/p11/harness.mjs` and the P06-P10 drivers; tests honour `EQ_REPO_ROOT` (P06Infrastructure, ArchitectureTests; ConfigurationAndStorageTests now uses the repo root). Run test executables directly: `<artifacts>/bin/Cict.EqMaintenance.<Project>/debug/Cict.EqMaintenance.<Project>.exe [-class <name>]` with `EQ_REPO_ROOT=F:/CODEX/EQ_MAINTENANCE EQ_REQUIRE_SQL=1 EQ_LOCALDB_INSTANCE=<task instance>`. Git Bash needs `MSYS_NO_PATHCONV=1` when passing API paths to node scripts.
* `tools/p10/viewer-walkthrough.mjs` V2 now checks the header status badge (`.eq-summary .badge`) and no badge on the model stage.
* `tools/repair-u2/`: capture-prototype.mjs, capture-app.mjs (`--keep <stopFile>` dev environment), showcase.mjs (spare-part types, spare parts, jobs, type-wide project), live-seed.mjs, shot.mjs, api-probe.mjs, repro-u2c03.mjs, gen-u1-assets.mjs.

## In progress at the stop

A full backend run on the task-owned LocalDB had started and was stopped for this handover (its process killed, databases dropped). Partial results are below; the integration suite must be rerun.

## Checks run (actual results)

| Check | Result |
| --- | --- |
| Web typecheck / lint | PASS / PASS (at handover) |
| Web unit tests | 152/152 after updating 20 tests to the approved markup (intent kept: KPIs, filters in URL, stale/refresh, TV/motion, roles, retry keys, focus return, completion lines); plus new `repairU2.test.tsx` 4/4 (run separately) |
| SPA build (isolated `--outDir`) | PASS; `check:bundle` not run yet |
| Backend build (isolated artifacts) | PASS, 0 warnings |
| Domain.Tests / Application.Tests | 58/58 / 35/35 |
| SharedAuthCompatibility.Tests | 14 passed, 1 skipped (optional live issuer) |
| Architecture.Tests | 9/10: `Source_contains_no_cmms_integration` fails on `styles/u1/v2.css` and `styles/u1/eq-fleet.css` (copied prototype CSS still carries pre-C63 CMMS selectors) |
| RepairU2 TechnicalDataTests (SQL, alone) | 2/2 PASS |
| Api.IntegrationTests full (SQL) | **incomplete** (stopped). Seen before the stop: 2 P07 CorrectionTests failed because the stop killed their sessions (not a product result); 2 P09 FacDashboardTests returned 403 instead of 200/304 (`ETag_revalidates_...`, `All_filters_and_display_switch_...`) - unexplained, must be rerun and investigated |
| U2-C03 browser reproduction (pre-repair form) | Admin, EQ Team, EQ+FAC: both project scopes created; Management, FAC Team: no add action |
| Visual comparison | Fleet, EQ Jobs (4 tabs), equipment page, FAC Dashboard, FAC Jobs, Admin equipment checked against prototype screenshots at 1440x900 (scratch only; not yet saved as evidence) |
| Walkthrough drivers (P06-P11), a11y audit, perf | NOT RUN after the changes |

## Remaining (ordered)

1. Remove the CMMS-only rules from `styles/u1/v2.css` and `styles/u1/eq-fleet.css` (record as the one deliberate deviation from a verbatim copy); rerun Architecture.Tests.
2. Rerun all backend suites (isolated artifacts, `EQ_REQUIRE_SQL=1`, task-owned LocalDB); investigate the P09 FacDashboardTests 403s.
3. Full web validation: vitest (all files), typecheck, lint, isolated build, `node scripts/check-bundle.mjs <isolated webroot>`.
4. Visual pass on screens not yet checked: Fleet TV and FAC TV (1920x1080), phone 390 px (Fleet, FAC Jobs, equipment drawers), Fleet table, FAC job detail, Admin sub-pages (models, catalogue, specifications, spare parts, FAC master/import/lists/settings, access, audit), scoped history page, file preview, error/no-access states; clean leftover legacy rules in `styles/app.css` (old P10 `.unified-qc ...` rules box the camera buttons; old `.tree-choice` look inside the Mechanisms tree).
5. Rerun browser drivers with the isolated build (`EQ_ARTIFACTS`, `EQ_WEBROOT`, `EQ_LOCALDB_INSTANCE`): `tools/p11/run-suite.mjs` and P06-P10; update selectors where the approved UI changed (status/spare/job forms are now dialogs; "Static accessible list" is "Static view"; EQ Jobs nav is "EQ Jobs parts" with Special/Projects and Technical data; FAC view segment My work/Board/List; card links have aria-labels with status).
6. U2-C03 browser rerun with the new dialog: `node tools/repair-u2/repro-u2c03.mjs <origin> docs/evidence/Repair-U2/u2c03-repro-after.json new` (Admin, EQ Team, EQ+FAC create; Management/FAC none).
7. P11 accessibility audit on the restyled screens (`tools/p11/a11y-audit.mjs`) and a viewer performance spot check (yard/sea adds three meshes).
8. Evidence screenshots per screen: `tools/repair-u2/capture-prototype.mjs` (own port, e.g. 5362; never 5312) and `capture-app.mjs` into `docs/evidence/Repair-U2/screens/{prototype,app}`.
9. Write `docs/evidence/Repair-U2/parity-audit.md` (feature, U1 reference, working-app state, gap, action; open questions with recommendations: Positions/Model bindings entry points, role/Origin cause of U2-C03, any business rule).
10. `REPORT.md`, `acceptance-matrix.md`; DECISIONS D-352 onward (isolated build/test tooling; Technical data `recordedValue` basis and endpoints; U1 styling port and excluded prototype-only items; card Show switch and U1-C50 progress dialog; Management crane-panel links; Fleet URL compatibility); mark U2-C01..C04 addressed with evidence, keep U2 NOT APPROVED; IMPLEMENTATION_STATUS; HANDOVER (runtime: Claude Code CLI claude-opus-5-5 / xhigh, then Codex continuation); UX_SPEC, API_CONTRACT (two endpoints), DATA_CONTRACT (basis value); CLAUDE.md / AGENTS.md status lines.
11. Final report with steps for the user's running preview: stop the Portal preview runner; in `src/eq-web` run `npm run build:host`; start `scripts/portal-local.ps1 start -WithEq` again (it runs AdminCli `migrate`, which applies `TechnicalDataRecordedValues`, and `dotnet run` rebuilds the host).

## Task-owned resources at handover

* None running: dev environment stopped (its database dropped, storage removed), no listeners on 5362/5371/5372, my headless browsers closed, my integration-test process stopped.
* LocalDB instance `EqU2Repair` **deleted** after dropping every `EqMaintenanceDisposable_*` database on it (P06Test/P04Test leftovers from interrupted runs and `EqMaintenanceDisposable_P11U2CAP_20261123101812`).
* `bin/Repair` and `obj/Repair` folders created by `dotnet ef --configuration Repair` in Domain, Application and Infrastructure were deleted.
* Kept (temporary, safe to delete): session scratchpad `C:\Users\yasas\AppData\Local\Temp\claude\979380117266caab\e5c119fa-086a-4e84-96e6-5e440e1ac871\scratchpad\` (isolated build `u2build\`, screenshots `proto\`, `before\`, `after\`, helper scripts). In the repository: partial logs `docs/evidence/Repair-U2/logs/backend-*.log`, `u2c03-repro-before.json`, and the uncommitted source/test/tool changes listed by `git status`.
* Not touched: the user's Portal preview (5174/5180/5310), `EqMaintenanceDisposable_Local`, its storage, port 5312, `src/Cict.EqMaintenance.Api/wwwroot`, the Portal repository, `documents/`, `As-bulit drawing/`, the prototype.
