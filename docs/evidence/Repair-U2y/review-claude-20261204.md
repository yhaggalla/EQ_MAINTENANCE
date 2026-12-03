# Repair-U2y step 1c re-check (Claude eq-review-opus-high, 4 Dec 2026; replaced Codex at its usage limit)

Saved by the orchestrator from the reviewer's final report. Scratch: tmp/u2y-review2/claude/. Judged from the output workbooks, not the builders' checker.

## Verdict: PASS

## Findings
1. **Low (records):** the "296" in the F1 text and the D-488 user answer double-counted. The set is **240** never-replaced QC parts with a measured 02_12 life and a commissioning Original: 184 with a source commissioning Original (all overdue in 1b) and 56 with a default Original (no due in 1b). Fix: annotate D-488 (done).
2. **Low (cosmetic):** QC Summary row 23 says only "Commissioning with design life has a 1 Feb 2027 due floor (D-488)"; 238 measured-life dues are also floored. Fix at the next rebuild / step 2: "Commissioning with design or measured life has a 1 Feb 2027 due floor (D-488 as amended)".

Not defects (for the user, optional): brand inference filled exactly the 145 QC / 251 RTG latest replacement events; 339 QC and 35 RTG earlier Replacement events stay without a brand. 206 replaced QC parts carry the list's current brand (e.g. Headblock ZPMC 79, Wheel brake GANGAN 15) while their latest Replacement event has no brand (pre-existing; matters only if step 2 derives the current brand from the latest event).

## 240 reconciliation
Same 240 keys in 1b and 1c; all 240 due 2027-02-01 in 1c (238 moved to the floor; QC13/QC14 Boom Wire Rope already compute to 2027-02-01). None overdue, none without due, none earlier. Groups: default Originals - Gear oil & oil filter 12 mo (28), 24 mo (14), Boom Wire Rope 96 mo (14); source commissioning - Catenary trolley 27.4 mo (28), 24 mo (34), Hoist motor bearings 29.5 mo (13), Hoist reducer bearing 52.7 mo (6), Trolley sheave 59.6 mo (28), Trolley wheel 32.9 mo (34), 16.6 mo (41). Floors overall: 642 = 404 design-life + 184 + 54.

## Brand inference
- QC 145: 75 high, 67 medium, 3 GANGAN (QC03 LS/SS Wheel Brake 01, QC04 LS Wheel Brake 04). All 142 peer cases equal the independent majority; confidence and "(n of m)" match. Wheel-brake current brand GANGAN 224.
- RTG 251, all high: 219 by peer majority (all match; 63 trolley wheels differ only in the n-of-m count, brand ZPMC either way); 32 by own engine maker (18 Radiator, 14 Starter Motor) equal to each crane's Diesel engine row.
- Every filled event has the History remark and a matching Changes row; 1b -> 1c changes only blank -> value brands and remark appends (plus the 6 F2 restorations); no recorded brand overwritten.

## Checks
F2: 6 RTG remarks restored to 02_12 text; all 1,626 RTG and 501 QC 02_12 events keep their remark (or plus the inference note). F3: tmp/u2y/check_03c.txt kept; 1b SHA-256 in STEP1c.md match tmp/u2y/step1b/. SHA-256 1c: QC 1c80e1999f95de3e7a85737bcd1938ad5f78177de4514c9764bb8966cb6f84f3, RTG 64a747f364835397f82e6652d38f16480992a8ddebc1c698b5d1af0ac959f88b (= STEP1c.md). Shapes QC 14 x 341, RTG 46 x 164; paths and header rows identical to 02_12 (18 QC / 50 RTG sheets) plus Changes 03_12 and Issues. History QC 4,769 Originals / 533 Replacements, RTG 7,544 / 1,237; no 02_12 event lost. One Original per part (5 designed QC exceptions: QC07 Catenary sheave 07, QC13/QC14 anti-creeper x2). No Replacement on commissioning dates; no Original on/after the first replacement; Last Replacement = latest Replacement (0 mismatches); RTG Fitted On and Condition 0 mismatches. Due floor: 0 commissioning-derived dues below the floor (QC and RTG); recompute 0 mismatches. Due counts at 2026-12-03: QC 109 / 1,105 / 1,119 / 2,059 no due; RTG 39 / 2 / 1,871 / 2,256 (= STEP1c.md). Changes complete (QC 11,401 rows; RTG 37,828). Oil, inspections, RTG tyres, RTG19 G15, QC07 sheave 07, D-495, anti-creeper, D-490, spellings, CAT C7 (12 VOLVO/Cummins), #N/A: all hold. Not reproduced: the legacy rebuild equality (taken from check_03c.txt; builders write to outputs/).
