# U1-C80: QC tree from the updated component list

20 November 2026 | Direct U1 refinement (Claude Code, Opus 5.5) | Request: `docs/runs/Repair-U1-C80-20261120.md` | D-230

**U1 remains IN PROGRESS / NOT COMPLETE / NOT APPROVED. P04/P05 Not started.** Synthetic prototype data; replacement dates and brands are not imported.

## 1. Corrected copy of the list

`tools/u1/correct_qc_list_c80.py` reads the user's file (read only) and writes `outputs/QC Major Components Update 20_11_2026 - corrected.xlsx`. It edits the workbook XML, so the drawing tabs, styles, yellow fills and the link to the dashboard workbook are kept. Every change is listed in the new **Change Log** tab (210 lines). Column T holds the tag ("Oil change"). Column U holds the item's row in the user's file.

- **Structure:** rows 41-42 (SCR reducer bearings) get Mechanism Trolley. The Hoist / Trolley / Boom reducer (bearing) rows move from Motor to Gearbox. Row 296 gets the component name "Drop-down safety system", because its name was blank. The catenary rope tensioning cylinders get their own "Tension cylinder (catenary)" sub assembly. Spelling fixes: Caternery -> Catenary, hydlc -> hydraulic, capitalisation, double spaces. No item is added.
- **Oil Replacement ("Other"):** the 11 rows move to their unit:
  - The Hoist / Trolley / Boom reducers, GCR and SCR go to their Gearbox.
  - The emergency brake hydraulics go to Hoist Drive > E-brake. TLS goes to Hydraulic station. The elevator goes to Elevator > Cabin.
  - The service crane gets a new Major Assembly, M House > Service Crane > Gearbox.
  - Gantry reducers (all 16) go to Gantry Bogies SS > Gearbox. Anti creeper goes to Gantry Bogies SS > Anti-wind rail grabber. Each is one row covering both sides.
- **Row order:** the rows are grouped by Mechanism > Major Assembly > Sub Assembly. The gantry LS / SS rows were interleaved before. `$A$5` (the QC number) stays on row 5.
- **Tracking formulas:** each tracked row gets the old dashboard's QC01 formulas, pointed at the linked workbook. This fills columns H-L (Last Replacement, Brand, Remark, Next Due, Average Lifetime), which were empty, and the N-S helpers. The linked dashboard has renamed the wheel-brake sheets ("Gantry Bogies SS/LS"), and the formulas use those names.
  - Misaligned formulas were fixed:
    - SCR drum and SCR cable read each other's sheet.
    - The LS wheel brakes read the SS sheet.
    - Torque unit / Pre-reducer read the reducer-bearing rows.
    - The brake parts, valve box, oil reservoir, back-reach sheaves and catenary rows read unrelated rows.
  - Twist locks 1-4 read their own T/L 01-04 rows.
  - Long rail and Short rail left / right both read the single row per crane in "Short & Long Rail". The dashboard has no left/right rows, so it needs them added.
  - 137 rows are tracked.
- **Location tabs:**
  - Catenery: the wheel labels are renumbered to the trolley pattern, with a note added.
  - Trolley Wheel & Sheaves: "Gate House End" / "SAGT End" labels and a note added.
  - Hoist Sheaves: a numbering note added under the picture.
- **Not in the new list (not added; user answer):** Hoist Reducer, Aircraft Safety Light, Anemometer, Boom Hook Thruster. The app keeps them as "not in the list" parts.

## 2. App tree

`tools/u1/import_qc_list_c80.py` builds `assets/reference/qc-component-hierarchy.json` (schema 2) and `artifacts/prototypes/p02-ui/js/qc-hierarchy.js`. It reads the corrected copy and the frozen C70 hierarchy (`qc-component-hierarchy-c70.json`). C70's `import_qc_components.py` is no longer run: its reference parts and later placement fixes stay as they are.

- **Mechanism level:** the order is Trolley, M House (Machinery House), Gantry, Boom & Apex, then "Electrical & auxiliary systems" for the approved system groups that are not in the list. Tree, breadcrumb, scope title ("Mechanism" / "Major assembly" / "Sub assembly"), 3D labels (mechanisms first, then drill-down), panels and Technical tab all handle it.
- **"Excel items only"** = the 400 list rows (QC01: 400 of 583 parts). **Major** badge on the 118 yellow rows. **Oil change** tag on 11 rows.
- **Mapping:**
  - 205 rows are existing parts, keyed by part. Names change; keys, codes and records stay.
  - 195 rows have no model part of their own (seals, heaters, slip-ring parts, transformer parts, and so on). They are positions shown at their unit (`anchorKey`). In 3D, selecting one highlights the unit and labels it with the row name.
  - Generic names that repeat carry their assembly in the position name, for example "Motor heater (Hoist Drive > Motor)". The tree shows the list name.
- **Parts not in the list (66 items + 105 model nodes):** each major assembly has an "Other parts (not in the list)" sub assembly. Other parts go to "Other gantry / machinery-house / boom & apex parts" or to their system group. All of them are shown when the tick is off.
- **Numbering:**
  - Hoist motor, drum, E-brake and thruster brake 1 are on the gate house side (`.b`), as in C70.
  - SS gantry motors 1-8 and LS 9-16 run from the gate house end.
  - Gantry buffers 1 are at the gate house end.

## 3. Model (draft v1 revision 16)

> Numbering superseded by U1-C81 (`../qc-list-c81/REPORT.md`): the user adjusted the tabs to 1 land GH, 2 sea GH, 3 sea SAGT, 4 land SAGT, hoist sheave pairs per corner. Assumptions 1-2 of section 4 are replaced by the user's tabs.

`fitted-components.mjs` holds the corrections, so a later import cannot undo them:

| Part | Before (C70 / C72) | Now (user's tabs) |
| --- | --- | --- |
| Trolley main hoist sheaves | 01/02 gate house end | 01/04 gate house end, 02/03 SAGT end; (i) landside, (ii) seaside shaft |
| Headblock sheaves | 1 land GH, 2 sea GH, 3 sea SAGT, 4 land SAGT | 01 land GH, 02 land SAGT, 03 sea SAGT, 04 sea GH |
| Trolley sheaves 1-4 | girder tail / boom tip | trolley corners at the trolley-rope lanes, parent `container.trolley` (1 land GH, 2 land SAGT, 3 sea GH, 4 sea SAGT) |
| Trolley wheels / bearings, catenary wheels / bearings | 1 land GH, 2 sea GH, 3 sea SAGT, 4 land SAGT | 1 land GH, 2 land SAGT, 3 sea GH, 4 sea SAGT (keys keep their number) |
| Trolley tension stroke switches 3-4 | rested on the moved tail sheaves | seated on their cylinders |

- **Model diff (`model-revision-diff.json`):** 0 added, 0 removed. The 4 trolley sheaves changed parent. Instance order shifted inside the back-reach / boom / trolley reference carriers: 52 "identity" entries, all instancing, and keys are unchanged. No binding is active.
- **Size:** 235 draw calls (budget 350), 96,064 triangles.

## 4. Assumptions to confirm

1. **Trolley sheaves 1-4 on the trolley:** the tab draws them at the trolley corners. The old dashboard said "back reach LHS ...". The trolley's equalizer sheave and rope clamps stay as other parts.
2. **Hoist Sheaves picture:** the drums' side is read as landside. So headblock 04 is seaside of 01, and 03 is seaside of 02.
3. **Shared rows:** each of these list rows covers several units and is placed once:
   - Rope clamp / screw rod block: at clamp 1.
   - Motor thermal switch: hoist motor 1.
   - Drum brake released limit switch: brake 1.
   - Gantry reducer oil and Anti creeper oil: under SS.
4. **Tracking rows:** Long / Short rail left and right share one tracking row each.

## 5. Checks (actual results)

| Check | Result |
| --- | --- |
| `tools/p02b/check_u1_c80.mjs` (new) | 9/9 PASS (`checks.json`, screenshots 01-04) |
| model `validate.mjs` | 26/26 PASS (status validated, 411 nodes) |
| `tools/p03/check_bindings.mjs` | 11/11 PASS (`binding-validation.json`; the dated P03 file restored) |
| `find_floating_parts.mjs` | 0 islands (`floating-after-rev16.json`); the first run found the two stroke switches, fixed |
| `check_unified_viewer.mjs` | 11/11 PASS (steps 02/04/07 now use the mechanism ids) |
| `check_u1_c66.mjs` | 14/14 PASS (steps 02-05 use M House > Hoist Drive > Motor > Motor 2) |
| `check_u1_c69.mjs` | 17/17 PASS (part title "Motor 2 (Hoist Drive > Motor)") |
| `check_u1_c68.mjs` / `check_u1_c35.mjs` / `check_flat_isolation.mjs` | 13/13, 11/11, 19/19 PASS |
| `check_u1_c63_browser.mjs` | 68/68 PASS |
| `check_u1_c50.mjs` / `check_u1_c50_browser.mjs` | 49/49, 23/23 PASS |
| `check_r02b_round2.mjs` | PASS |
| `check_u1_c70.mjs` | 2/12: superseded by C80. It asserts the C70 workbook tree (136 items, assembly ids, old names and placements) |
| `check_u1_c63_model.mjs` | Stops at `views-jobs.js:86` (`document is not defined`). It fails the same way on HEAD c459c63 (checked in a temporary worktree), so this change did not cause it |

The outputs of the older checks are copied in `regression/`. Their dated evidence folders were restored.
