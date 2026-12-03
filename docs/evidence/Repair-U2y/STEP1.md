# Repair-U2y step 1: new dated part lists (03 Dec 2026)

Runner: Claude Code subagent eq-build-opus-high (claude-opus-5-5, effort high, per agent definition).
Rules applied: D-487..D-494 (docs/DECISIONS.md). Builders: `tmp/u2y/make_qc_03.py`, `tmp/u2y/make_rtg_03.py`. They are copies of the tmp/u2u and tmp/u2t builders, which were left unchanged. Check script: `tmp/u2y/check_03.py`, with its output in `tmp/u2y/check_03.txt`.
Nothing in the app, assets/ or documents/ was changed. The 02_12 lists were left unchanged.

## New files

| File | Size | SHA-256 |
|---|---|---|
| outputs/QC Selected Part List - All QCs 03_12_2026 - final with history.xlsx | 1,657,848 | 05f88148296d1f65053e0d5aea2c00c9677af7a385f2b7f04cc05b594117a9f7 |
| outputs/RTG Selected Part List - All RTGs 03_12_2026 - final.xlsx | 3,571,802 | 6a38c81f53adfd64e4acd3af60f99f5bd8bbf3b0eae5b7f61ba46611bd3b69f2 |

Both files have the same sheets, columns and headers as the 02_12 files, followed by two new sheets: "Changes 03_12" and "Issues".
- **Changes 03_12** has one row per change: crane, part, field, old value, new value, source cell and rule.
- **Issues** lists the open issues.

## Verification (run and passed)

- **Legacy re-run.** Each builder was re-run on the previous sources with the status date 2 Dec. The rebuilt files equal the 02_12 files on every sheet: RTG 50 sheets, QC 18 sheets. Both builds printed "legacy rebuild equals 02_12".
- **Shape.** QC has 14 cranes x 341 parts (4,774 rows). RTG has 46 cranes x 164 parts (7,544 rows). Every crane has the same paths as in the 02_12 file. Headers are identical, and the crane tabs equal the All sheet.
- **Importer invariants.**
  - Last Replacement equals the latest Replacement in History.
  - RTG Fitted On equals the latest event.
  - 'Average Lifetime (months)' is > 0 wherever it is set.
  - Each part has at most one Original.
  - Every History event is Original or Replacement.
- **Commissioning dates.** No Replacement falls on 2013-02-01 or 2019-02-01 (0 in both files).
- **Spelling.** None of the typo brands are left (SFK, YASAWA, Prismyan, SPONHN/SPOHN & BURKHA(R)DT).

## Counts

| | QC 02_12 -> 03_12 | RTG 02_12 -> 03_12 |
|---|---|---|
| History Original events | 0 -> 2,333 (+2,333: 1,983 on 2013-02-01, 350 on 2019-02-01) | 392 -> 6,928 (+6,536: 5,678 on 2013-02-01, 858 on 2019-02-01) |
| History Replacement events | 501 -> 533 (+32) | 1,234 -> 1,237 (+3) |
| Parts with Last Replacement | 360 -> 389 | 978 -> 981 |
| Parts with a lifetime | 462 -> 2,716 (+2,254: 15y 1,232, 14y 518, 13y 504) | 182 -> 5,288 (+5,106: 15y 2,944, 14y 2,162) |
| Parts with a current brand | 3,196 -> 3,840 (+644: 620 maker fills, of which 161 respelled; 24 anti-creeper) | 736 -> 5,591 (+4,855 maker fills, of which 149 respelled) |
| Brands normalised (rows in output) | SKF 203, SPOHN + BURKHARDT 28, Prysmian 6 | YASKAWA 414, SKF 92, SPOHN + BURKHARDT 46, Prysmian 11 |
| Next Due filled | +2,407 (fitted + life) | +5,106 (fitted + life, calendar months) |
| Changes 03_12 rows | 7,744 | 34,853 |
| Issues rows | 633 | 297 |

### The 32 new QC replacements

- **D-491 anti-creeper, 24 events.** The Anti-creeper hydraulic unit has two units per crane (LS and SS), across QC01-QC12:
  - 2022-06-12 K-Crane (QC01);
  - 2024-06-11 Dellner Bubenzer (QC11);
  - 2025-08-20 K-Crane (the other ten cranes).
  The rail clamp rows are a remark on these units. QC13/QC14 "N/A" means not fitted, so they have no history.
- **D-490 second replacements, 3.** The earlier dates are kept:
  - QC11 Operator seat 2025-09-09;
  - QC13 Operator seat 2025-06-19;
  - QC08 Left side rail carpet No 4 2026-10-14.
- **Other new replacements, 5:**
  - QC04 Operator seat 2020-12-03;
  - QC01 Left side rail carpet No 3 2026-11-24;
  - QC04 Right side rail carpet No 3 2026-11-14;
  - QC05 Right side rail carpet No 4 2026-10-31;
  - QC08 Right side rail carpet No 4 2026-10-14.

### The 3 new RTG replacements (seats)

RTG08 Operator seat (adjustable) 2018-03-23, RTG11 2022-08-11 and RTG17 2022-03-31. The GRAMMER maker cell was blank in the previous source (it is a fill), so it was not written onto these replacements (D-489).

### Other RTG changes

- **Commissioning Original, Condition and Fitted On.** 6,534 parts get a commissioning Original with Condition and Fitted On. The 6,536 History rows include 2 parts that already had a Condition.
- **Commissioning not used, 30.** A specific original wins (D-493): the tyre batches and the RTG41-46 2019-05-15 originals.
- **Brand on 20 original events.** 20 of the 2019-05-15 Original events get the FLINTEC maker brand, because the part is still original.
- **Type / Spec, 11 cleared.** "CAT C7" is cleared on the 11 VOLVO/Cummins engines. RTG02 had already been cleared in the source.
- **Kept because, 138 rows.** The Kept because text was recomputed: Operator seat x46, and Diesel engine and Generator x46 each after RTG 01's new yellow highlight. The paths are unchanged.

## Due impact at 3 Dec 2026

Based on the list's Next Due Replacement and the app's rule:
- **Overdue** when today > due.
- **Due soon** when due - today <= 90 days. 90 is the default SparePartDueSoonDays.
- The 6-month window is shown for reference.

| | Overdue | Due soon (90 days) | Due within 6 months | No due date |
|---|---|---|---|---|
| QC 02_12 | 109 | 36 | 50 | 4,552 |
| QC 03_12 | 697 | 458 | 472 | 2,127 |
| RTG 02_12 | 39 | 2 | 15 | 7,362 |
| RTG 03_12 | 39 | 1,858 | 1,871 | 2,256 |

- **Why the counts rise.** Commissioning date + years x 12 now gives a due date to most parts that are still original.
- **QC.** 13-year parts on QC01-12 were due on 2026-02-01 and are now overdue.
- **RTG.** 14-year parts on RTG01-40 fall due on 2027-02-01, which is inside 90 days.
- **Assumption about the app.** The QC layout has no Fitted On column, so the app predicts QC due dates from the last replacement or from the equipment's CommissionedOn plus the lifetime. The app counts match this table only if CommissionedOn is 2013-02-01 (QC01-12) and 2019-02-01 (QC13-14). This is listed as the "App step 2" issue.

## Issues sheets

**QC Issues (633 rows):**
- Brand conflict (list maker kept): 253.
- GANGAN wheel brake (kept ZPMC): 221. Together with the brand conflicts, these are the 474 conflicts.
- Maker not applied to a replacement: 145.
- Not matched (new): 5 sheets.
- Outside the register: 2. These are the rail clamp rows (a remark) and Boom buffers & limit plate (commissioning only).
- Single issues:
  - Replacement without a date: QC07 Catenary sheave 07, kept in Not matched.
  - Not fitted: QC13/QC14 anti-creeper.
  - Formula errors filtered.
  - Brand-only undated rows ignored: 156 rows.
  - Lifetime is a design life.
  - App step 2: QC Fitted On / CommissionedOn.
  - Not matched total: 276 rows, of which 73 are new. The new rows are Hoist Reducer 14, Apex 28, Rest & Base Plate 28, Backreach C138/C139 2 and Short rail D33 1.

**RTG Issues (297 rows):**
- Maker not applied to a replacement: 251. This includes the 3 GRAMMER seats.
- Commissioning not used: 30.
- Type / Spec blanked: 12. This is the 11 engine specs, plus RTG02, which was already blank.
- Not matched: 1 (RTG19 Gantry tyre 02, G15 rule; 2013-02-01 ignored).
- Generator brand vs ZHONGYUAN spec: 1.
- Template sheets (RT 1-40): 1.
- Lifetime is a design life: 1.

## Notes and judgement calls

- **Maker fills.** A maker fill is a brand cell that was blank in the previous source and has a value in the new one. Fills become the current brand only while the part is still original (D-489).
  - The anti-creeper crane-row brands (K-Crane, Dellner Bubenzer) were in the source as event data, so they are on the replacements.
  - The seat GRAMMER and carpet ZPMC fills are not on the replacements.
- **QC07 Catenary sheave 07** gets no commissioning Original, because its remark says replaced without a date.
- **Not done in step 1 (D-494).** The app import (the embedded assets/reference files, the file names in PartWorkbook.cs, and the DemoSeeder) is step 2, Lane B. It runs only after the user's OK.
