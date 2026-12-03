# Repair-U2y step 1b | 3 December 2026

Codex CLI gpt-6.2-sol, high. Rebuilt the two 03_12 lists with Python `-I` under D-487 to D-495 and the user's 3 December review. The 02_12 lists remain the comparison baseline.

| Result | QC | RTG |
|---|---:|---:|
| Register | 14 × 341 | 46 × 164 |
| Originals added since step 1 | 2,436 | 616 |
| Added on parts with a replacement | 363 | 616 |
| Final Originals / Replacements | 4,769 / 533 | 7,544 / 1,237 |
| Due floors applied | 404 | 1,856 |
| Current brands set to GANGAN | 221 | 0 |
| Inferred brands (high / medium / low) | 0 / 0 / 0 | 0 / 0 / 0 |
| Replacement brand left blank for lack of evidence | 145 | 251 |
| Changes 03_12 / Issues rows | 10,817 / 412 | 37,325 / 297 |

- QC01 Boom-tip hoist sheave block 4 gained its 1 February 2013 Original ahead of the 16 September 2022 replacement. RTG01 Radiator gained the same Original ahead of its 5 June 2025 replacement. The existing RTG tyre and 15 May 2019 Originals were retained.
- QC01 Hoist sheave 01(i) moved from 1 February 2026 to 1 February 2027. RTG01 Gantry wheel shaft & bearing block 01 moved from 1 February 2027 to 1 April 2027. In QC, 12 further rows gained a due date following their added Original. Due dates for replacements and measured lifetimes match step 1.
- The 221 GANGAN current brands include 206 still-original brakes, whose Original events also carry GANGAN. Recorded replacement brands were preserved. No eligible dated peer brand was recorded for the 396 targeted replacements, including the three RTG seats. Each case appears in Issues.
- Five QC positions remain without an Original under D-491 and D-493. Four Anti-creeper units on QC13/14 are absent and QC07 Catenary sheave 07 has an undated replacement. No first replacement fell on or before its crane's commissioning date.

## Due impact on 3 December 2026

The six-month column includes the 90-day window. Both windows start on 3 December.

| Register | Overdue | Due soon (90 days) | Due within 6 months | No due date |
|---|---:|---:|---:|---:|
| QC 02_12 | 109 | 36 | 50 | 4,552 |
| QC step 1 | 697 | 458 | 472 | 2,127 |
| QC step 1b | 293 | 865 | 879 | 2,115 |
| RTG 02_12 | 39 | 2 | 15 | 7,362 |
| RTG step 1 | 39 | 1,858 | 1,871 | 2,256 |
| RTG step 1b | 39 | 2 | 1,871 | 2,256 |

## App read-through

`PartWorkbook` parses Next Due for both types and reads Fitted On from the RTG register only. `SparePartRegister.Schedule` and the Jobs SQL use the workbook due date for a workbook-owned original with a fitted date or a workbook-owned replacement with a matching date, subject to manual schedule and life overrides or corrected dates. RTG originals qualify once their revised fields are imported. QC originals need the Original date from History carried to the workbook fitted date and current condition in step 2. With today's QC reader, the condition can be unset and yield no prediction. An original condition without the workbook fitted date falls back to commissioning plus life. The existing-row import path also needs to refresh the revised workbook fields on previously imported positions. [Reader](../../../src/Cict.EqMaintenance.Infrastructure/Imports/PartWorkbook.cs#L48), [Schedule](../../../src/Cict.EqMaintenance.Infrastructure/Work/SparePartRegister.cs#L47), [Existing-row import](../../../src/Cict.EqMaintenance.Infrastructure/Imports/QcPartImporter.cs#L192).

## Verification and hashes

`check_03.py` rebuilt the legacy sources and matched all 18 QC and 50 RTG sheets cell for cell. It compared the reviewed step 1 copies with the revised lists, verified headers and paths, crane tabs, History, current dates, floors and brand outcomes, and exercised the inference confidence and commissioning exception branches.

| Workbook under outputs/ | SHA-256 |
|---|---|
| QC Selected Part List - All QCs 03_12_2026 - final with history.xlsx | `9e84a1823d629feda9d8ea0dc53b93d800c8b36bff0d413d99902cebf03a5a64` |
| RTG Selected Part List - All RTGs 03_12_2026 - final.xlsx | `a5c0bbffd9484e704f401e1acfe7a8c9b09027b279cbd858c061b28c10c0f0ac` |
