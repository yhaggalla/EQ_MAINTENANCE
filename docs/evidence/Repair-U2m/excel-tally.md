# QC01 Mechanisms — Excel item tally (U2-C25)

**Result: 400 of 575.** All 400 source item rows map one-to-one to Excel-flagged QC01 leaves. The displayed names and hierarchy exactly match the corrected workbook. No source, mapping, import or seed change is needed.

| Comparison | Item rows / leaves | Missing or extra Excel items | Text differences |
| --- | ---: | --- | --- |
| Original workbook, `QC` item table | 400 (physical rows 5–404) | None missing from QC01; includes row 296, which has a hierarchy but a blank component name | 8 item names and 18 hierarchy paths across 19 rows |
| Corrected workbook, `QC` item table | 400 | None; column U (`Original row`) is unique and covers exactly the original rows | 0 names and 0 hierarchy paths |
| Embedded app reference | 466 (400 Excel, 66 other) | 0 extra Excel leaves; no duplicate Excel `origRow` | 0 mismatches against the corrected copy |
| Authenticated QC01 hierarchy on a disposable demo database | 575 (400 Excel, 175 other) | 0 extra Excel leaves | 0 Excel leaf differences versus the reference (row, key, name, full path) |

Method: read both workbooks without writing, include rows with any value in B:E (mechanism, major assembly, subassembly, component), and join by original physical row rather than component name. Ignore surrounding whitespace only. Match `origRow` in the JSON and `workbookRow` in the authenticated hierarchy. The other worksheets are location/numbering aids, not additional item lists.

## What the app uses

- Source: `outputs/QC Major Components Update 20_11_2026 - corrected.xlsx`, `QC` sheet, with the original `documents/QC Major Components Update 20_11_2026.xlsx` as provenance. The corrected file's SHA-256 matches the reference metadata: `9d411e3aea14383361ff0c4fedec416e268ba374fad4f636827cd44b2376e9c2`. Original SHA-256: `35249228a6f329ed450230c443674234a380482b125a1a19344bd165537c584a`.
- `tools/u1/import_qc_list_c80.py` generated `assets/reference/qc-component-hierarchy.json`; Infrastructure embeds it as `Cict.EqMaintenance.QcWorkbook.json`. `ReadModels/QcWorkbook.cs` combines those leaves with existing equipment positions; Excel leaves remain present even when no position resolves, and extra equipment positions are not flagged Excel. The browser filters the returned `excel` flag, not the live workbook or the yellow highlight.
- The denominator is the actual QC01 tree population, not the corrected workbook count or the static reference count. Its 175 non-Excel leaves are intentionally outside the Excel tally.

## Exact differences from the original

Names (an em dash below denotes an empty cell):

| Original row | Original component | Corrected copy and app |
| ---: | --- | --- |
| 296 | — | Drop-down safety system |
| 385 | Caternery  Rope Tensioning hydraulic cylinder 1 | Catenary Rope Tensioning hydraulic cylinder 1 |
| 386 | Caternery  Rope Tensioning hydraulic cylinder 2 | Catenary Rope Tensioning hydraulic cylinder 2 |
| 397 | Gantry reducer oil change | Gantry reducer oil change (all 16 reducers, LS and SS) |
| 399 | Emergency brake hydlc system | Emergency brake hydraulic system oil change |
| 400 | service crane reducer | Service Crane reducer oil change |
| 401 | GCR Oil replacement | GCR oil replacement |
| 404 | Anti creeper | Anti creeper oil change (LS and SS) |

Hierarchy:

| Original row | Original placement | Corrected copy and app |
| --- | --- | --- |
| 41–42 | No mechanism / SCR (Spreader Cable Reel) / Gearbox | Trolley / SCR (Spreader Cable Reel) / Gearbox |
| 106 | M House (Machinery House) / Hoist Drive / Motor | M House (Machinery House) / Hoist Drive / Gearbox |
| 150 | M House (Machinery House) / Trolley Drive / Motor | M House (Machinery House) / Trolley Drive / Gearbox |
| 176 | M House (Machinery House) / Boom Drive / Motor | M House (Machinery House) / Boom Drive / Gearbox |
| 385–386 | Boom & Apex / Catenary System / Catenary trolley | Boom & Apex / Catenary System / Tension cylinder (catenary) |
| 394 | No mechanism / Other / Oil Replacement | M House (Machinery House) / Hoist Drive / Gearbox |
| 395 | No mechanism / Other / Oil Replacement | M House (Machinery House) / Trolley Drive / Gearbox |
| 396 | No mechanism / Other / Oil Replacement | M House (Machinery House) / Boom Drive / Gearbox |
| 397 | No mechanism / Other / Oil Replacement | Gantry / Gantry Bogies SS (Seaside) / Gearbox |
| 398 | No mechanism / Other / Oil Replacement | Gantry / Elevator / Cabin |
| 399 | No mechanism / Other / Oil Replacement | M House (Machinery House) / Hoist Drive / E-brake |
| 400 | No mechanism / Other / Oil Replacement | M House (Machinery House) / Service Crane / Gearbox |
| 401 | No mechanism / Other / Oil Replacement | Gantry / HV Cable Reel / Gearbox |
| 402 | No mechanism / Other / Oil Replacement | Trolley / SCR (Spreader Cable Reel) / Gearbox |
| 403 | No mechanism / Other / Oil Replacement | Boom & Apex / TLS System (Trim/List/Skew) / Hydraulic station |
| 404 | No mechanism / Other / Oil Replacement | Gantry / Gantry Bogies SS (Seaside) / Anti-wind rail grabber |

These are the corrected copy's changes (see its `Change Log`, `tools/u1/correct_qc_list_c80.py` and D-230). No unmatched item or unresolved mapping question. This verifies provenance and tree placement, not 3D geometry or numbering on the workbook's location tabs.
