# Repair-U2ah - Long rail life 180 months on every QC (QC list 07_12)

Runner: Claude builder subagent eq-build-sonnet-high (D-443; Claude only until notice). Date: 7 December 2026. Lane B (D-418): a change
to the embedded QC reference list. U2 stays NOT APPROVED; do not change that status. No push.

## User instruction (7 December 2026, verbatim)

"can we add 180 months (life) for long rail - left and long rail right, for all QCs.. then adjust next replacement accordingly.."

## What to change

The QC list rows **"Long rail - left side"** and **"Long rail - right side"** (Sub Assembly "Long rail") on **QC01-QC14** = 28 rows.
Not "Rail clips & bolts" (also under Long rail) and not the Short rails.

Today (embedded `assets/reference/qc-selected-part-list-history-20261206.xlsx`): no Last Replacement (Original, fitted on the
commissioning date of the History sheet: QC01-12 2013-02-01, QC13-14 2019-02-01, D-487), Average Lifetime 156, Next Due Replacement
2027-02-01 for QC01-12 (moved up to the QC due floor, D-488 amended; Remark "Due floor (user 3 Dec 2026)") and 2032-02-01 for QC13-14.

New: **Average Lifetime (months) = 180** and **Next Due Replacement = fitted date + 180 months** (QC01-12 **2028-02-01**, QC13-14
**2034-02-01**; take the start date from the row / History the way the 06_12 script does, Last Replacement first, and report it). The new
dates are after the floor, so the floor remark goes; the Remark gets "Life 180 months (user 7 Dec 2026)" (keep any other remark text with
"; "), the "How derived" column says the life is the user's value. Same rows on the per-QC sheets as on "All QCs". Update the Summary
counts the change affects (for example "Due in next 6 months") and add a **"Changes 07_12"** sheet naming every changed cell (sheet, row,
crane, part, column, old, new), like "Changes 06_12". Nothing else in the workbook changes; formats, widths, History, the other sheets and
the importer's guards (headers, part counts, History reconciliation, confirmation SHA) stay as they are.

## How (follow Repair-U2af, D-568..D-571)

- New script `tools/repair-u2ah/make_07_12_qc_list.py` reading the embedded 06_12 QC list, deterministic (same bytes each run), and a
  verify script. Output `outputs/QC Selected Part List - All QCs 07_12_2026 - long rail 180.xlsx` (a new file; existing outputs/ files
  stay untouched) copied byte-identical to `assets/reference/qc-selected-part-list-history-20261207.xlsx`, embedded instead of the 06_12
  copy (csproj); the 06_12 copy stays in `assets/reference/` unembedded as the baseline. The RTG list does not change.
- Point the code, tests and tools that name the 06_12 QC file at the 07_12 file where they mean "the embedded list" (`PartWorkbook.cs`,
  `tools/p11/qc-register-reconcile.mjs`, `tools/repair-u2z/workbook-coverage.mjs`, `docs/DATA_CONTRACT.md`, the U2af test that checks
  the embedded file); keep tests that compare against the 03_12 / 06_12 baselines valid (untouched rows identical).
- New focused test `RepairU2ah`: the 28 rows have life 180 and the new dates; every other row identical to 06_12; after the import a QC01
  and a QC13 long rail position show expected life 180 and next predicted replacement 2028-02-01 / 2034-02-01 with the workbook as source.
- App rules unchanged (D-476/D-477/D-506): a re-import refreshes due date, lifetime and the workbook-owned remark of matched rows; parts
  the app already changed keep their own values. Report how many of the 28 would be skipped in a database where they were edited.

## Rules
- documents/, "Drawings and manuals/" and existing outputs/ files are read only (only the new 07_12 file is added). No schema, migration
  or API change. Own disposable LocalDB and ports; never touch the user's preview (ports 5174/5180/5310/5312, MSSQLLocalDB preview
  databases). Other sessions work in this tree: stage only your own files and hunks, never `git add -A`.

## Checks
- Verify script; focused .NET tests (RepairU2ah, RepairU2af, workbook import / refresh tests) on your own LocalDB; then the full .NET suite
  once (`EQ_REQUIRE_SQL=1`). Web unaffected (state it). A short probe on a disposable database: before / after for the 28 positions and
  the QC01 / QC13 Overdue / Due soon / OK counts. Evidence `docs/evidence/Repair-U2ah/REPORT.md`.

## Records and commit
- DECISIONS: one section dated 7 December 2026, next free D-number(s) and U2-C number when you write it (latest seen D-587 / U2-C84);
  quote the user. IMPLEMENTATION_STATUS: one line at the top. One commit on main, message starts `Repair-U2ah:`. No push.

## Final message
Changed files, the 28 rows before / after, SHA-256 of the new file, check counts, D / U2-C numbers, commit hash, and the user's steps to
apply it to the running preview (restart with the new build, then Admin > Component hierarchy > Preview QC workbook > Confirm) and to the
management demo (`tools/demo/refresh.ps1`, commit in the demo worktree, push `demo`, Run workflow).
