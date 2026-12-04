# Repair-U2ae step 2: QC scene v4 with a model part for every QC list part, and trolley travel clearance · 4-5 December 2026

| | |
| --- | --- |
| Builder | Claude subagent eq-build-opus-xhigh (claude-opus-5-5, xhigh) |
| Run prompt | [Repair-U2ae-qc-model-missing-parts-20261204](../../runs/Repair-U2ae-qc-model-missing-parts-20261204.md), "Step 2" |
| Survey | [SURVEY.md](SURVEY.md) |
| User decisions | "go with option 2"; "Accept all" (Q1-Q13, including Q1 Option A) |
| Lane | B (new scene version, binding defaults, demo seed) |
| Records | D-538..D-545; top line in IMPLEMENTATION_STATUS; top section in HANDOVER; model README; committed as `6a8f4f8`; focused review PASS with L1-L4 ([review-20261205.md](review-20261205.md)), fixed in Repair-U2ae2 ([FIXES-U2ae2.md](FIXES-U2ae2.md)) |
| Saved by | The orchestrator, from the builder's final message |

**U2 NOT APPROVED.**

Two changes from the survey:
- **130 new parts and 30 aliases (not 131 and 29):** row 249 (the LS buffer limit switch) became an alias of the moved `gantry.buffer.limit-switches.1`, as Q9 recommended.
- **The HPU oil marker (row 165) stays 012:** its reclassification was undone because the row's position is 012. So four classifications change, not five.

## Rail-top cross-check (done first)
The rail top is 51.055: 555 above the girder underside, from J526A0100 Z1-Z1 and J526A0104. It was checked against J526A0200:
- **Cab floor:** 47.800 + 3.285 (rail to cab floor) = 51.085, which is 30 mm from 51.055.
- **Lift:** the 45.0 lift to the spreader underside, with the headblock upper limit 3.427 below the rail, leaves 2.63 m for the headblock and spreader (the spreader is about 1.65).

No contradiction.

## Model changes (scene v4, draft revision 23)
**D-538 Runway Option A**
- The rails sit on the inner bottom brackets of the girder and boom boxes. The boxes stand outboard at 7714 centres.
- The cross members, both upper portal beams and the machinery-house frame stand on the box tops.
- The trolley, both catenary trolleys, the rope runs and the tail / tip rope equipment move down 1.365. The cab, headblock and spreader stay where they are.
- No key is removed or renamed.
- Two new landmark checks: trolley wheels on the rail, and rail top above the cab floor.

**D-539 Travel limits (J526A2200)**
- Rear catenary trolley: -57.8 .. +2.2.
- Front catenary trolley: +14.0 .. +74.0.

**D-540 Q2 resolved**
- The boom-tip reeving follows the runway datum and sits seaside of the front catenary trolley's outreach limit.
- The tip plate starts at the rope-anchor pin.
- The front catenary trolley's display pose (73.9) is inside its travel.

**D-541 Back-reach fixes**
- The festoon and cab service platform is on the GH (-Z) side and 2000 wide.
- The boarding-dock edge is trimmed by 145.
- The busbar box moves 260 outboard, and its marker is trimmed.
- The buffer limit-switch labels follow their Z positions: switch 1 = LS-B, switch 2 = WS-A.

**D-542 130 list parts**
- New `list.*` position nodes with the exact hierarchy keys.
- 95 are primitives in 13 instanced carriers (Technical mode). 35 are carved out of existing geometry or are new meshes. 23 also show in Overall mode.
- Provenance: 1 measured, 42 drawing-derived, 10 approximate-location, 77 estimated.
- The Q3-Q12 rules are applied as accepted.

**D-543 30 aliases and 4 classifications**
- The alias list is [qc-model-part-aliases.json](../../../assets/reference/qc-model-part-aliases.json). It covers:
  - wheel brakes LS / SS 01-08;
  - the trolley truck;
  - 3 reducer / bearing rows;
  - 5 oil rows;
  - the tail sheave arm;
  - catenary tension cylinders 1 / 2;
  - the LS buffer limit switch.
- Classification changes:
  - `reeving.sheave.trolley-tail` 021 -> 022;
  - `reeving.catenary-tension.cylinder.1/.2` 022 -> 021;
  - `gantry.buffer.limit-switches.1` 051 -> 041.

## App changes
**D-544 Admin default binding**
- A validate request without mappings or noVisual binds each alias row to its node as an Admin mapping with a note. This applies to the reviewed QC scene versions (4).
- A row binds only when all of these hold:
  - its own key names no position node;
  - it has no Admin-written noVisual;
  - the node is free and in its sub mechanism (B4 / B5);
  - no other active position has the node's key.
- Otherwise the row is listed in `aliasSkipped` and falls back to the Repair-U2ad default.
- The report and audit gain `aliasMappings`, `aliasSkipped` and `aliasSkippedCount`.
- The Admin "Latest:" line shows "N list parts shown on an existing model part".
- An explicit request is unchanged.

**Demo seed (D-545)**
- QC v1-v4 are registered and promoted.
- A new demo QC binding is made on v3, then moved to v4 after the workbook import. The v3 binding stays as history.
- Earlier kept bindings, and the user's preview, are not moved.

## Checks
**Model**

| Check | Result |
| --- | --- |
| Validator ([validate-v4.json](validate-v4.json)) | 26 PASS, 0 FAIL |
| Floating parts ([floating-v4.json](floating-v4.json)) | 4,355 pieces, 0 islands |
| meshStats | 300 of 350 draw calls (Overall 208, Technical 297); 100,372 of 150k triangles; 553 nodes |
| model_diff v3 -> v4 ([model-revision-diff.json](model-revision-diff.json)) | 130 added, 0 removed, 190 changed, 4 identity changes |
| Mesh diff ([mesh-diff-v3-v4.json](mesh-diff-v3-v4.json)) | glTF nodes 456 -> 599 (182 changed, 143 added, 0 removed) |
| `check_bindings.mjs` | 11 passed, 0 failed |

**Clearance sweeps** ([clearance-sweeps-v4.json](clearance-sweeps-v4.json), `tools/repair-u2ae/sweep-travel.mjs`)

| Sweep | Range | v4 clashes | v3 clashes |
| --- | --- | --- | --- |
| Main trolley with cab, headblock and spreader | X -56.43..72.66, incl. the cab back-reach end | 0 | 44 |
| Main trolley, hoist at upper limit | same | 0 | 44 |
| Rear catenary trolley | full travel, incl. the 4.5 display pose | 0 | 29 |
| Front catenary trolley | full travel | 0 | 13 |

**App** (task LocalDB EqU2aeB, created and deleted)
- **QC binding** (`RepairU2ae/QcSceneV4BindingTests` 1/1, [qc-binding-v4.json](qc-binding-v4.json)): QC01-QC14 are all on v4 and ok.
  - 341 workbook parts, all with a node: 130 list, 30 alias, 181 own.
  - **0 without a node**; 0 noVisual; 0 unaccounted; 19 hotspots.
  - 177 nodes for parts that are not on the 03_12 list stay unbound.
- **Full .NET suite** (`EQ_REQUIRE_SQL=1`): 481 tests; 478 passed, 1 opt-in skip, 2 failed.
  - The 2 failures were RepairU2y `WorkbookRefreshTests` and RepairU2z `WorkbookRestoreTests`. Their setups assumed the v3 bindings.
  - A test-only helper (`QcDemoBindings.RestoreVersion3Async`) fixed them. Both classes were rerun: 20/20 passed.
  - The focused review then re-ran the full suite at `6a8f4f8`: 481 tests, 480 passed, 1 opt-in skip, 0 failed. Repair-U2ae2 ran it again: 482 tests (with the new `QcSceneV4MoveTests`), 481 passed, 1 opt-in skip, 0 failed.
- **Web:** vitest `src/qc` 65/65 and `src/admin` 7/7 (serial); typecheck exit 0; eslint exit 0 on the changed files.
- **Not run in this step:** `tools/p11/equipment-layout.mjs` and the running app. Both were run in Repair-U2ae2: 27 PASS, and the v4 branch 28 PASS with QC01 on scene version 4.

## Screenshots (`screens/`, 1440 x 900)
- `overall-v4-1440.png`
- The user's view: `backreach-user-view-v3-1440.png` and `backreach-user-view-v4-1440.png`
- `backreach-v4-trolley-moved-landside-1440.png`
- `backreach-v4-trolley-at-backreach-1440.png`
- `side-section-v4-trolley-under-portal-1440.png`
- New parts, list parts tinted orange:
  - `new-parts-trolley-v4-1440.png`
  - `new-parts-machinery-house-v4-1440.png`
  - `new-parts-gantry-ls-v4-1440.png`
  - `new-parts-boom-tip-v4-1440.png`

## Preview steps for the user
1. Restart the preview from the new build. No migration.
2. In the Terminal panel, run the Admin CLI `register-scene-version` and then `promote-scene-assets`.
   - Use `--dir artifacts/models/cict-j526a-sts-scene/4` and the authorised disposable preview target for both.
   - Expect status validated and 0 errors.
3. In Admin > Equipment > QC01 > 3D model binding, click "Validate against cict-j526a-sts-scene v4 (rev 24)" (revision 23 was regenerated as revision 24 in Repair-U2ae2).
   - Expect 0 unaccounted, 0 errors, about 1 carried mapping, and "30 list parts shown on an existing model part". User-added D-499 parts, if any, still show as unaccounted.
   - Then click "Activate binding".
4. Check QC01:
   - in Technical mode, the list parts are drawn at their units and select their register rows;
   - their tags follow D-446;
   - at the boom hinge, the trolleys run between the girder boxes under the portal beams.

## Open items
- The rear catenary trolley's display pose (4.5, D-512) is seaside of its +2.2 outreach limit. It is left as the user's pose.
- Fixed in Repair-U2ae2 (D-547): the rope runs pass under the members on hold-down idlers; `ropes.mjs` finds 0 crossings.
- For the walkthrough, check the 30 aliases, the 4 classification changes and the 77 estimated positions.
- D-499 user-added parts are unchanged (the Repair-U2ad open decision stays).
- `generator.sourceDirty` is true in the v4 manifest (sources not committed at generation).
- Done: PASS with L1-L4, fixed in Repair-U2ae2.
