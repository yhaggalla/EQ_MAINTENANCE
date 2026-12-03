# Repair-U2aa · 4 December 2026

Lane B (model change). Builder: Claude Code subagent eq-build-opus-high (claude-opus-5-5, effort high, per the agent definition). Decisions D-511..D-513. Run prompt: [Repair-U2aa-3d-label-catenary-20261204](../../runs/Repair-U2aa-3d-label-catenary-20261204.md). Orchestrator checked the screenshots and saved this report from the builder's final message. **U2 NOT APPROVED.**

## Changes
- **U2-C60 (D-511):** no "Technical" word on 3D labels of hidden parts (QC and RTG). `viewerCore.ts` no longer adds the hidden-in-mode badge; only explicit badges (c.badge), the Overdue / Due soon flag and the work count remain. Kept: dashed border, tooltip "... (inside; opens in Technical mode)", click opens Technical with the part selected. Flagged (coloured) labels of hidden parts are now dashed too on the equipment page (their solid 2 px border hid the cue; `equipment-dashboard.css`). Admin legend: "Dashed label border: inside the crane, opens in Technical mode".
- **U2-C61 (D-512):** rear (landside) catenary trolley moved seaside. `catenaryLandsideX` 1300 -> **4500 mm** (+3.2 m), estimated, source: the user's instruction of 4 Dec 2026, value chosen from the model geometry. Wheels, bearings, sheaves 7-8, catenary rope runs (D-214 tangents / arcs) and labels follow the one parameter. No node or position key added, removed or renamed.
- **D-513:** scene version 3 brought into the app as D-475 did: the demo seed (`DemoSeeder.Scenes.cs`) registers and promotes QC v1, v2 and v3; new demo QC bindings use v3; a QC already bound to v1 or v2 keeps its active binding and history. No migration.

## Chosen value and clearances (X from the waterside rail, + toward the sea)
| | Before (v2) | After (v3) |
|---|---|---|
| Rear catenary trolley set | X 0.53 .. 2.08 m | X 3.73 .. 5.28 m |

After: walkway crossing stair foot X 2.27 m -> 1.45 m gap (before, the trolley sat under the stair); portal-top platform seaside edge X 0.20 m -> 3.5 m; waterside upper portal beam seaside face X -1.33 m -> 5.06 m.

## Model revision and diff
- QC draft revision 22 = scene version 3, `artifacts/models/cict-j526a-sts-scene/3/`; GLB SHA-256 f2dbba90...911d, 4,197,124 bytes; v1/v2 untouched. Two generations gave a byte-identical GLB.
- Validation 26/26; 96,352 triangles; 249 / 350 draw calls. Floating parts: 0 islands.
- `model_diff.mjs` (new `--base-file`) v2 -> v3: 0 added, 0 removed, 0 identity changes; 11 changed (bounds only): `trolley.catenary.landside`, `trolley.catenary-rear.wheel.1-4`, `trolley.catenary-rear.bearing.1-4`, `reeving.catenary-sheave.7-8`; decals unchanged.
- Mesh diff (`tools/repair-u2aa/mesh-diff.mjs`, 456 nodes each): only those 11 plus `trolley.catenary-rope.set.main` changed. Clash check (`tools/repair-u2aa/catenary-clash.mjs`): no new interpenetration.

## Checks (task LocalDB `EqU2aaU1`, created and deleted; outputs under `tmp/u2aa/`)
- `dotnet build` 0 warnings / 0 errors.
- .NET full run, `EQ_REQUIRE_SQL=1`: 463 total, 462 passed, 1 opt-in skip, 0 failed. `LegacyDemoSeedTests` 5/5 (prebinds QC01 to v1 and QC02 to v2, other QCs get v3).
- Web vitest (serial) 278/278 in 24 files (1 new test); typecheck, lint, build pass.
- `tools/p11/equipment-layout.mjs`: exit 0, 28 PASS, incl. 34 hidden-part labels in Overall without the word and dashed, click opens Technical, QC01 on v3.

## Screenshots (1440 px, `screens/`)
- `qc-overall-hidden-label-no-technical-1440.png` (QC01 Overall, hidden-part labels without the word)
- `catenary-side-before-1440.png`, `catenary-side-after-1440.png` (side view from the SAGT side, landside left, rear set in blue)
- `catenary-top-before-1440.png`, `catenary-top-after-1440.png` (plan view)

Other evidence: `checks.txt`, `clearance-v2-v3.txt`, `model-revision-diff.json`, `mesh-diff-v2-v3.json`, `floating-v3.json`, `equipment-layout.log`.

## Preview steps for the user
1. Restart the local preview from the new build; the label change applies to every QC and RTG.
2. An existing preview keeps its QC binding (v1 or v2) until switched. To switch QC01 to v3 (as Repair-U2w step 2): Admin CLI `register-scene-version` then `promote-scene-assets`, both with `--dir artifacts/models/cict-j526a-sts-scene/3` and the authorised disposable target; then Admin > Equipment > 3D model binding: validate **v3 (rev 22)** and activate only a clean draft. Re-running `seed-demo` does not switch an active binding.
3. QC01 Overall / Key parts: hidden-part labels show the name (and flag) with a dashed border; clicking opens Technical.
4. Side view at the boom hinge: the rear catenary trolley sits about 1.5 m seaside of the walkway crossing stair.

## Open items
- Existing, unchanged: all girder rope runs and the trolley rails pass through the waterside upper portal beam (modelled as one solid box across the girder height); true in v2 as well. A separate model item if wanted.
- The optional Repair-U2w screen check (`equipment-layout.mjs` with `EQ_U2W_SCREEN_DIR`) now fails at its first step because QC01 has 99 flagged parts with the 03_12 data and not all tags can be placed; not part of the pass above; its expectations need updating to the current data.
- `generator.sourceDirty` is true in the v3 manifest (generated before commit, as earlier revisions).
