# Repair-U2ab · fixes for the full pre-U2 review (F1-F6), U2-C62 · 4 December 2026

Lane B. Runner: Claude subagent eq-build-opus-high (claude-opus-5-5, effort high, per agent definition). Base HEAD `4c88975`. Decisions D-514..D-519. Run prompt: [Repair-U2ab-full-review-fixes-20261204](../../runs/Repair-U2ab-full-review-fixes-20261204.md). Review fixed: [U2-full-review](../U2-full-review/review-20261204.md) (NEEDS FIXES). Saved by the orchestrator from the builder's final message. **U2 NOT APPROVED.**

Orchestrator defaults for the reviewer's open questions (recorded in each decision; the user can revise): F1 a void restores the workbook values; F2 a back-dated write is refused for every role, back-dated corrections use Edit current data (D-479..D-485); F3 list behaviour unchanged, Fleet Overdue count from SQL; F4 the full register exports in one file.

## Per finding

**F1 High · a void restores the workbook state (D-514).** When a register void (Admin "Void latest entry") or an Admin job-correction void removes the last non-voided app installation of a QC or RTG workbook part, the row returns in place to the workbook's current values: condition, replaced date (and with it fitted date and workbook due), brand, serial, remark. An app remark (Edit remarks) is kept. Item description, model, current installation and corrected date are cleared; after a job correction the last job / line too. All history kept; audited `sparepart.workbookRestore` (before, after, reason). The import treats a part as workbook-owned when its app history is only void history (`correction` rows, rows of voided installations / lines) plus schedule, remark or designation rows, so a part blanked by a void before this repair is refreshed by the next import; repeat import unchanged.
Files: `Work/InstallationEngine.cs` (new `RestoreWorkbookAsync`, called from `RecomputeAsync`), `Work/SparePartRegister.cs` (`VoidLatestAsync`), `Imports/QcPartImporter.cs` (`WorkbookCurrent`, shared `WorkbookValues`, `VoidHistory`, refresh classification). No migration.
Tests: `tests/.../RepairU2ab/WorkbookVoidAndOrderTests.cs`: QC05 register void, job-correction void (remark kept), part blanked the old way refreshed by import; RTG05 register void on an Original part, job void on a Replaced part; each followed by a re-import (state restored, flag and right card back, repeat unchanged); 4 `sparepart.workbookRestore` audits and history sources asserted.

**F2 Medium · register and job writes follow the workbook history (D-515).** `ApplyAsync` (Record replacement, Add, job lines, correction `addLines`): for a workbook part with no installation events the new date is compared with the later of workbook replaced / fitted date (or the app corrected date). Earlier is refused for every role with 409 `out_of_order_installation` plus `latestRecordedOn`; the same date is allowed. A Baseline (Record Original, Add with Original) is refused with new 409 `condition_already_recorded` while the row has a condition. Web: Replaced on input `min` = current fitted / replaced date; earlier shows "Not before the latest recorded date (...)". Data check: every replaced workbook part has fitted = replaced, so the UI floor matches the server rule.
Files: `InstallationEngine.cs`, `src/eq-web/src/jobs/SparePartsPart.tsx`.
Tests: RepairU2ab QC06 / RTG06: earlier date refused for EQ Team and Admin, same date allowed; Original part fitted-1 refused, +1 allowed; Edit current data with corrected date then replacement allowed; back-dated job line 409, later allowed; Record Original allowed without condition, `condition_already_recorded` with one. Web `spareCondition.test.tsx` (+1): min/max, error text, Save blocked, Original floor, no floor without a date. `RepairU2f/LegacyDemoSeedTests.cs` changed: it recorded a back-dated RTG replacement on the oldest workbook event date, which D-515 now refuses; it now asserts the 409 and records on `latestRecordedOn`.

**F3 Low · Fleet Overdue counted in SQL (D-516).** `GET /fleet` takes the per-equipment Overdue count from the Jobs register SQL (new `SparePartRegister.OverdueCountsAsync`, using the list's classification shared via `ClassifyAsync`); no longer builds 12,318 rows. Payload, numbers and list behaviour unchanged. Files: `SparePartRegister.cs`, `ReadModels/FleetRead.cs`. Test: SQL counts equal the old C# build for every equipment and match `/fleet` items, totals and the QC05 Jobs overdue list. Dated append-only note in `docs/evidence/P11/REPORT.md` s3.

**F4 Low · full-register export (D-517).** Spare-part export bound 25,000 rows (`ExportService.SpareMaxRows`, about twice the 12,318 register), checked from the SQL count before rows are built; above it still 422 `export_too_large`; other exports keep 10,000. Files: `Exports/ExportService.cs`, `checkRows` parameter on `SparePartRegister.ListAsync`. Test: unfiltered export 200, > 100 KB, audit row count = `counts.total`.

**F5 Low · Down guards on four migrations (D-518).** Down only; Up unchanged. `20261125170219_EngineeringApprovals`: refuses while approval requests or any non-default engineering level / section / hierarchy version exist. `20261202082403_EnsureRtgWorkbookImportKind`: also while any `ComponentWorkbookFittedOn` or `ComponentManualPage` is stored. `20261201183956_MajorComponentRegister`: also while any `ComponentGroup` row exists. `20261123101518_TechnicalDataRecordedValues`: clear message while `recordedValue` values exist. EF no pending model changes. Probe: each guard (taken from its migration) run against a seeded task database inside an always-rolled-back transaction; all four refused with their own message.

**F6 Low · records (D-519).** `docs/API_CONTRACT.md`: `approval_forbidden` 403, `approval_own_request` 403, `approval_already_pending` 409, `approval_already_decided` 409, `approval_reason_required` 422, `approval_requester_access_changed` 409, `approval_stale` 409, `hierarchy_slot_taken` 409, `qc_workbook_changed` / `rtg_workbook_changed` 409, `usesWorkbookRegister`, plus new `condition_already_recorded`, `latestRecordedOn`, `sparepart.workbookRestore` and the 25,000 export bound. `DATA_CONTRACT.md`, `UX_SPEC.md` (section 74). Repair-U2aa recorded as committed (`1b8a494`) in STATUS and HANDOVER. CLAUDE.md / AGENTS.md left to the orchestrator.

## Measured figures (fresh seeded task DB, full registers, 12,318 rows)
| Request | Samples | Size | p50 (range) | Before |
|---|---|---|---|---|
| GET /fleet | 15 after 2 warm-ups | 28.8 KB | 101 ms (97-119) | 427 ms (review) |
| GET /fleet?type=QC | 15 | not recorded | 44 ms | not measured |
| GET /spare-parts?type=QC | 5 | 6.9 MB | 375 ms (358-379) | ~0.3 s |
| GET /spare-parts?type=RTG | 5 | 10.4 MB | 461 ms (451-480) | ~0.8 s |
| Unfiltered export (12,318 rows) | 3 | 974 KB | 1.5 s (1.1-2.6) | 422 `export_too_large` |
| Export ?type=QC | 3 | 414 KB | 0.55 s | not measured |
| Export ?type=RTG | 3 | 563 KB | 0.71 s | 1.5 s |

The two `/spare-parts` list reads are unchanged by design.

## Probe results (`tools/repair-u2ab/probe.mjs`, [probe.json](probe.json))
- QC05 Trolley sheave 3 (workbook replaced 2020-10-27, Overdue): replacement 2020-01-01 -> 409 `out_of_order_installation`, `latestRecordedOn` 2020-10-27; replacement 2026-11-20 (EQ Team) -> 200; Admin void -> 200, row restored exactly (2020-10-27, ZPMC, "Replaced a new sheave", due 2025-10-15, source workbook, overdue, right card, no installation, `restoredInPlace` true); Admin QC preview 0 refreshed for QC05, confirm `unchanged`; history sources correction, registerReplacement, qcWorkbook, qcWorkbook.
- QC03 Trolley sheave 3 (2025-03-19): 2024-02-13 replacement -> 409 `out_of_order_installation`, row unchanged; same-date replacement -> 200. Trolley sheave 4: Record Original -> 409 `condition_already_recorded`, row unchanged.

## Checks (task LocalDB EqU2abU1, deleted; outputs `tmp/u2ab/`)
- Build 0 warnings / 0 errors.
- .NET full run (EQ_REQUIRE_SQL=1): 464 tests, 463 passed, 1 skipped (opt-in `LiveIssuerTokenTests`), 0 failed. First full run had 1 failure (the `LegacyDemoSeedTests` case under F2); updated, class 5/5, full rerun passed. RepairU2ab 1/1.
- EF no pending model changes (asserted in `RepairU2z/WorkbookRestoreTests`).
- Web vitest serial 24 files 279/279; typecheck, lint, vite build (chunk-size advisory only), bundle check 5 files 0 failures.
- Coverage fresh: 0 problems; void restore QC05 Trolley sheave 3 and RTG05 Gantry tyre 01; history QC 5,302 / RTG 8,781, 0 missing / duplicate / extra; repeat import unchanged (QC, RTG).
- Coverage upgraded: 0 problems (replay legacy 7f65067 fixtures, AdminCli 9e2fadd, 3122c18, 3eeb4e2, 887ed10, then current import); void restore QC05 and RTG05 Gantry tyre 03; history 0 missing / duplicate / extra; user data kept; repeat unchanged.

Evidence here: `probe.json`, `probe.log`, `coverage-fresh.json`, `coverage-upgraded.json`, `missing-fresh.csv`, `missing-upgraded.csv` (header only), `checks.txt`.

## User preview steps
1. Restart the preview from the new build (no migration).
2. Jobs > Spare parts, a workbook part, Record replacement: the date picker does not allow a date before the current replaced / fitted date; an earlier typed date shows "Not before the latest recorded date (...)".
3. As Admin, record a replacement, then Void latest entry: the row returns to the workbook values (date, brand, remark, due, flag).
4. Optional: Admin > Component hierarchy > Preview QC workbook > Confirm shows no change.

## Open items
- The four orchestrator defaults (F1-F4) stand until the user revises them.
- A part voided before this repair that also has an earlier `registerAmend` stays app-owned in the import (D-506), so its blank row is not refreshed automatically; parts with only void history are.
- The second guard in `EnsureRtgWorkbookImportKind` (fitted date / manual page) runs only when no RTG import exists; not exercised alone.
- `GET /fleet` 101 ms is above the P11 profile (9.2 ms, before the full registers) and under the 300 ms screen.
- With the user, not touched: step 2 open items L1-L3 and RTG Commissioned on.
