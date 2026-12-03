# Repair-U2y step 2: the 03_12 lists in the app, refresh on re-import, QC commissioning (U2-C58, U2-C59)

4 December 2026. Lane B.
Runtime: Claude Code subagent eq-build-opus-xhigh, model claude-opus-5-5, effort xhigh (as set in the agent definition).
Run prompt: [Repair-U2y2-app-import-20261204.md](../../runs/Repair-U2y2-app-import-20261204.md).
Not committed. Saved by the orchestrator from the builder's final report, because subagents cannot write evidence `.md` files.

## Changes
1. **QC Summary note.** QC Summary row 23 now reads "design or measured life".
   - The QC 03_12 output was regenerated, and `check_03.py` was rerun: exit 0, same results; only that cell differs (`step2-check_03.txt`).
   - QC SHA-256: `c6c94b73eb14754b2f1fede83cec95427a8dbd5756bf9296c26c5750a2729815` (1,964,778 bytes).
   - RTG SHA-256: `64a747f364835397f82e6652d38f16480992a8ddebc1c698b5d1af0ac959f88b` (unchanged).
2. **Embedded lists.** The app now embeds `assets/reference/qc-selected-part-list-history-20261203.xlsx` and `rtg-selected-part-list-final-20261203.xlsx` as the QcPartRegister and RtgPartRegister resources.
   - Removed from the build: the 02_12 QC history and the 02_12 RTG lists. The 01_12 QC list was already out of the build.
   - Nothing used the three old reference files any more, so they were deleted. They remain in git history.
   - Shapes are unchanged: QC 14 x 341, RTG 46 x 164.
3. **QC fitted date and condition from the History sheet.**
   - A part that is still the original takes its fitted date from the Original event: commissioning, or a specific earlier date.
   - A replaced part takes its fitted date from Last Replacement.
   - The condition is original, replaced, or not recorded. 5 rows are not recorded.
4. **Refresh on every QC and RTG import.**
   - The refresh is idempotent and never overwrites user or job data; the rules are below.
   - The Admin preview shows the number of refreshed parts per crane.
5. **QC Commissioned on: 2013-02-01 for QC01-QC12, 2019-02-01 for QC13-QC14.**
   - This applies to the seed and to existing databases.
   - The QC import sets it once and writes an `equipment.commission` audit entry as the marker.
   - No migration.
6. **R1: 3D remap count.** The preview counts the 3D remaps per crane without writing anything. Confirm and the batch report carry the same count. The import dialog has a 3D remap column, for QC only.
7. **R2: active-owner guard.** The D-503 mesh swap also skips a mesh whose owner is still in use. All skip reasons are in one pure function, and every branch has a test.

## Decisions
| Decision | Subject |
|---|---|
| D-504 | Embedded lists; old reference files deleted |
| D-505 | QC fitted date and condition from the History sheet |
| D-506 | Refresh rules and which field wins |
| D-507 | QC commissioning dates and their marker |
| D-508 | 3D remap count in the preview (R1) |
| D-509 | Active-owner guard (R2) |
| D-510 | Checks moved to the 03_12 lists |

## Refresh rules (D-506)
**Workbook facts always take the workbook value:**
- quantity;
- type / spec;
- life;
- workbook due;
- workbook replacement date;
- workbook fitted date;
- RTG manual page.

**App values win when the register is read.** No import writes them:
- life override;
- `ManualNextReplacementOn`;
- `CorrectedItemOn`.

**Displayed next date.** The first that applies:
1. the manual date;
2. the workbook due, while the current item is still the workbook's (no correction, override or installation);
3. the fitted or replaced date plus life.

**Workbook history events** are matched on part, type (Original or Replacement) and date.
- A missing event is added once.
- A stored event is updated in place, keeping its ID, revision and actor.
- Nothing is duplicated or deleted.

**The current register row** (condition, last replacement, brand, serial, remark) is written only while nobody has recorded the part in the app.
- These app actions do not stop the refresh:
  - a schedule change;
  - a remark edit (the app remark is kept);
  - a designation.
- These app actions stop the refresh of that part's current fields:
  - Record Original or Record replacement;
  - an edit or correction of the current data;
  - a job completion;
  - a void;
  - an installation.

**Never written by an import:**
- manual next dates;
- corrections;
- life overrides;
- installations;
- jobs;
- approvals;
- D-472 right-card choices;
- app remarks.

**Pending approvals.** A part with a pending approval is held: it is not refreshed until the approval is decided. The preview lists it in a "held" note.

## Counts
**Workbook history stored in the database.** The fresh and upgraded databases both hold exactly these events, with 0 missing, duplicate or extra:

| Type | Events | Original | Replacement | Other |
|---|---|---|---|---|
| QC | 5,302 | 4,769 | 533 | 389 dated rows |
| RTG | 8,781 | 7,544 | 1,237 | 981 replacement dates, 6,563 current Original, 346 serials |

**Upgraded database, preview before the import:**
- QC: 4,770 parts refreshed (341 on each of QC01-QC12, 339 on each of QC13-QC14) and 4,801 history events to add. Commissioned on is set on all 14 QCs.
- RTG: 7,176 parts refreshed (156 per RTG) and 7,155 history events to add.
- 3D remaps: 0, because commit 887ed10 had already bound the left rail.
- Held parts: 0.

**After the import, and on a repeat import:** all counts are zero and the outcome is "unchanged".

## Due impact on 2026-12-04
"Due soon" means within 90 days, up to 2027-03-04.

| Database | Type | Overdue | Due soon | Later | No date |
|---|---|---|---|---|---|
| Fresh | QC | 109 | 1,105 | 1,501 | 2,059 |
| Fresh | RTG | 39 | 2 | 5,247 | 2,256 |
| Upgraded, before import | QC | 109 | 36 | 77 | 4,552 |
| Upgraded, before import | RTG | 39 | 2 | 141 | 7,362 |
| Upgraded, after import | QC | 112 | 1,101 | 1,502 | 2,059 |
| Upgraded, after import | RTG | 40 | 2 | 5,245 | 2,257 |

**Fresh QC:**
- 1,069 rows sit on the 2027-02-01 floor, which is inside the 90-day window. This is why due soon jumps.
- 2,713 of the 2,715 dated rows use the workbook due. The other two, QC01 and QC02 Motor 2, use fitted date plus life because of demo job completions.

**Fresh RTG:**
- 1,857 rows sit on the 2027-04-01 floor and count as later.
- All 5,288 rows that have a workbook due use it.

**Upgraded, after import.** The differences from fresh come from the test user records on QC03 and RTG05, and from two legacy demo items:
- QC01 Boom Wire Rope has a legacy demo Original recorded in the app. It now uses life from the new QC01 Commissioned on, giving 2021-11-01, which is overdue.
- RTG01 Diesel engine uses life, giving 2025-02-01.

## Right-card impact (D-472)
Under D-472, the right card shows a part by default when it has a condition or a date.

| Database | QC shown | RTG shown |
|---|---|---|
| Fresh | 4,769 of 4,774 (the 5 not-recorded rows have no date) | 7,544 of 7,544 |
| Upgraded, before → after | 363 → 4,769 | 1,007 → 7,544 |

## Checks
Task LocalDB `EqU2y2U1`, deleted at the end. Outputs under `tmp/u2y2/`. Details are in `step2-checks.txt`.

- **Build:** 0 warnings, 0 errors. It was run twice, the second time after the old reference files were deleted.
- **.NET (full run, `EQ_REQUIRE_SQL=1`):** 463 tests: 462 passed, 1 opt-in skip, 0 failed. The RepairU2y class alone passed 18/18.
- **EF:** no pending model changes.
- **Web (serial):** 24 files, 277/277 passed. Typecheck and lint exit 0.
- **Coverage, fresh database:** 0 problems.
- **Coverage, upgraded database:** 0 problems. The upgrade replayed 9e2fadd → 3122c18 → 3eeb4e2 → 887ed10, then ran the current import. All 10 user records were kept, history had 0 missing, duplicate or extra events, and a repeat import was unchanged.
- **QC reconcile (14 x 341):** PASS. A repeat import was unchanged: 0 refreshed, 0 remapped, no commissioning change.
- **RTG reconcile (46 x 164):** PASS. 47 PASS lines, and repeat confirmation was stable.
- **`tools/p11/equipment-layout.mjs`:** PASS, after its 02_12 history expectations were updated (D-510).
- **Screenshots:** `step2-admin-preview-qc-1440.png`, `step2-admin-preview-rtg-1440.png`, `step2-qc03-trolley-sheave-3-history-1440.png`.

## User steps on the preview
1. Restart the preview from the new build. No migration is needed.
2. Go to Admin > Component hierarchy > Preview QC workbook. Expect:
   - refresh counts of about 339-341 per QC;
   - a Commissioned on note for each QC that has no marker yet;
   - a "held" note for any part with a pending approval.

   Then select Confirm.
3. Repeat step 2 for RTG.
4. Run the preview again: it should show all zeros and "unchanged".

## Open items
- **RTG Commissioned on** is unchanged, because no rule was given for it.
- **Held parts** are refreshed by the first import after their approval is decided.
- **QC01 Boom Wire Rope** (legacy demo record) becomes overdue (2021-11-01) on the upgraded database, because QC01 is now commissioned 2013-02-01.
- **QC history table labels.**
  - The date column is still called "Replaced date", but the new Original rows show the commissioning date there. The RTG table calls the column "Fitted date".
  - The reason column of these rows shows the list's source reference "docs/DECISIONS.md!D-487".
  - Both could be changed as a Lane A change.
- **Left short rail and Admin validation.** An Admin binding validation by exact keys alone still moves the left short rail back until the next QC import (D-503).
- **Unticked parts (D-472).** A part the user unticked reappears only under the existing rules: a new prediction or a first record.
- **Layout tool, all-equipment overdue view.** It shows 3 equipment groups. This comes from what the all-equipment `/spare-parts` request returns today. The UI and API agree, and this change did not alter it.

## Cleanup
- **LocalDB:** the task instance `EqU2y2U1` was stopped and deleted. It held no user databases. Every harness run reported the database dropped and its storage removed.
- **Worktrees:** the four history worktrees were removed.
- **Build files:** the `tsbuildinfo` created by the typecheck was removed.
- **Processes:** running dotnet and node processes were not inspected, because listing their command lines was denied.
