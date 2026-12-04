# CICT-J526A-STS scene source (model version 4, draft revision 24)

Editable source of the QC model for the ZPMC J526A drawing family ("Sri Lanka CICT 12 STS Cranes"). Prepared in P03. The template is **not assigned to any equipment**: an EQ Maintenance Admin associates a verified model with each real QC (DATA_CONTRACT s10.5).

| File | Purpose |
| --- | --- |
| `params.json` | Every dimension used by the model, in millimetres, each with its kind (measured / drawing-derived / estimated / approximate-location), source sheet and note |
| `build.mjs` | Scene definition: assemblies, semantic node keys, classification, containers, hotspots, instanced positions and provenance. Edit this to change geometry |
| `backreach.mjs`, `fitted-components.mjs`, `reference-components.mjs` | Back-reach TLS layout (C71), fitted-part corrections (C72) and the generated workbook part list (C70; do not edit, placement fixes go in `build.mjs` / `fitted-components.mjs`) |
| `list-components.mjs` | Repair-U2ae (U2-C64): the 130 QC workbook-list parts of the 03_12 list without an own v3 part (row, exact `list.*` key, path, sub code, confidence, sources; primitive instances drawn by `drawListParts`, carved-out parts drawn in `build.mjs` / `cabin.mjs`) |
| `textures/` | Embedded decal artwork: CICT logo and the U1-C76 portal markings (`tools/u1/make_portal_markings.py`) |
| `cabin.mjs` | U1-C74 cabin shell, suspension, access, seat, controls and instrument geometry from J526A3100; detailed profiles/instrument layouts remain simplified |
| `../../../../tools/model-generator/` | Generic pipeline (kit, scene builder, exporter, validator); three.js pinned at 0.186.1 with a lockfile |

## Current local model

Draft v1 revision **15** is the current QC asset in [artifacts/models](../../../../artifacts/models/cict-j526a-sts-scene/1/manifest.json) (U1-C76 / D-226: reference review against the as-built drawings and photos, plus a floating-part sweep; U1-C77 / D-227: boom latch, house wall, upper beams, ZPMC plate). Edit `params.json` for the corrected dimensions, `build.mjs` for the house datum (`HDZ`), cable reel, A-frame stair, walkway crossings, haunches, portal markings decal and the seated workbook parts (`seat` table), `cabin.mjs` for the cabin and `fitted-components.mjs` for the reel accessories. The trolley and cabin still display at outreach.

Run the generator and validation below from the repo root, then `node tools/u1/find_floating_parts.mjs --out docs/evidence/U1/qc-reference-review/floating-after-rev14.json` and `node tools/u1/check_reference_c77.mjs` (needs the saved revision 14 in `tmp/qc-rev14-final`). Revision 18 (U1-C82) swaps headblock sheaves 02 / 04. Revision 17 (U1-C81, 20 November 2026) follows the user's adjusted tab numbering. Revision 16 (U1-C80, 20 November 2026) applies the location tabs of the user's QC component list in `fitted-components.mjs` and uses 235 of the 350 draw calls (floating parts: `docs/evidence/U1/qc-list-c80/floating-after-rev16.json`). Revision 15 used 237. See the [evidence](../../../../docs/evidence/U1/qc-reference-review/REPORT.md) and [handover](../../../../docs/HANDOVER.md). U1 remains unapproved.

## Coordinate system

Metres, Y up. +X along the boom toward the water; Z along the rails. Origin on the top of the **waterside** rail at the crane's transverse centreline, so the landside rail is at X = -30. Side `a` = +Z (right-hand side when standing landside and looking at the water), side `b` = -Z. `ws` = waterside, `ls` = landside.

## Build, validate and inspect

Requires Node.js 22.12 or later (P03 used 24.15.0) and the generator dependencies (`npm ci` in `tools/model-generator`, which installs three 0.186.1 from the lockfile).

```powershell
cd F:\CODEX\EQ_MAINTENANCE\tools\model-generator
npm ci                                   # once; installs three 0.186.1 exactly
cd F:\CODEX\EQ_MAINTENANCE
node tools/model-generator/generate.mjs  # -> artifacts/models/cict-j526a-sts-scene/<params.json version>/ (now 4)
node tools/model-generator/validate.mjs --dir artifacts/models/cict-j526a-sts-scene/4
node tools/p03/check_bindings.mjs        # binding rules B1-B8 with synthetic equipment, reorder and version-2 simulation
```

Outputs in `artifacts/models/cict-j526a-sts-scene/4/`: `scene.glb` (binary glTF 2.0, no external URIs, `EXT_mesh_gpu_instancing` for the 32 gantry wheels and 16 gantry drives), `manifest.json` (nodes, classification, provenance, bounds, instanceMaps, counters, budgets), `provenance.md` (dimension/provenance table and landmark check), `landmarks.json`, `checksums.json` (source and output SHA-256).

## Revision 24 = scene version 4 (Repair-U2ae2, 5 December 2026)

Focused review fixes L2 / L3 of Repair-U2ae (`docs/evidence/Repair-U2ae/review-20261205.md`, D-546..D-548). Still scene **version 4** (not yet registered); no key added, removed or renamed (553 nodes).
- **Rail head (D-546):** `trolleyRailTopAboveGirderUnderside` 630 (drawing-derived): J526A0100 Z1-Z1 / Y1-Y1 rail support beam 537 above the box underside + J526A0104 pad 8 + A75 rail 85. Revision 23 used the 555 seat. Everything that rides on the rail is 75 higher (158 nodes). The cab hangs from the trolley: its floor is built from the rail (`cabFloorBelowTrolleyRail` 3285, J526A0200) = 47.845, the J526A5100 third elevator landing (`cabinFloorElevation` 47845 measured; +45, 19 nodes); the hanger frame stays 505 under the rail. Generator checks: rail - cab floor 3285, cab floor = landing. The tail platform deck rests on bearers on the box tops, clear of the rear catenary trolley.
- **Rope runs (D-547):** hold-down idlers (`ropeHoldDownIdlerDia` 160, J526A2100 Detail IV) under the backstay-foot cross member and the landside upper portal beam keep the hoist and trolley rope runs under the members on the girder and boom tops; main hoist drum runs in the lanes `hoistRopeDrumRunLaneZ` (2040 / 2240) past the rear catenary trolley into the tail sheave planes; rope openings in the machinery-house end walls and floor, the girder-tail end frame, the tail cross beam, the apex deck and the boom Z3 member. Check: `node tmp/u2ae-review/ropes.mjs artifacts/models/cict-j526a-sts-scene/4` (the reviewer's tool, run from `tmp/u2ae-review/`): 0 rope crossings of structure (revision 23: 12 pairs).
- **Proximity switches (D-548):** `trolley.limit.proximity-switches.1/.2` on the rail support beam beside the rail.
- Checks: validation 26/26, floating parts 0, checksums 19/19, 302 draw calls (Overall 210, Technical 299), 101,572 triangles; `model_diff.mjs` against revision 23: 0 added, 0 removed, 191 changed, 0 identity changes; travel sweeps 0 / 0 / 0 / 0 clashes. Evidence `docs/evidence/Repair-U2ae/u2ae2-*`, captures `tools/repair-u2ae/capture-v4.mjs` (`u2ae2-*` shots).

## Revision 23 = scene version 4 (U2-C64 / U2-C65, Repair-U2ae, 4 December 2026)

User decisions "go with option 2" and "Accept all" (survey `docs/evidence/Repair-U2ae/SURVEY.md`, D-538..D-545).
- **Runway Option A (D-538):** the trolley rails sit on the inner bottom brackets of the girder / boom boxes (J526A0100 Z1-Z1, J526A0104): `trolleyRailTopAboveGirderUnderside` 555 -> rail top 51.055 (v3 52.42 on the box tops). The boxes stand outboard, the cross members, both upper portal beams and the machinery-house frame stand on the box tops; the trolley, catenary trolleys, rope runs and the tail / tip rope equipment moved down 1.365 (`DY_RUNWAY`); cab, headblock and spreader unchanged. Cross-checked against J526A0200 (cab floor + 3285; 45.0 lift with the 3427 headblock upper limit). New landmark checks in `tools/model-generator/generate.mjs`.
- **Travel (D-539, D-540):** `catenaryRearTravel` -57.8 .. +2.2 and `catenaryFrontTravel` +14.0 .. +74.0 (J526A2200); the boom-tip reeving follows the runway datum `RWY` and sits seaside of the front limit. Sweep: `node tools/repair-u2ae/sweep-travel.mjs artifacts/models/cict-j526a-sts-scene/4 <main|main-upper|cat-rear|cat-front> <dMin> <dMax> [shift] [out.json]` (offsets -120..0 / -120..0 shift 0.538 / -62.3..0 / -59.9..0.1): 0 clashes each (v3: 44 / 44 / 29 / 13).
- **Back reach (D-541):** festoon and cab service platform on the gate-house side, boarding dock trimmed (`cabDockGapZ`), busbar connection box outboard (`busbarCabConnectionOutboard`), buffer limit-switch labels follow their Z.
- **List parts (D-542, D-543):** 130 `list.*` position nodes (95 primitives in 13 instanced `list.<container>.<shape>.instanced` carriers, Technical mode; 35 carved out of existing geometry, 23 also in Overall). 30 further rows bind to existing nodes through the app alias list `assets/reference/qc-model-part-aliases.json`. Classifications changed: `reeving.sheave.trolley-tail` 022, `reeving.catenary-tension.cylinder.1/2` 021, `gantry.buffer.limit-switches.1` 041 (moved to the LS-B rail end).
- Checks: validation 26/26, floating parts 0, 300 draw calls (Overall 208, Technical 297), 100,372 triangles, 553 nodes. `node tools/u1/model_diff.mjs --base-file artifacts/models/cict-j526a-sts-scene/3/manifest.json --manifest artifacts/models/cict-j526a-sts-scene/4/manifest.json`: 130 added, 0 removed, 190 changed, 4 identity changes; mesh diff `tools/repair-u2aa/mesh-diff.mjs`. Captures `tools/repair-u2ae/capture-v4.mjs`. Versions 1-3 stay immutable for active bindings; new demo QC bindings move to version 4 after the workbook import. Evidence `docs/evidence/Repair-U2ae/`.

## Revision 22 = scene version 3 (U2-C61, 4 December 2026)

`catenaryLandsideX` 1300 -> 4500 mm on the user's instruction of 4 Dec 2026 (estimated display pose): the rear (landside) catenary trolley now sits seaside of the walkway crossing stair at the boom hinge (trolley X 3.73-5.28 m; stair foot 2.27 m; portal-top platform edge 0.20 m; waterside upper portal beam seaside face -1.33 m). Wheels, bearings, sheaves 7 / 8 and the catenary rope runs follow the parameter. `node tools/u1/model_diff.mjs --base-file artifacts/models/cict-j526a-sts-scene/2/manifest.json --manifest artifacts/models/cict-j526a-sts-scene/3/manifest.json`: 0 added, 0 removed, 11 changed (bounds of the rear catenary set), 0 identity changes; `tools/repair-u2aa/mesh-diff.mjs` shows only those meshes / instances and the catenary rope set changed. Validation 26/26, floating parts 0. Clearances and clash check: `tools/repair-u2aa/catenary-clash.mjs`, `geometry-near.mjs`, captures `capture-catenary.mjs`. Versions 1 and 2 stay immutable for active bindings; new demo QC bindings use version 3. Evidence `docs/evidence/Repair-U2aa/`.

## Revision 21 of draft v2 (U2-C53, 3 December 2026)

Added `container.machinery-house.logo-cict-sagt` to the SAGT (+Z) end wall, using the gate-house artwork, size, height and seaside offset. The quad faces +Z, with the artwork reading normally from outside. Placement is estimated per the user's instruction, not confirmed from photography. Both decals are Overall-only and are not maintenance positions. Version 1 (revision 20) stays immutable for active bindings; new demo QC bindings use version 2. Existing bindings change only through explicit Admin validation and activation.

## Determinism

The GLB and the manifest are byte-identical for the same inputs, generator files, three version and Git commit (checked in P03 by generating twice into separate folders). The manifest records `generator.sourceCommit` and `sourceDirty`, so a regeneration after a commit changes only those manifest fields; `scene.glb` does not depend on Git state. Nothing reads the clock or random numbers. A different three.js exporter version may change GLB bytes without changing geometry; pin and record it.

## Identity rules (do not break)

- One maintenance position = one glTF node named by its semantic key, with `extras.nodeKey` equal to the key. Instanced positions are resolved only through `instanceMaps` (carrier node name + ordered key list).
- A key that has been bound to an active position must keep its meaning in later versions. Renaming or splitting a node requires an explicit Admin mapping; history is never moved by label, order or index (`tools/p03/check_bindings.mjs` demonstrates the refusal).
- Containers (`container.*`) are spatial groups only and carry no classification. Decorative context (rails, quay) carries none either.
- Hotspots mark a submechanism whose exact geometry or location is not established and bind to the sub instance, never to a position; they are labelled approximate. Since revision 3 each is drawn as a simple part that looks like the component (`manifest.nodes[].hotspot.representation = 'simplified-part'`); internal ones stay technical-mode only, external ones (floodlights, spreader corners, wheel brakes, cab A/C, tail hydraulic units) show in both modes.

## Changing the model

1. Change or add a parameter in `params.json` with its source and kind; never type an unexplained number into `build.mjs` without declaring it in the node provenance.
2. Change `build.mjs`; keep keys stable.
3. Run generate, validate and check_bindings; review `provenance.md` and the aligned comparison images (`node tools/p03/capture.mjs` then `python -I -X utf8 tools/p03/compose_comparisons.py`, with the prototype server running).
4. A changed GLB is a new model version once any equipment binding is active (immutable versions, DATA_CONTRACT s10.1).

## Revision 2 of draft v1 (U1 repair, 22 October 2026)

The draft was revised in place (manifest `revision: 2`) because no equipment binding is active (rule 4 above applies once a binding is active). No key was removed or renamed and no kind, classification or instancing changed; 12 nodes were added and two hotspots (111 skew system, 022 trolley tension) moved to the new `container.back-reach` at the girder tail. Report: `docs/evidence/U1/repair/model-revision-diff.json` (`node tools/u1/model_diff.mjs`). Count parameters (`unit: "count"`) are read with `N()` in `build.mjs`. The CICT logo texture is embedded by `generate.mjs` (see `textures/README.md`); decals are listed in `manifest.decals`, are not maintenance identities, and pick as their container.

## Revision 3 of draft v1 (U1 round 2, 22 October 2026)

Revised in place again (manifest `revision: 3`; no equipment binding is active). No key added, removed or renamed; kinds, classification and instancing unchanged (`node tools/u1/model_diff.mjs --out docs/evidence/U1/repair-r2/model-revision-diff.json`: 0 added, 0 removed, 0 identity changes). Geometry corrections from J526A0200, J526A2000 (Detail I), J526A2300, J526A5000 and J526A5100: load cells at the boom-tip rope-end anchors (U1-C12), girder-tail upper and lower platforms with stairs (U1-C13), apex platform, guide sheaves, fall-sheave groups and two boom sheave blocks (U1-C14), floodlight fittings under the girder and boom (U1-C15), elevator outboard of landside leg B with landings and every location ball replaced by a simplified part (U1-C16). `SceneBuilder.hotspot(key, o, build)` takes an optional builder for that part. New parameters are marked "U1 round 2" in `params.json`; the stair-tower flight count per segment was recounted (1 / 4 / 10 / 2). Draw calls (all modes) 194 of the 200 budget.

## Revision 4 of draft v1 (U1 round 3, 22 October 2026)

Revised in place (manifest `revision: 4`; no equipment binding is active). `node tools/u1/model_diff.mjs --out docs/evidence/U1/repair-r3/model-revision-diff.json` against revision 3: **2 added** (`trolley.sheave.equalizer` 021, `trolley.spreader-cable-reel` 014), **4 removed** (`trolley.wheel.{ls-a,ls-b,ws-a,ws-b}.2`: J526A0200 p2 lists 4 trolley wheels, not 8; no history referenced them; D-84), 0 identity changes of the kept nodes. Trolley rebuilt from J526A0200 (side view, plan, C-C, D-D, E-E, p2 subsidiary list) and J526A2100 (U1-C17): open frame, 4 wheels dia 630 at 2370 / 2070, four sheave shafts at 900 either side with two dia 1000 sheaves each (sets A/B = rope sides), trolley-rope equalizer sheaves at the 2560 / 2260 rope lines, buffers, spreader cable reel, and the main hoist / trolley rope paths over them. Headblock re-read from J526A1200 and spreader remodelled (U1-C18; STS45 drawing still not supplied, U-10). New parameters are marked "U1 round 3" in `params.json`. Material colour factors are rounded to 6 decimals in the GLB so Windows and Linux builds give the same bytes (D-88). Draw calls (all modes) 196 of the 200 budget.


## Revision 5 of draft v1 (U1 round 6, 23 October 2026)

Revised in place (manifest `revision: 5`; no equipment binding is active). `node tools/u1/model_diff.mjs --out docs/evidence/U1/repair-r6/model-revision-diff.json` against revision 4: 0 added, 0 removed, 2 changed (`hoist.loadcell.main`, `reeving.sheave.boom-tip`: bounds and label), 0 identity changes. U1-C25 (user answer to U-23, "load cell is connected in boom tip horizontal cable"): the 013 hotspot is now four in-line load cells (tension links with clevis ends) in the horizontal main hoist ropes between the trolley sheave tops and the boom-tip sheaves, at the estimated `loadCellInlineFromTip` (2600 mm, new in `params.json`), with one junction box per rope side and a signal cable to the boom deck; the points are computed from the same rope-run expressions as `hoist.rope.set.main`, whose geometry is unchanged. The J526A2000 Detail I rope-end anchors (cheek plates, anchor pin, rope clamp body) moved from the load-cell hotspot into `reeving.sheave.boom-tip`. `RT2` is now declared with the trolley constants (used by both). Draw calls (all modes) 196 of the 200 budget; GLB byte-identical on a second generation into a separate folder.

## Revision 6 of draft v1 (U1 round 7, 23 October 2026)

Revised in place (manifest `revision: 6`; no equipment binding is active). `node tools/u1/model_diff.mjs --out docs/evidence/U1/repair-r7/model-revision-diff.json` against revision 5: 0 added, 0 removed, 1 changed (`hoist.loadcell.main`: bounds, label, hotspot point), 0 identity changes. U1-C27 (user reference image of the place, the boom tip end; closes U-36): the 013 hotspot is now in-line load cells (tension links with clevis ends) on the horizontal cross-over of the main hoist ropes at the very end of the boom (boom end - 0.3 m, 0.6 m above the boom top, the expressions of the cross-over in `hoist.rope.set.main`, whose geometry is unchanged), two per rope side at the estimated `loadCellCrossoverZ` (2100 / 1420 mm, new in `params.json`; `loadCellInlineFromTip` removed), with one junction box per side and a signal cable to the boom deck; technical mode, "Location approximate". Draw calls (all modes) 196 of the 200 budget; GLB byte-identical on a second generation into a separate folder.

## Revision 7 of draft v1 (U1-C65, 29 October 2026)

Revised in place (manifest `revision: 7`; no equipment binding is active). `node tools/u1/model_diff.mjs --out docs/evidence/U1/qc-technical-c65/model-revision-diff.json` against revision 6: 10 added, 0 removed, 11 changed, 0 identity changes. New container `container.trolley-runway` (trolley rails and catenary trolleys) with `trolley.rail.girder`, `trolley.rail.boom`, `trolley.rail.hinge-joint` (J526A0104: A75 rails, ZGD190 pads, clip pairs at 600, hinge-joint short rails, end stops), `trolley.catenary.landside` / `.waterside`, `reeving.sheave.catenary-boom-tip` and `trolley.catenary-rope.set.main` (J526A2200 set); `trolley.catenary.tensioner` in `container.back-reach` (J526A2203); `auxiliary.rope-reeving.machinery-house` (J526A1500, location approximate). The rail strips moved out of the girder and boom nodes. Measured values replace three estimates: `antiSnagSheaveDia` 1000 (J526A1000 B-B), `trolleyTailSheaveDia` 830 (J526A2103), `spreaderCableReelDia` 2200 (Cavotec SC-121216-ME2a). New parameters are marked "U1-C65" in `params.json`. The provisional draw-call budget is 230 by the user's decision D-213 (213 used); triangles 70154.

U1-C66 (29 October 2026, still revision 7, regenerated in place): rope paths rebuilt with tangent runs and arc wraps (`ARC`, `tanFrom`, `tanOuter` in `build.mjs`); one boom-tip hoist sheave per rope lane and one anti-snag tail sheave per hoist rope; trolley-rope tip and tail sheaves level with the return run; catenary trolley supports at the rope heights; catenary tensioner, house rope openings, boom-block cross-beam and forestay brackets adjusted. `model_diff.mjs` against Git HEAD (C65 + C66): 10 added, 0 removed, 21 changed, 0 identity changes. Evidence `docs/evidence/U1/rope-paths-c66/REPORT.md`.

## Revision 9 of draft v1 (U1-C71, 5 November 2026)

Back-reach TLS correction from J526A1000: four pendulum levers, near-horizontal cylinders in the normal pose, and four sheaves in transverse pairs. `backreach.mjs` reads the new `tls*` parameters; `build.mjs` overrides the corresponding C70 reference proxies at generation time. Cylinder/sensor positions and the power-pack motor/coupling follow the corrected geometry. Original rope runs are spliced at X=-54 m to preserve geometry outside the back reach. 410 stable semantic keys, no classification/parent/kind changes; only back-reach render carriers are remapped. Exact mounting elevation, fork profiles and power-pack location remain estimated. Report: `docs/evidence/U1/backreach-c71/REPORT.md`. Scope check: `node tools/u1/check_backreach_c71.mjs <baseline-dir>`; browser captures/picking: `node tools/u1/capture_backreach_c71.mjs`. U1 remains NOT APPROVED.

## Revision 10 of draft v1 (U1-C72, 6 November 2026)

`fitted-components.mjs` replaces duplicate workbook proxies with individually keyed physical trolley/headblock sheaves, gantry buffers and the spreader cable, then corrects accessory datums and area parents. `build.mjs` retains shafts/frames and adds drawing-derived trip-wire brackets and approximate gantry mounts. Optional interchangeable attachments remain registered but have `modes: []` in this assembled-crane configuration; the viewer explains their absence. All 410 semantic keys retained. C71 back-reach geometry/records and all four rope meshes are unchanged. 228/230 draw calls; 90,130 triangles. Source and fit qualifications, checks and captures: `docs/evidence/U1/floating-parts-c72/REPORT.md`. Baseline regression: `node tools/u1/check_floating_c72.mjs tmp/floating-c72-before`. U1 NOT APPROVED.

## Revision 11 of draft v1 (U1-C73, 9 November 2026)

User-confirmed arrangement: busbar under the boom and power/communication slipring connection attached to the cabin. `build.mjs` replaces the generic rear-girder festoon sample, retaining `trolley.cable-system.main` (023) in `container.trolley-runway`. Six new placement parameters are explicitly estimated; dimensions and conductor count are not verified installation facts. All other geometry remains byte-identical. Model/binding/scope/browser checks: 44/44 PASS; 228/230 draw calls. Evidence `docs/evidence/U1/busbar-c73/REPORT.md`. U1 NOT APPROVED.

## Revision 14 of draft v1 (U1-C76, 12 November 2026)

Reference review (`docs/evidence/U1/qc-reference-review/REPORT.md`). Machinery house centred from J526A3000 (`machineryHouseCentreZ` -100; main hoist on the crane centreline; other house Z values moved -850 through the parameters and `HDZ`); roof rise 450; `trolleyParkFromLandsideRail` 7250 and `cabinHomeRearX` -28250 from J526A00; gantry cable reel dia 5600 in the 1225 plane from J526A4000; A-frame stair flights along the rails; walkway crossings over the portal upper beams; portal and sill haunches; `container.portal.markings` decal and the blank `container.portal.crane-number` decal (`extras.decalRole = 'crane-number'`) that the viewer fills with the selected crane's number; three embedded textures. Overall-height landmark measured on the A-frame head. Floating-part sweep: `tools/u1/find_floating_parts.mjs` reports every piece of geometry that touches nothing connected to the structure; 33 in revision 13, 0 in revision 14 (brake lever arms, buffer brackets, service-crane crab beam, apex latch frame and sheave bracket, portal-top rail posts, and 20 workbook parts seated on their assembly through the `seat` table in `build.mjs`). 410 keys retained; `node tools/u1/model_diff.mjs`: 0 added, 0 removed, 0 identity changes. Draw-call budget 350 by the user's decision (232 used); 95 490 triangles. Run the finder after any geometry change: a new part must touch its assembly.

## Revision 18 of draft v1 (U1-C82, 20 November 2026)

Headblock sheaves 02 and 04 swapped on the user's instruction (01 land GH, 02 sea GH, 03 sea SAGT, 04 land SAGT). `model_diff.mjs`: 0 added, 0 removed, 2 changed. Validation 26/26, floating parts 0. Report `docs/evidence/U1/qc-list-c82/REPORT.md`.

## Revision 17 of draft v1 (U1-C81, 20 November 2026)

Revised in place (no binding active). `model_diff.mjs --out docs/evidence/U1/qc-list-c81/model-revision-diff.json`: 0 added, 0 removed, 25 changed, 0 identity changes. The user's adjusted location tabs: trolley wheel bearings, trolley sheaves 1-4 and catenary wheels / bearings run round the trolley (1 land GH, 2 sea GH, 3 sea SAGT, 4 land SAGT; the bearing / catenary parts return to their C70 positions); trolley main hoist sheaves one pair per corner in the same order, (i) on the gate house side of its pair. Headblock unchanged. Validation 26/26, floating parts 0, 235 draw calls. Report `docs/evidence/U1/qc-list-c81/REPORT.md`.

## Revision 16 of draft v1 (U1-C80, 20 November 2026)

Revised in place (no binding active). `model_diff.mjs --out docs/evidence/U1/qc-list-c80/model-revision-diff.json`: 0 added, 0 removed; the four trolley sheaves moved to `container.trolley`, and instance order changed inside the back-reach, boom and trolley reference carriers (keys unchanged). From the user's location tabs: trolley main hoist sheaves 01/04 at the gate house end and 02/03 at the SAGT end; headblock sheaves 01 land GH, 02 land SAGT, 03 sea SAGT, 04 sea GH; trolley sheaves 1-4 on the trolley corners; trolley wheel bearings and catenary wheels / bearings in the trolley pattern (1 land GH, 2 land SAGT, 3 sea GH, 4 sea SAGT); tension stroke switches 3-4 seated on their cylinders. Validation 26/26, bindings 11/11, floating parts 0, 235 draw calls. Report `docs/evidence/U1/qc-list-c80/REPORT.md`.

## Revision 15 of draft v1 (U1-C77, 12 November 2026)

Boom stowage device from J526A62 as the new key `boom.latch.frame` (hooks 5750 apart, 2700 from the A-frame centre, 850 above the latch platform, lever 1900 / 1300); `boomLatchPlatformElevation` 62200 is scaled from J526A00 and estimated. `machineryHouseSeasideWallX` -31865 (drawing-derived); absolute X values in the house follow it through the parameters and `HDX` in `build.mjs`. `portalUpperBeamWidth` 1330 and `portalUpperBeamDepthLandside` 3350 from J526A010100. `container.portal.zpmc-plate` decal with `textures/zpmc-plate.png`, made from `documents/zpmc flag.jpg` by `tools/u1/make_portal_markings.py`; four embedded textures. 411 keys: 410 kept, 1 added. 237 of 350 draw calls; 96 102 triangles.
