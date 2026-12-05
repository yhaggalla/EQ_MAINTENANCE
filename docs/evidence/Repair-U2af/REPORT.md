# Repair-U2af - placeholder due dates and replacement frequency in the QC and RTG lists (U2-C76, D-568..D-571)

Lane B (D-418). Builder: Claude Code subagent eq-build-sonnet-high (claude-sonnet-5-5, effort high, per agent definition). 6 December 2026. Run prompt: docs/runs/Repair-U2af-placeholder-due-dates.md. U2 NOT APPROVED. The builder could not write this file (the harness refuses report .md files from a subagent); the orchestrator saved the builder's report text here and added the last section.

## What was done
Every row of the QC and RTG lists without a "Next Due Replacement" now has a random placeholder date from 1 April to 30 June 2027 inclusive (user decision 1). Its replacement frequency ("Average Lifetime (months)") is calculated from its start date to that date (decision 2), and its Remark is marked `Need to update previous records` (decision 3). Rows that already had a due date are not touched in any column. The dates are placeholders on the user's instruction, not engineering data.

## Gate (step 1)
The app shows the workbook due date. `SparePartRegister.Schedule` and its SQL twin in `ClassifyAsync` return `ComponentWorkbookDueOn` with source `workbook`. They recompute from the life only when the part has a life override, an installation, a corrected date, or an item that is not the workbook's. Probe on the 03_12 build, QC01: 193 of 341 rows have source `workbook`; RTG01 116 of 164. After the import QC01 has 339 `workbook` rows and RTG01 164.

## Rules and formula
- Dates: `random.Random(20261206)` for QC and `random.Random(20261207)` for RTG. One `randint(0, 90)` day offset from 2027-04-01 per filled row, in sheet row order. Repeated runs wrote byte-identical files (fixed workbook and zip timestamps).
- Start date: Last Replacement, else RTG "Fitted On", else the latest History event of that part on that crane (QC, D-505).
- Lifetime: the largest whole number of calendar months m (month-end clamped like `DateOnly.AddMonths`) with `start + m months <= placeholder date`. At least 1, at most 600. Only on filled rows; the one QC row that already had a lifetime keeps it.
- Remark: `Need to update previous records`, appended as `<existing>; Need to update previous records` when a remark exists. QC "How derived": `Placeholder due date (random, Apr-Jun 2027)`, appended the same way.
- Per-crane sheets get the same values; they were checked equal to the All sheet.
- Summary: the "Due in next 6 months" column (QC E, RTG F) is raised by the placeholder dates up to 3 Jun 2027. QC +1,423 (total 1,119 -> 2,542), RTG +1,559. Overdue is unchanged. One note row added (QC A34, RTG A58).
- New sheet "Changes 06_12" lists every changed cell: QC 16,478 cells, RTG 13,584.

## Filled rows
| List | Rows | Had a due date (untouched) | Filled | Replaced | Start from | Lifetime computed | Lifetime kept | No start |
|---|---|---|---|---|---|---|---|---|
| QC | 4,774 | 2,715 | 2,059 | 24 | 2,030 History | 2,054 (19-172 mo, mean 159.1) | 1 (QC07 168) | 4 |
| RTG | 7,544 | 5,288 | 2,256 | 548 | 1,708 Fitted On | 2,256 (4-172 mo, mean 128.7) | 0 | 0 |

The run prompt said QC 2,058; the correct count is 2,059 (2,034 never replaced + 24 replaced + 1 row that had a lifetime and no date).

The 4 QC rows without a start date are QC13 / QC14 Gantry > Gantry Bogies LS / SS > Anti-wind rail grabber > Anti-creeper hydraulic unit (dates 2027-05-21, 05-02, 05-05, 04-12): date and remark, empty lifetime. QC07 "Catenary sheave 07 (back catenary LHS)" also has no History event: it keeps 168 and gets 2027-06-29. In the app all 5 are Not recorded, so their date shows only once a condition is recorded.

## Checks (builder, actual)
- `python -I tools/repair-u2af/verify_06_12_lists.py`: PASS, 0 failures. QC 4,118 filled rows (All plus per-crane sheets), 5,430 untouched. RTG 4,512 / 10,576. Every list row is dated; widths, freeze panes, filters and date formats are unchanged.
- `RepairU2af.PlaceholderDueDateListTests`: 4/4 pass. Embedded = 06_12 file and not 03_12; every row dated; untouched rows identical in all 17 columns; filled rows in range with remark, How derived and lifetime rule; 4 QC rows without a start.
- Build: 0 warnings, 0 errors (isolated `--artifacts-path`, because the running preview API holds the in-tree DLLs).
- Full .NET (`EQ_REQUIRE_SQL=1`, task LocalDB EqU2af2):
  - Run 1: 488 total, 486 passed, 1 skip, 1 failed (`StartupValidationTests.Missing_connection_string_stops_the_host`, "Cannot access a disposed object"). It passed alone three times and with its class (12/12). Treated as a load flake; cause not proven.
  - Run 2: 488 total, 487 passed, 0 failed, 1 opt-in skip (live issuer tokens), 10m48s.
- Web: typecheck pass, eslint pass, vitest 28 files / 368 tests pass (run 1 had 1 timeout failure under load), vite build pass.
- Import on a disposable database (probe.json): the 03_12 build seeded the database with seed-demo, then the new build's host ran the Admin API.
  - QC: preview 2,059 refreshed, confirm `imported`, preview again 0, confirm again `unchanged`.
  - RTG: 2,256, `imported`, 0, `unchanged`.
  - No history event added; held 0.
- LocalDB instances EqU2af1 / EqU2af2 and the tmp/u2af build folders were deleted.

## Before / after (Jobs > Spare parts, 6 Dec 2026, Due soon = 90 days)
| | Overdue | Due soon | OK | No due date | Not recorded |
|---|---|---|---|---|---|
| QC01 before | 7 | 92 | 95 | 147 | 0 |
| QC01 after | 7 | 92 | 242 | 0 | 0 |
| RTG01 before | 1 | 0 | 115 | 48 | 0 |
| RTG01 after | 1 | 0 | 163 | 0 | 0 |

Overdue and Due soon do not change because the placeholder dates start on 1 April 2027, after the 90-day window ends on 6 March 2027. QC01 after: 146 rows carry the placeholder remark; the 147th has an app-owned register row from the demo data, keeps its own remark and uses source `life`. RTG01 after: 48 of 48.

## Capture
spare-parts-filled-row-1440.png: EQ Jobs > Spare parts condition, QC01 "Sheave bearing" after the import. Original, fitted 01 Feb 2013, life 172 mo, Next replacement 16 Jun 2027 (four more rows with other dates). The remark shows as the file icon beside the part name; its text is the icon tooltip, confirmed in probe.json. The page prints no remark column.

## Not verified
- The P11 reconcile scripts and `tools/repair-u2z/workbook-coverage.mjs` were repointed to the 06_12 files but not run (their LocalDB instance-name guards reject the task-owned instance).
- The Excel files were read back with openpyxl and the app's OpenXML reader only, not opened in Excel.
- No 390 px capture and no independent review.

## Refresh the local preview
1. Stop the preview API, rebuild, restart the host (the lists are embedded; no migration).
2. As Admin: Component hierarchy > Preview QC workbook > Confirm (2,059 refreshed), then the RTG workbook (2,256). A repeat preview shows 0. A new database gets the same through seed-demo.
3. Jobs > Spare parts condition shows a date and frequency for every part. Parts already changed in the app keep their own values.

## Orchestrator check (6 December 2026, before the commit)
- Changed files are only those listed in D-570 plus the records; `PartWorkbook.cs` changes two file names and one comment, no rule or guard.
- Own comparison of the 03_12 and 06_12 "All QCs" / "All RTGs" sheets (separate script, openpyxl): QC 4,774 rows, 2,059 filled, 2,715 untouched and identical; RTG 7,544 rows, 2,256 filled, 5,288 untouched and identical. No row without a due date. Every filled date lies in 1 April-30 June 2027 (QC April 674 / May 685 / June 700; RTG 729 / 757 / 770). Every filled row has the remark; on filled rows only Next Due Replacement, Average Lifetime, Remark and How derived differ. Lifetimes are whole numbers (QC 19-172, 4 empty; RTG 4-172). The only sheet added is "Changes 06_12"; none removed.
- The `assets/reference/` 20261206 files have the same SHA-256 as the `outputs/` files; the 20261203 files are unchanged.
- Re-run: `RepairU2af` tests 4/4 pass; web vitest 28 files / 368 tests pass; `tsc --noEmit` clean. The full .NET suite, eslint, vite build and the disposable-database import were not repeated by the orchestrator.
