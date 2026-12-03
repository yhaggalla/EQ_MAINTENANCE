# Repair-U2y step 0 · study of the 3 Dec 2026 source workbooks

Read-only study, 3 Dec 2026. No file in `documents/`, `outputs/`, `assets/` or `src/` was changed.
Scripts: `tmp/u2y/` (run with `python -I`). The existing builders (`tmp/u2t/make_rtg_final.py`, `tmp/u2u/make_qc_history.py`) were re-run in memory, not saved, against the old and new sources. On the old sources they reproduce T1 and T2 exactly: QC 1,101 observations, 501 events, 203 unmatched; RTG 164 parts per crane, 1,626 events, 1 unmatched. The differences below are therefore caused by the new data alone.

| Id | File |
|---|---|
| S1 | `documents/RTG_Major_Components_46_RTG_Updated_5.xlsx` (previous: `..._Updated.xlsx`) |
| S2 | `documents/QC_Component_Auto_Update_for_Dashboard_03_12_2026_updated_2.xlsx` (previous: `..._27_11_2026.xlsx`) |
| T1 | `outputs/QC Selected Part List - All QCs 02_12_2026 - final with history.xlsx` (= `assets/reference/qc-selected-part-list-history-20261202.xlsx`) |
| T2 | `outputs/RTG Selected Part List - All RTGs 02_12_2026 - final.xlsx` (= `assets/reference/rtg-selected-part-list-final-20261202.xlsx`) |

## 1. Summary

The new sources contain mainly a bulk fill of commissioning data, not new maintenance events. Every component without a recorded replacement now has **a commissioning date in "Last Replacement"**, an original **maker brand**, and a **lifetime in years**. These defaults are 2013-02-01 for RTG01-40 and QC01-12, and 2019-02-01 for RTG41-46 and QC13-14.

| | RTG (S1 vs previous) | QC (S2 vs previous) |
|---|---|---|
| New dated maintenance events | **3** (operator seats RTG08, RTG11, RTG17) | **32**: 22 anti-creeper hydraulic units, 6 rail carpets, 4 operator seats. Of these, 3 overwrite older dates. |
| Commissioning dates added | 8,272 crane-sheet cells. For the 164 selected parts: 6,566 dates (6,534 on parts with no history) | 2,317 crane-sheet cells plus about 1,145 log cells. For the 341 selected parts: 2,334 dates (2,308 on parts with no T1 history) |
| Maker brands added | 5,980 crane-sheet cells (5,106 on selected parts) | 2,757 crane-sheet cells plus about 1,370 log text cells, mostly brands. Brand now appears on 437 existing T1 events |
| Lifetime added | New column K "Average Lifetime in Years": 14 or 15, on 111 of the 164 parts per crane | Column L renamed from "(months)" to "(YEARS)": 13/14/15/5/2 on 2,254 parts where T1 is blank and 406 where T1 has months |
| Structure | 2 new helper sheets, `RT 1-40` and `RT 1-40 (2)`. K3 header changed. RTG01 highlight colours changed | New empty `Sheet1`. All 154 Oil Replacement rows removed from the QC crane sheets (the Oil sheet remains). Crane-sheet I and L changed from formulas to literal values |
| Deleted data | RTG02 F176 Type/Spec "CAT C7, 205 kW, 1800 rpm" | Oil rows only. 3 dates were overwritten (see section 4) |
| Other changes | 19 RTG Tyre, 3 Starter Motor and 2 Head Block cells contain TODAY()-based formulas and were only recalculated | `#N/A` values: 44 in crane J and 249 in crane N |

## 2. RTG (S1 → T2)

### 2.1 What changed in S1

| Change | Count | Detail |
|---|---:|---|
| Crane sheets: H "Last Replacement" added | 8,272 | 8,269 commissioning dates (40 cranes on 2013-02-01; RTG41-46 on 2019-02-01). There are 3 real dates (below). No existing H value changed |
| Crane sheets: I "Brand" added | 5,980 | 130 rows per crane, the same maker on every crane except the engine group. ZPMC 3,680; SFK 552; PHILIPS 552; YASKAWA 414; Cathay Nebula 184; FLINTEC 184; CAT 136; GRAMMER, SPOHN & BURKHADT, NANHUA, IGUS and Prismyan 46 each; VOLVO and Cummins 24 each |
| Crane sheets: K added, header "Next Replacement" → "Average Lifetime in Years" | 5,980 | 14 years (2,852) or 15 years (3,128). These are uniform design-life values, for example floodlights 14, twist locks 15, trolley wheels 15 and drop cable 15 |
| New sheets `RT 1-40` / `RT 1-40 (2)` | 74 rows each | Templates for commissioning date and brand (2013-02-01 / 2019-02-01). In 11 rows they disagree with the crane sheets: the template gives ZPMC for drive chains, sprockets and the walkway while the crane sheets leave them blank; the template gives ZPMC for trolley brakes while the crane sheets give YASKAWA; the template gives YASKAWA for the motor cooling fan while the crane sheets leave it blank |
| RTG01 fill colours | 23 | 21 D cells changed to orange FFC000, 6 of them previously yellow. D176 and D177 (Diesel engine, Generator) changed to yellow. Selection is not affected because the other 45 cranes keep their yellow |
| RTG02 F176 cleared | 1 | Diesel engine spec "CAT C7…" deleted; brand is now VOLVO |
| Log sheets | 0 real | RTG Tyre, Wire Rope, Trolley Wheel, Load Cell, E-Chain, Solid Tyres and the others have no new or changed entries |

Three real new replacements, all *Trolley > Operator Cabin > Seat > Operator seat (adjustable)*, brand GRAMMER:

| RTG | Cell | Date |
|---|---|---|
| RTG08 | RTG 08!H101 | 2018-03-23 |
| RTG11 | RTG 11!H101 | 2022-08-11 |
| RTG17 | RTG 17!H101 | 2022-03-31 |

### 2.2 What T2 lacks (164 parts × 46 RTGs)

| Field | Parts missing it in T2 that S1 now supplies | Notes |
|---|---:|---|
| Last replacement (real) | 3 | Operator seats above |
| Commissioning date (fitted date for never-replaced parts) | 6,534 | Before: T2 "Fitted On" blank. After: every one of the 7,544 parts has a date in S1 H (none remain blank) |
| Brand | 5,106 | 246 of them sit on rows whose H is an existing T2 replacement, so the brand would attach to that event. Examples: Energy chain IGUS (37 events), Drop Cable Prismyan (34), Radiator/Starter CAT (29), Floodlight PHILIPS (24), Load sensor FLINTEC (12), Trolley wheel ZPMC (107) |
| Expected life (years) | 5,106 (111/crane) | T2 has life only for tyres (months), which S1 still supplies in L. K never overlaps a tyre row, so there is no direct numeric conflict |
| Serial, model/part no., remarks | 0 | Unchanged |
| History events from logs | 0 | Unchanged |
| New parts | 0 within 164 | See 2.3 for the selection effect |

Per crane (selected parts): H added 129-150, I added 111, K added 111 on every crane. RTG27 and RTG33 have the fewest because they have the most logged replacements.

Examples (crane, part, S1 value, T2 value):
- RTG01 Gantry motor with brake 01: H 2013-02-01, I YASKAWA, K 15. T2 has all three blank.
- RTG01 Gantry reducer 01-04 / Gantry wheel shaft & bearing block 01-08: ZPMC, 15 or 14. T2 blank.
- RTG01 Drive chain 01-04, Drive sprocket, Wheel sprocket, Chain/reducer bearing/pin: H 2013-02-01 with no brand and no K.
- RTG41 Gantry motor with brake 01: H 2019-02-01, YASKAWA, 15. T2 blank.
- RTG01-46 Floodlight #1-#12: PHILIPS, 14 years. RTG27's floodlights already have 2026-01-18 replacements in T2.
- Diesel engine / Generator / Radiator / Starter Motor: CAT on 34 cranes, VOLVO on RTG02, 03, 12, 15, 31 and 38, Cummins on RTG41-46. Type/Spec still says "CAT C7" on all VOLVO and Cummins cranes except RTG02, where it was cleared.
- Load sensor 01-04: FLINTEC, 15 years. RTG41-46 also have the T2 Original of 2019-05-15.
- Master controller / joystick: "SPOHN & BURKHADT", 14 years.
- Hoist motor bearing / Trolley wheel bearing: "SFK", 14 years.
- Drop Cable: "Prismyan", 15 years.

### 2.3 Conflicts and suspicious values (RTG)

| # | Issue | Count | Examples |
|---|---|---:|---|
| R1 | **Commissioning date entered as "Last Replacement".** With the current rule (crane H = Replacement event), it would create 6,566 false replacements and fill Last Replacement on almost every part | 6,566 | RTG01 Tyre protective railing H12 2013-02-01 |
| R2 | **Selection rule side effect.** "Last Replacement recorded" now applies to 37 more paths, so the unchanged rule selects **201 parts per crane** instead of 164 (+1,702 parts). The app requires exactly 164 | 37 paths × 46 | Slewing bearing 01-08; Brake disc / lining / thruster; Sheave bearing; Guide roller (bearing); Trolley girder; Rail clip; Control cabinet/PLC; Load sensor amplifier |
| R3 | **Crane H is stale against the logs.** H shows commissioning, but the logs have a later replacement or original installation | 32 | RTG10 Drop Cable H 2013-02-01 vs Drop Cable!C14 2023-05-21; RTG19 Gantry tyre 02 H5 2013-02-01 vs RTG Tyre!J158 2018-01-11; RTG27 Trolley wheel 01 vs Trolley Wheel!C49 2021-06-02; RTG41-46: 20 load sensors and 9 tyres show 2019-02-01 vs Original 2019-05-15 (Load Cell / RTG Tyre col G) |
| R4 | **Commissioning date precedes the known first fit.** Tyre originals in T2 are dated 2013-05-09 (RTG31-40), 2013-07-03 (RTG01-10), 2013-11-28 (RTG11-20), 2014-05-09 (RTG21-40) and 2019-05-15 (RTG41-46). The single 2013-02-01 / 2019-02-01 is 3-15 months earlier. No T1 or T2 history date falls before the new commissioning dates | 46 cranes | — |
| R5 | **RTG19 Solid Tyres.** H5 (Gantry tyre 02) now shows 2013-02-01 with brand LIANTIAN and remark "Solid Tyres". G15 has no date and its D15 = DATEDIF from a blank cell, which gives 1523 months, an artefact. The established rule (G15 stays in Not matched) is unaffected, but 2013-02-01 must not become a LIANTIAN fit | 1 | Solid Tyres!G15, RTG 19!H5 |
| R6 | Brand typos and spelling variants | — | `SFK` (SKF) 552; `Prismyan` (Prysmian; QC uses Prysmian) 46; `SPOHN & BURKHADT` (Spohn + Burkhardt; QC uses `SPONHN & BURKHARDT`) 46; casing varies, e.g. ZPMC/Cummins/CAT |
| R7 | Engine brand vs spec. VOLVO/Cummins brand with "CAT C7" Type/Spec | 11 cranes | RTG03 Diesel engine VOLVO / "CAT C7, 205 kW"; RTG41 Cummins / "CAT C7" |
| R8 | Lifetime in years is a design life (14/15) applied uniformly. With commissioning + K, every 14-year part is due **2027-02-01** | 111 parts/crane | See section 4 |
| R9 | Unchanged established rules (verified) | — | RTG Tyre positions still come from column B (no tyre log changes). E-Chain: 14 inspections still excluded. RTG19 oil row still the only oil row. RTG41-46 Anti Sway 1-4 unchanged. Not matched = 1 (G15) |
| R10 | Future dates / text dates / dates before 2000 | 0 | — |

## 3. QC (S2 → T1)

### 3.1 What changed in S2

| Change | Count | Detail |
|---|---:|---|
| Crane sheets H (formula `MAX(log row)`) | +2,317 commissioning, +77 other dates, 3 changed, 12 "N/A" | Commissioning comes from dates typed into the first log slot. The 77 other dates and 12 N/A are literal values typed into rows 282-287 (anti-wind rail grabber) |
| Crane sheets I "Current Component Brand" | +2,757 | Now literal values instead of the log-linked formula. ZPMC 1,829; YASKAWA 280; GANGAN 224; SFK 214; K-Crane 66; CAVOTEC 56; YASAWA 28; SPONHN & BURKHARDT 28; GRAMMER 14; N/A 12; Tratos 8; Prysmian 6; Dellner Bubenzer 6 |
| Crane sheets L header "Average Lifetime (months)" → "(YEARS)" | +2,674 values | 15 (1,274), 13 (672), 14 (630), 5 (70), 2 (14). The column was empty before |
| Crane sheets Oil Replacement rows 394-404 | −154 rows | Removed from all 14 crane sheets. The Oil Replacement sheet is unchanged |
| Crane sheets J/N `#N/A` | 44 / 249 | Formula errors: MATCH fails, mainly on motor couplings, boom coupling and wheel brakes |
| Log sheets: commissioning dates in the 1st replacement slot | ~1,145 | Trolley Sheaves 28, Hoist Sheaves 181, Catenary Sheaves 89, Catenary Wheel & Bearing 174, Rail Carpet 177, Backreach 126, Short & Long Rail 50, Rest & Base Plate 56, Apex 28, GCR 28 and others |
| Log sheets: brands typed into every brand slot, including empty later slots | ~1,370 | ZPMC (Trolley Sheaves 113, Catenary 113, Backreach 112, …), SFK (bearings), GANGAN (seaside brakes 112), CAVOTEC (SCR damper, GCR), GRAMMER (seats) |
| Real log changes | 8 | Operator Seat C9 new 2020-12-03 (QC04). C16 2019-09-26 → 2025-09-09 (QC11) and C18 2019-09-13 → 2025-06-19 (QC13) overwrite the old date. Rail Carpet E7 2026-11-24 (QC01), E56 2026-11-14 (QC04), E71 2026-10-31 (QC05), E113 2026-10-14 (QC08) new. E106 2023-04-28 → 2026-10-14 (QC08) overwrites |
| New sheet `Sheet1` | empty | — |

### 3.2 What T1 lacks (341 parts × 14 QCs)

New real events (32). The builder maps 22 of them to the register, with 10 on parts outside it (see Q6):

| QC | Part (register) | Date | Brand | Source |
|---|---|---|---|---|
| QC01 | Anti-creeper hydraulic unit LS + SS | 2022-06-12 | K-Crane | QC01!H284, H287 |
| QC02-QC10, QC12 | Anti-creeper hydraulic unit LS + SS | 2025-08-20 | K-Crane | QCxx!H284, H287 |
| QC11 | Anti-creeper hydraulic unit LS + SS | 2024-06-11 | Dellner Bubenzer | QC11!H284, H287 |
| QC13, QC14 | Anti-creeper hydraulic unit LS + SS | "N/A" (text) | N/A | → Not matched |
| QC01 | Left side rail carpet No 3 | 2026-11-24 | — | Rail Carpet!E7 |
| QC04 | Right side rail carpet No 3 | 2026-11-14 | — | Rail Carpet!E56 |
| QC05 | Right side rail carpet No 4 | 2026-10-31 | — | Rail Carpet!E71 |
| QC08 | Left side rail carpet No 4 | 2026-10-14 (was 2023-04-28) | — | Rail Carpet!E106 |
| QC08 | Right side rail carpet No 4 | 2026-10-14 | — | Rail Carpet!E113 |
| QC04 | Operator seat | 2020-12-03 | GRAMMER | Operator Seat!C9 |
| QC11 | Operator seat | 2025-09-09 (was 2019-09-26) | GRAMMER | Operator Seat!C16 |
| QC13 | Operator seat | 2025-06-19 (was 2019-09-13) | GRAMMER | Operator Seat!C18 |

New real events per crane: QC01 3, QC02 2, QC03 2, QC04 4, QC05 3, QC06 2, QC07 2, QC08 4, QC09 2, QC10 2, QC11 3, QC12 2, QC13 1, QC14 0.

| Field (4,774 register parts) | Count | Notes |
|---|---:|---|
| Last replacement: same real date in S2 and T1 | 347 | — |
| Commissioning date where T1 is blank | 2,296 | QC01 152 … QC14 172 (130-172 per crane) |
| Commissioning date where T1 has a later date | 7 | Back-reach sheaves: T1 maps them from the Hoist Sheaves "Back reach" rows (approved diagram), while the S2 crane formula reads another row. T1 stays correct |
| New real date, T1 blank / newer than T1 | 29 / 3 | Table above |
| S2 older than T1 | 3 | The T1 brake comment replacements of 26 Feb 2019 (QC03 LS/SS No 01, QC04 LS No 04). T1 stays correct |
| Still no date in S2 | 2,085 | Parts without a log link |
| Brand: S2 adds a brand where T1 is blank | 793 | ZPMC 507, SFK 213, SPONHN & BURKHARDT 28, K-Crane 22, GRAMMER 14, N/A 4, GANGAN 3, Dellner Bubenzer 2 |
| Brand: same | 1,434 | — |
| **Brand differs from T1** | 474 | Table below |
| Brand blank in S2, T1 has one | 1,288 | T1's original-maker defaults |
| Lifetime: S2 years where T1 is blank | 2,254 | — |
| **Lifetime: S2 years ≠ T1 months** | 406 | 29 components × 14 |
| Lifetime blank in S2, T1 has months | 56 | Gear oil & filter 12/24 months, Boom wire rope 96 months |
| Brand on existing T1 history events (log brand slots) | 437 events | ZPMC 290, SFK 109, GANGAN 18, CAVOTEC 7, GRAMMER 6, SFK+ZPMC conflict 7 |
| New parts or positions | 0 in the 341 register | 5 non-register paths × 14 cranes now carry values (Q6) |

Brand conflicts (component, S2 vs T1, × cranes): Torque unit (gearbox) ZPMC vs Cavotec ×28 · SCR Bollard damper ZPMC vs Cavotec ×14 · Pre-reducer ZPMC vs Cavotec ×14 · Reel motor 1/2 YASKAWA or YASAWA vs Cavotec ×56 · Motor brake (reel motor 1) ZPMC vs Intorq ×14 · SCR drive (inverter) YASKAWA vs Vacon ×14 · Hoist Motor Coupling 1/2 ZPMC vs KTR ×28 · Boom Motor Coupling ZPMC vs KTR ×14 · Motor 1/2 ZPMC vs Yaskawa ×28 · Emergency drive YASKAWA vs ZPMC ×14 · Reducer ZPMC vs SEW ×14 · GCR Cable CAVOTEC vs Tratos ×14 · LS/SS Wheel Brake No 01-08 GANGAN vs ZPMC ×221 · QC Trolley Reducer SFK vs ZPMC ×1.

Lifetime conflicts (years in S2 vs months in T1): Trolley sheave 1-4 13 y vs 59.6 m · Trolley wheel 01-04 13 y vs 32.9 m · Trolley wheel bearing 01-04 13 y vs 16.6 m · SCR cable 2 y vs 43.5 m · SCR Bollard damper 5 y vs 22.1 m · Head Block Twist Lock 1-4 5 y vs 34.4 m · Hoist Reducer Bearing 15 y vs 52.7 m · Hoist Motor 1/2 Bearing 15 y vs 29.5 m · Front catenary wheel bearing 1-4 14 y vs 27.4 m · Rear catenary wheel bearing 1-4 14 y vs 24 m.

### 3.3 Conflicts, unmatched and suspicious values (QC)

| # | Issue | Count | Examples |
|---|---|---:|---|
| Q1 | **Commissioning date typed into the "1st Replacement" slot of the logs and taken into crane H.** Under the current rule this creates 2,334 false Replacement events | 2,334 | Trolley Sheaves!D8 (QC01 sheave 3) 2013-02-01; Hoist Sheaves!E216 "  " → 2019-02-01 |
| Q2 | **Undated replacement now carries the commissioning date** | 1 | QC07 Catenary sheave 07: Catenery Sheaves!E60 2013-02-01 next to G60 "Replaced with a new sheave". T1 listed it as unmatched |
| Q3 | **Overwritten history**: the new date was typed over the old one instead of in the 2nd slot | 3 | QC11 seat 2019-09-26 → 2025-09-09; QC13 seat 2019-09-13 → 2025-06-19; QC08 left rail carpet No 4 2023-04-28 → 2026-10-14. T1 already holds the old dates |
| Q4 | **Bulk brands on historical events**: one maker per log was typed into every brand slot, including slots with no date. This conflicts with the T1 rule that "original-maker defaults never supply historical brands" | 437 events, ~150 new unmatched rows | Trolley Sheaves!E6 ZPMC on the 2021-09-15 replacement; H6 ZPMC with no date |
| Q5 | **Brand conflicts** with T1's specific makers (Cavotec, KTR, SEW, Vacon, Intorq, Tratos) | 474 | See 3.2 |
| Q6 | **Data outside the 341-part register** | 70 rows | Rail clamp (anti-creeper) LS/SS and Rail clamp cylinder & hydraulic pipes LS/SS (same dates as the anti-creeper unit, 56 rows); Boom buffers & limit plate (commissioning only, 14 rows) |
| Q7 | **Unmatched would grow from 203 to 435** | +232 | Brand-only slots "No date" 337 (was 178). Commissioning dates in logs with no register target: Hoist Reducer 14 and Apex 28 (unknown position); Rest & Base Plate 28, Backreach C138/C139 and Short & Long Rail D33 (ambiguous: the existing README swap and row-33 label issues) |
| Q8 | Text in date column | 12 | "N/A" in QC13/QC14 H282-287 (no anti-creeper of this type?) |
| Q9 | Formula errors | 44 J, 249 N | `#N/A` in QC01!J107 (Hoist Motor Coupling 1), J177 (Boom Motor Coupling), J106 (QC06 Hoist Reducer Bearing). It would enter Remark if not filtered |
| Q10 | Brand typos | — | `SFK` (SKF) 214+ log cells; `YASAWA` (YASKAWA) 28; `SPONHN & BURKHARDT` 28; `GANGAN` (to confirm; T1 says ZPMC); CAVOTEC/Cavotec casing |
| Q11 | Lifetime unit changed to YEARS. Unclear whether a value is a design life or a replacement interval (SCR cable 2 y, twist lock 5 y vs 13-15 y for steel parts) | 2,660 | See 3.2 |
| Q12 | Commissioning vs first events | — | No T1 event predates the new commissioning dates. QC13's seat date (2019-09-13) is 7 months after QC13 commissioning |
| Q13 | Established rules re-checked | — | Oil Replacement: the rows are gone from the crane sheets, consistent with the "Oil excluded" rule. The 8 back-reach dates, the 3 brake comment replacements, 17 SCR repair remarks, the service-crane couplings (24) and the detached AN5 date are unchanged. Inspections/adjustments (SCR Drum Replace and Adjustment) are unchanged |
| Q14 | Future dates / before 2000 | 0 | Latest new date is 2026-11-24 |

## 4. App impact if T1/T2 are regenerated (not done)

The app embeds byte-identical copies (`Cict.EqMaintenance.Infrastructure.csproj` → `PartWorkbook.cs`). The importer enforces the following:

- **Fixed shape.** QC: 14 × 341 with identical paths. RTG: 46 × 164. Fixed headers, including "Average Lifetime (months)", which must be a number > 0. Dates must be real dates; "N/A" or `#N/A` would make the import refuse. Expanding to 201 RTG parts, or adding the 70 QC non-register rows, would need code and model changes (Lane B).
- **Reconciliation.** Last Replacement must equal the latest *Replacement* in History, and RTG Fitted On must equal the latest event. Commissioning dates can therefore enter only as **Original** History events. The QC layout has no Fitted On column: QC due prediction falls back to the equipment's *Commissioned on* field, so this would need a QC layout change or the equipment commissioning dates set in Admin.
- **File names** are hard-coded (`PartWorkbook.cs` file names; csproj asset names dated 20261202). New dated files need a small code change and new assets.

Expected visible effects (status 3 Dec 2026):

| Metric | RTG now | RTG with commissioning + years | QC now | QC with commissioning + years (blanks only / years replace months) |
|---|---:|---:|---:|---:|
| Overdue | 39 | 39 | 109 | **697 / 501** (13 y from 2013-02-01 = 2026-02-01) |
| Due within 6 months | 15 | **1,871** (14 y → 2027-02-01) | 50 | 473 / 471 |
| Later | 128 | 3,378 | 63 | 1,478 / 1,676 |
| No due date | 7,362 | 2,256 | 4,552 | 2,126 |

- The right card's *Spare part status* shows parts that are not "Not recorded" by default (D-472). An Original record makes about 6,500 more RTG parts and 2,300 more QC parts visible, and Jobs → Spare parts condition fills the same way.
- On re-import, an upgrade preview would add about 6,569 RTG and about 2,366 QC events (or 3 and 32 real events only, if commissioning is kept out). Existing IDs and user/job history stay preserved as in D-466/D-471.
- New brands appear as the "Current component brand". The 474 QC conflicts would replace specific makers (Cavotec/KTR/SEW/Vacon) with generic ones if S2 wins.
- The rail carpet events of 14 Oct - 24 Nov 2026 and the QC11/QC13 seats show as new current replacements. The QC08 left carpet No 4 becomes "replaced 2026-10-14", with 2023-04-28 kept in history.

## 5. Scripts and outputs

`tmp/u2y/diff_sources.py`, `classify_adds.py` (cell diffs) · `rtg_added.py`, `rtg_misc.py` · `sim_qc.py` + `an_qc.py`, `reg_qc.py` · `sim_rtg.py` + `an_rtg.py`, `an_rtg2.py`, `reg_rtg.py` · `due_impact.py`. Text outputs: `tmp/u2y/*.txt`, pickles `sim_qc.pkl` / `sim_rtg.pkl`.
