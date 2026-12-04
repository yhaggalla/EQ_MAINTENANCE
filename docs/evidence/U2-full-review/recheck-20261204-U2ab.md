# Re-check of Repair-U2ab · 4 December 2026

Same reviewer as the [full review](review-20261204.md) (Claude subagent, Fable 5.2 / medium), read-only at HEAD `1bdc2fb` (range `4c88975..1bdc2fb`, D-514..D-519). Saved by the orchestrator from the reviewer's message; probe output [recheck.json](recheck.json).

**Verdict: NEEDS FIXES** (new N1 Medium). F2-F5 closed; F1 closed for its original trigger; F6 closed except the same stale "not committed" wording, now on Repair-U2ab.

## Checks (own LocalDB EqU2FullRv6, EqU2zURecheck, deleted; `tmp/u2-full-review/recheck/`)
Build exit 0; full .NET (EQ_REQUIRE_SQL=1) 464: 463 passed, 1 skipped, 0 failed; web typecheck 0, lint 0, vitest 279/279; coverage fresh 0 problems incl. the void-restore check; probes merged in recheck.json (ports 5393/5394).

## Per finding
- **F1 High: closed (original trigger).** QC05 "Trolley sheave 3": record (EQ Team) then Admin void-latest returns every field to the start state (2020-10-27, ZPMC, workbook remark, next 2025-10-15, overdue, shown, no installation); only lastSource differs (correction). QC import afterwards unchanged, 0 refreshed. App remark kept after Edit remarks + record + void (QC05 "Trolley sheave 4"). Job-correction path by code reading (`JobWork.Corrections.cs:174` -> `RecomputeAsync` -> `RestoreWorkbookAsync`, no-op while a non-voided event remains) and `WorkbookVoidAndOrderTests.cs:103-117`. Import ownership (`QcPartImporter.cs:685`) widens only with no physical events and only schedule / remark / designation / void-history rows; a `registerAmend` without event stays app-owned.
- **F2 Medium: closed.** 300 days before (EQ Team) 409 `out_of_order_installation`, `latestRecordedOn` 2020-10-27; one day before (Admin) 409; Record Original on a replaced part 409 `condition_already_recorded`; row unchanged after all three. Correction path: Admin amend of currentItemOn 60 days earlier, then a replacement between amended and workbook date -> 200. Web min and test (`SparePartsPart.tsx:296-327`). `LegacyDemoSeedTests` change legitimate.
- **F3 Low: closed.** `/fleet` p50 104 ms (100-109, 15, 28.7 KB), `?type=QC` 51 ms. For all 67 equipment `overdueParts` equals the `/spare-parts?equipmentId=..&flag=overdue` rows and tile (0 mismatches); Fleet sum, `totals.sparePartsOverdue` and unfiltered overdue list all 148; equal after void/restore.
- **F4 Low: closed.** Unfiltered export 200, 973,756 bytes, 2.2-3.6 s; RTG 200 563 KB; bound checked from SQL count before rows (`ExportService.cs:157-160`).
- **F5 Low: closed** (code reading + builder's rolled-back evidence; not executed). Second `EnsureRtg` guard not exercisable alone (disclosed).
- **F6 Low: closed with residual.** API_CONTRACT complete; U2aa recorded committed. Residual: `docs/IMPLEMENTATION_STATUS.md:1`, `docs/HANDOVER.md:5` say Repair-U2ab "not committed" (it is `1bdc2fb`); CLAUDE.md / AGENTS.md status lines left to the orchestrator.

## New finding
**N1 Medium (proven): the void restore discards an approved "Edit current data" amendment and a manual next-replacement date, with no notice.**
- Where: `src/Cict.EqMaintenance.Infrastructure/Work/InstallationEngine.cs:365-395` (`RestoreWorkbookAsync` sets Condition, ReplacedOn, Brand, SerialNumber from the workbook and clears CorrectedItemOn; consults only `registerRemarks` history); called from `SparePartRegister.cs:817` and `InstallationEngine.cs:350`.
- Trigger (recheck.json "C", QC05 "Trolley wheel 01"): workbook replaced 2025-05-25, ZPMC; Admin amend (brand UserBrand, currentItemOn 2025-03-26) 200; record replacement 2025-04-25 200 (the D-515 route for back-dated entries); Admin void-latest 200. Result: 2025-05-25 / ZPMC / next 2028-02-20, the pre-amend workbook state; amended date and brand only in history.
- Variant "D" ("Trolley wheel 04"): change-next-replacement 2027-06-30, record, void -> workbook 2028-01-20 (the replacement cleared the manual date per the existing DeriveAsync rule; the restore does not bring it back).
- Consequence: a void does not return the part to its state before the voided entry; an approved correction is silently reverted and the due date changes. The import still classifies the part as app-owned (registerAmend without event), so the row shows workbook values but is never refreshed by a later list. Not a regression versus pre-repair (row was blank), but D-514, handover and tests do not cover it.
- Correction: when the latest surviving app record before the voided installation is a `registerAmend` without installation event, restore from its after-snapshot (date / CorrectedItemOn, brand, serial); decide and document whether a manual next date set before the voided replacement is restored; test amend -> replacement -> void -> import. Alternative: the user accepts "void returns to workbook values even after an amendment" as a recorded decision.

## Unresolved questions (not defects)
- A `registerRemarks` entry made while the later-voided installation was current is kept as the app remark after the restore (acceptable under D-506).
- Parts without a workbook row keep the old behaviour (no date floor from a legacy condition row); outside F2's scope.

Acceptance: U2-C62 (D-514..D-519), regression on U2-C58/C59 (D-504..D-510), D-479..D-485, D-472 and export contract s4.27.

VERDICT: NEEDS FIXES
