# Repair-U2ab2 · fix for re-check N1 (U2-C62, D-520) · 4 December 2026

Lane B. Claude subagent eq-build-opus-high (claude-opus-5-5, effort high, per agent definition), resumed. Base `1bdc2fb`. Finding N1 (Medium) in [recheck-20261204-U2ab](../U2-full-review/recheck-20261204-U2ab.md), probes C and D in `recheck.json`. Saved by the orchestrator from the builder's final message. **U2 NOT APPROVED.**

## Rule (D-520, orchestrator default the user can revise)
When a register void or an Admin job-correction void removes the last non-voided app installation of a QC / RTG workbook part, the row returns to its state just before the voided entry (the earliest event voided by that void):
- **(a) Earlier amendment survives:** if an Edit current data (`registerAmend`) made before the voided entry, and not tied to a voided installation, exists, the row takes the latest such amendment's after-snapshot (condition, current item date as `CorrectedItemOn`, brand, model, serial, item description). The D-514 app remark rule still applies. The part stays app-owned for the import (D-506).
- **(b) Manual next date:** a manual next-replacement date in force just before the voided entry (read from that entry's history before-snapshot) is restored; the replacement had cleared it.
- **(c) No earlier app state:** only then the row takes the workbook's current values (D-514); the part stays workbook-owned.

Audit stays `sparepart.workbookRestore`; its after-snapshot now carries `restoredFrom` (`amend` / `workbook`) and `manualNextReplacementOn`. Both void paths (`SparePartRegister.VoidLatestAsync`, `InstallationEngine.RecomputeAsync`) use the same method. No migration, no web change.

## Files
`src/Cict.EqMaintenance.Infrastructure/Work/InstallationEngine.cs` (`RestoreWorkbookAsync` rewritten); `tests/.../RepairU2ab/WorkbookVoidAndOrderTests.cs` (N1 section); `tools/repair-u2ab/probe-n1.mjs` (new); docs: DECISIONS (D-520 under "2026-12-04 Repair-U2ab2"), IMPLEMENTATION_STATUS (top line; Repair-U2ab now "committed as `1bdc2fb`"), HANDOVER (top section; same wording fix), DATA_CONTRACT, API_CONTRACT, UX_SPEC s74.

## Tests
- QC05: Admin amend (current item date fitted - 60 days, brand, serial), replacement at amended + 30 days, register void -> row equals the amended row, `restoredFrom` amend.
- RTG05: Admin amend, job completion, Admin correction voiding the line -> amended row, `restoredFrom` amend.
- QC05: manual next date (replaced + 10 days), replacement (clears it), void -> manual-date row (`predictionSource` manual), `restoredFrom` workbook.
- QC and RTG imports afterwards `unchanged`; rows unchanged. Existing D-514 cases and F2-F4 still pass.

## Probes ([probe-n1.json](probe-n1.json))
- **C, QC05 "Trolley wheel 01"** (2025-05-25 / ZPMC / next 2028-02-20 workbook): Admin amend (UserBrand, 2025-03-26) 200 -> 2025-03-26 / UserBrand / 2027-12-22 by life; EQ Team replacement 2025-04-25 200; Admin void 200 -> 2025-03-26 / UserBrand / 2027-12-22 by life (only `lastSource` differs; before the fix 2025-05-25 / ZPMC / 2028-02-20). QC preview 0 refreshed for QC05, confirm `unchanged`, no differences.
- **D, QC05 "Trolley wheel 04"** (2025-04-24 / next 2028-01-20 workbook): change-next-replacement 2027-06-30 200 (manual); EQ Team replacement 2026-11-20 200 (next 2029-08-17 by life); Admin void 200 -> next 2027-06-30 manual (before the fix 2028-01-20 workbook). QC import `unchanged`, no differences.

## Checks (task LocalDB EqU2abU2, deleted; `tmp/u2ab2/`)
Build 0 warnings / 0 errors; RepairU2ab 1/1; full .NET (EQ_REQUIRE_SQL=1) 464: 463 passed, 1 opt-in skip, 0 failed; EF no pending model changes; coverage fresh 0 problems (void restore QC05 Trolley sheave 3, RTG05 Gantry tyre 01; history QC 5,302 / RTG 8,781, 0 missing; repeat import unchanged). Web not touched, not rerun. Evidence: `probe-n1.json`, `probe-n1.log`, `coverage-fresh-u2ab2.json`, `checks-u2ab2.txt`.

## Open items
- A remark entered while the voided installation was current stays after the void (D-506).
- An Edit current data tied to the voided installation belongs to the voided record and is not restored.
- The amended date comes from the snapshot's fitted date; for an Original part whose amended date equals the workbook fitted date it is treated as not corrected; the underlying replaced date of an amended Replaced row is the workbook's.
- Parts without a workbook row keep the event-derived behaviour.
- With the user: F1-F4 and D-520 orchestrator defaults, step 2 L1-L3, RTG Commissioned on.
- User preview: restart from the new build (no migration).
