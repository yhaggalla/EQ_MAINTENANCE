# Repair-U2af - placeholder due dates and replacement frequency in the QC and RTG lists

Runner: Claude builder subagent (Sonnet 5.5, high). Date: 6 December 2026. Lane B (D-418): it changes the embedded
import reference lists. U2 stays NOT APPROVED; do not change that status.

## Why

Many parts show "No due date" because the 03_12 lists have no "Next Due Replacement" and no "Average Lifetime
(months)" for them. Counted on 6 December 2026 in the "All QCs" / "All RTGs" sheets (header row 4):

- QC: 4,774 rows; 2,058 have no due date (2,034 never replaced, 24 replaced). 2,715 have both, 1 has a lifetime only.
- RTG: 7,544 rows; 2,256 have no due date (1,708 never replaced, 548 replaced). 5,288 have both.

## User decisions (6 December 2026)

1. Fill every row that has no "Next Due Replacement" with a random date from 1 April 2027 to 30 June 2027 inclusive.
   Rows that already have a due date are not touched in any column.
2. The date wins. "Average Lifetime (months)" (the replacement frequency) is then calculated per row from that row's
   start date to the random date, so the same part may have different figures on different cranes. Fill it only on the
   rows filled in step 1 (plus the one QC row that already has a lifetime and no due date: keep its lifetime, give it a
   date).
3. Mark each filled row: the Remark column gets the text `Need to update previous records`. If the row already has a
   remark, keep it and append `; Need to update previous records`.

## Rules

- `documents/` and `As-bulit drawing/` are read-only. Do not edit the 03_12 files in `outputs/` or `assets/reference/`
  in place: write new 06_12 versions beside them.
- No deployment, no shared or production SQL, no printed secrets, no contact with zmms.lk. Portal repository read-only.
- Disposable local data only; a task-owned LocalDB instance is allowed if the default refuses (D-346), deleted
  afterwards.
- Do not commit. The orchestrator checks and commits.
- Keep the importer's rules as they are unless a change is unavoidable; if one is, describe it in the report. Do not
  weaken any guard (header check, part counts, History reconciliation, confirmation guards).
- Report faithfully: failing tests with output, anything skipped or not verified stated plainly.

## Read first

- `src/Cict.EqMaintenance.Infrastructure/Imports/PartWorkbook.cs` (embedded lists, columns, counts, History
  reconciliation) and `QcPartImporter.cs`; `Cict.EqMaintenance.Infrastructure.csproj` lines 20-21 (embedded files in
  `assets/reference/`).
- `src/Cict.EqMaintenance.Infrastructure/Work/SparePartRegister.cs` `Predict` and how the workbook due date and life are
  used (`ComponentWorkbookDueOn`, `ComponentLifeMonths`, `predictionSource`).
- The decisions of the last list refresh (search `docs/DECISIONS.md` for D-504, D-505 and D-487; do not read it whole)
  to follow the same file-naming and record pattern.

## Build

1. Confirm first that the app shows the workbook "Next Due Replacement" as the due date when it is present (so the
   random date is what users see). If the app would recompute from the lifetime and show a different date, stop and
   report before changing anything.
2. Write a small repeatable script (Python, under `tools/repair-u2af/`) that produces the 06_12 lists from the 03_12
   lists with a fixed random seed, so the same files come out on every run:
   - Sources: `outputs/QC Selected Part List - All QCs 03_12_2026 - final with history.xlsx` and
     `outputs/RTG Selected Part List - All RTGs 03_12_2026 - final.xlsx`.
   - For each row of "All QCs" / "All RTGs" with an empty "Next Due Replacement": pick the date uniformly and
     independently per row in the range above.
   - Start date of a row: its "Last Replacement" when present; otherwise the fitted date the importer uses (RTG: the
     "Fitted On" column; QC: the latest History event of that part on that crane, as in D-505).
   - Lifetime: months from the start date to the random date, whole months, at least 1, within the range the app accepts
     (check the constraint). State the exact formula in the report. If a row has no start date at all, list it in the
     report and still give it the date; leave its lifetime empty.
   - Remark as in decision 3. On QC also set "How derived" to `Placeholder due date (random, Apr-Jun 2027)` for filled
     rows, keeping any existing text in front.
   - Apply the same values to the matching row of the per-crane sheet (QC01.., RTG01..) and refresh the Summary sheet
     counts that depend on due dates. Add a "Changes 06_12" sheet listing every changed cell (sheet, row, column, old,
     new). Keep all other sheets, formats, column widths and date formats as they are.
   - Outputs: `outputs/QC Selected Part List - All QCs 06_12_2026 - placeholder due dates.xlsx`,
     `outputs/RTG Selected Part List - All RTGs 06_12_2026 - placeholder due dates.xlsx`, and the matching new files
     in `assets/reference/` following the existing naming pattern with 20261206.
3. Point the embedded resources and `PartWorkbook.cs` at the new files. Update whatever pins the old files (file name,
   hash, counts) in code and tests.
4. Tests: update the expectations that change because parts now have due dates (flag counts, "No due date" /
   prediction-unavailable cases, right-card visibility counts). Add a test that every list row now has a due date, that
   untouched rows are byte-for-byte the same values as in 03_12, and that all filled dates lie in the range. Run the
   full .NET suite (with SQL, `EQ_REQUIRE_SQL=1`) and the full web suite, type check, lint and build.
5. Check on a disposable database: import preview and confirm for QC and RTG with the new lists; then record for QC01
   and RTG01 how many parts are Overdue / Due soon / OK / No due date / Not recorded before and after. Take one 1440 px
   capture of EQ Jobs > Spare parts condition showing a filled row with its date, frequency and remark. Save under
   `docs/evidence/Repair-U2af/`.

## Records

- `docs/DECISIONS.md`: new entries from the next free D number (after D-565); next free U2-C number (after U2-C73).
  Record plainly that the dates are random placeholders chosen on the user's instruction, not engineering data, and how
  to find them (the remark text and the Changes 06_12 sheet).
- `docs/IMPLEMENTATION_STATUS.md`: one entry. `docs/HANDOVER.md`: update the list references.
- `docs/evidence/Repair-U2af/REPORT.md`: files changed, the formula, row counts filled per list, rows with no start
  date, test and build results with counts, before/after flag counts, how the user refreshes their local preview
  (rebuild and re-import steps), anything not verified.

## Final message

The report path, a summary of at most 15 lines, the filled row counts, test and build counts, how to refresh the local
preview, and anything that failed, was not verified, or made you stop.
