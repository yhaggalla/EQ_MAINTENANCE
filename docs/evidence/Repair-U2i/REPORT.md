# Repair-U2i — U2 viewer adjustments U2-C09..C12

26–27 November 2026 (Asia/Colombo). This is local builder evidence only.

- Run prompt: [Repair-U2i-viewer-20261126.md](../../runs/Repair-U2i-viewer-20261126.md)
- User screenshot: [Repair-U2i-user-screenshot-20261126.png](../../runs/Repair-U2i-user-screenshot-20261126.png)
- Decisions: D-408–D-411 in [DECISIONS.md](../../DECISIONS.md)
- Baseline: `fafc611` (code `9e2fadd`)

The orchestrator saved this report from the builder's final hand-back, because the builder subagent was blocked from creating this file.

## Runtime: Codex CLI, then Claude Code

The run started as Codex CLI exec (`gpt-6.2-sol`, xhigh). Codex stopped at its usage limit on 26 November 2026; the limit reset on 27 November at 02:36.

- **Left by Codex:**
  - Uncommitted edits, a check script that had not been run, and no report.
  - See the [handover note](handover-20261126-2347.md) and the log `tmp/U2i-codex.log` (gitignored).
  - Before its first edit, Codex had built the HEAD web app (`tmp/repair-u2i/before`) and the backend (`tmp/repair-u2i/backend`), and created the task LocalDB instance `EqU2iViewer`.
  - An interrupted browser run left one disposable database and its storage folder.
- **Finished by:** the Claude Code builder subagent `eq-build-opus-xhigh` (model `claude-opus-5-5`, effort xhigh), under the user's standing instruction. Codex does not resume this item.
  - Claude reviewed every Codex edit, kept what was right, corrected the rest and ran every check below.
  - The leftover database was dropped with the AdminCli `drop` guard, and its 14 MB synthetic storage folder was removed before any new run.

## What changed

### U2-C09: M House label

- **Codex draft:**
  - Kept: the `container.machinery-house` anchor for the `m-mhouse` workbook label (U1-C90 / D-244).
  - Changed: the hard-coded check became a per-model display table.
- **Final:** `areaLabelAnchor()` in `sceneIndex.ts` maps:
  - J526A `group:m-mhouse` to `container.machinery-house`;
  - RTG `main:04` to `container.bogie.right.front`. The RTG "04 Gantry" label had sat mid-span above the spreader, because the steering hydraulic pipework spans the yard.
- Label clicks, fit keys and identities are unchanged. Manifests, GLB files, checksums and bindings are unchanged.

### U2-C10: spare framing

- **Codex draft, kept:**
  - A spare line selects its part with the client-only `focus=part` parameter. This applies in the equipment panel, the spare register and job replacement lines.
  - A hidden part opens Technical.
  - An unrelated isolation is left.
- **Codex draft, changed:**
  - Codex resolved spares to the exact binding only, ignoring the workbook "At unit" anchor.
  - It also switched records-only workbook parts to the non-workbook label set.
- **Final:**
  - A spare resolves exactly like a tree selection of the same part: the binding, else the approved unit anchor, else none.
  - Leaving an isolation keeps Technical, in one URL step.
- **Defect fixed:** the "no visual binding" notice was cleared by the next re-render of the same selection. It is now recomputed on every pass.

### U2-C11: Reset

- **Codex draft, kept:**
  - Reset clears part, sub, main, group, container, area and focus.
  - It restores Key parts, the tree folds and the filter, and closes spare history.
  - It keeps the tab, Overall/Technical and RTG Flat/3D.
- **Codex draft, changed:** a non-existent `iso` URL parameter was removed.
- **Final:** `QcView.reset()` and `EquipmentPage.resetView()`.

### U2-C12: RTG ground

- **Codex draft, kept:**
  - The runtime yard slab, with its top at the lowest `gantry.tyre.*` bound.
  - `maxPolarAngle = π/2` for the RTG.
- **Codex draft, changed:**
  - The yard was moved out of the QC context's doc block.
  - The tyre lookup was limited to position nodes.
  - The yard is hidden in isolation from creation.
- **Final:**
  - The RTG stands on the yard in 3D, including from a full downward orbit, and in Flat.
  - The QC quay/sea, `rtg-workbench/` and the scene asset are unchanged.

### Viewer probe

Diagnostics were added to the read-only viewer probe: `bounds(key)`, `yard()`, `screenRect(key)` and `labelAnchors()`. They expose no record, identity or credential.

### Other labels

Every other overview label was checked on its own geometry at 1440 and 390 px, in Overall and Technical:

- QC: Trolley, M House, Gantry, Boom & Apex.
- RTG: all mechanism labels.

They keep their earlier placement.

There is one side effect. At 390 px in RTG Technical, the declutter places 10 of 14 mechanism labels (11 before). "16 Emergency mechanism" no longer fits beside the moved "04 Gantry". The tree remains the full route.

## Checks

All checks ran on isolated outputs and the task LocalDB instance `EqU2iViewer`.

| Check | Result | Evidence |
| --- | --- | --- |
| `tools/validate.ps1 -IsolatedOutput tmp/repair-u2i`, `EQ_REQUIRE_SQL=1` | **VALIDATION PASSED.** Backend: build with 0 warnings; 414 tests, 413 passed, 1 optional live-issuer skip, 0 failed. Web: typecheck, lint, **199/199** unit tests, isolated build, bundle guard. | [validation.log](validation.log) |
| New web unit tests (listed below) | Included in the 199/199 | validation.log |
| `tools/repair-u2i/verify-viewer.mjs before` (HEAD web build) | 13/13. Bugs reproduced (listed below). | [log](viewer-before.log), [json](viewer-before.json) |
| `tools/repair-u2i/verify-viewer.mjs after` (repaired build) | **97/97** | [log](viewer-after.log), [json](viewer-after.json) |
| P10 bound-QC viewer walkthrough `tools/p10/viewer-walkthrough.mjs` | **74/74**: the 72 earlier checks plus the new `AM08-SPARE-OPEN` for desktop and phone | [log](p10-viewer-walkthrough.log), [json](p10-viewer-walkthrough.json) |
| Scene walkthrough `tools/repair-u2f/verify-scenes.mjs` | **42/42** | [log](verify-scenes.log), [json](scene-walkthrough.json) |

### Validation run note

The first full validation attempt stopped at the web-test step. PowerShell `*>` redirection had turned jsdom's stderr output into a terminating error. Run through cmd redirection, validation passed in full.

### New web unit tests

- Label anchors.
- Spare framing for QC and RTG, including a workbook "At unit" part.
- The No visual notice persists. This test was shown to fail without the fix.
- Reset after a label, a pick, a container, a spare and an isolation, and with nothing selected.
- The yard flag is RTG only.

### Bugs reproduced on the HEAD build

- The M House label was 188 px from the machinery house (1440 px, Overall).
- In RTG Flat, the RTG was floating, with "04 Gantry" mid-span.

### What the 97 after-checks cover

These run for QC01 and RTG01 at 1440 and 390 px.

- **Labels:**
  - They render without page overflow.
  - Every placed overview label is anchored on its own area geometry.
  - The M House anchor is inside the projected machinery-house box, with the label 6 px from it, in Overall and Technical.
  - The RTG "04 Gantry" label is on the right front bogie.
  - The QC has no RTG yard.
- **RTG ground:** all eight RTG tyres are within 1 mm of the yard top and inside its extent:
  - in 3D, after two full-height downward orbit drags (the camera stops at the horizon);
  - in Flat.
- **Spare framing:**
  - Clicking a spare line on the equipment page selects and frames the part. The target is at the part centre, the distance is below 0.55 of home, and the line opens.
  - At 1440 px, the spare-line close view equals the mechanism-tree close view of the same part (target and position within 1 cm).
  - A No visual spare opens its record with the notice and no camera move.
- **Reset:**
  - Tested after a spare (with Selected only labels), a label click, a 3D pick, an isolated area, and in RTG Flat.
  - It clears the URL selection, highlight, isolation and breadcrumb.
  - It restores Key parts and the home camera.
  - It keeps Technical, Flat and the active tab.
- **Links:**
  - Spare-register and job replacement-line links frame the same part.
  - The job link opens Technical for the internal motor.
- **Console:** no browser console errors.

### P10 walkthrough change

The P10 walkthrough's R04 step used to click a spare line inside a workbook group to unfold it. Under U2-C10 that click now selects the part. The step now asserts the new behaviour, takes its screenshot and returns to the group with Back. Every later group assertion runs unchanged.

### Screenshots

The [screens/](screens/) folder holds:

- `before-*` and `after-*` captures for QC01 and RTG01 at 1440 and 390 px (Overall, Technical, RTG Flat);
- the spare close view, No visual, label selection and RTG low orbit;
- two P10 captures and four scene-walkthrough captures.

## Not run and limits

- **Preview and environments:**
  - Nothing was checked against the user's running Portal preview (5174/5180/5310) or `EqMaintenanceDisposable_Local`. The orchestrator refreshes the preview.
  - Checks used local SwiftShader Chrome only. There was no office PC or deployed acceptance.
  - Nothing was committed, pushed or deployed.
- **`documents/SOW_V2.md`:**
  - The Codex run added a 26 November paragraph, although there was no documents authorisation for U2-C09..C12.
  - The Claude subagent cannot write `documents/`, so the paragraph is left for the orchestrator and the user to decide.
  - `docs/SOW_V2.md` and both Word copies are unchanged, because the SOW does not describe these viewer details.
- **Existing layout issue, not changed:**
  - At 1920 px with Mechanisms expanded, the canvas extends under the side panel, so labels pinned to the canvas edge can sit under it.
  - It shows in a P10 capture and in the Repair-U2f-1 baseline.

## Cleanup

- **Databases:**
  - The walkthrough harnesses and the integration tests dropped all task databases.
  - The Codex leftover `EqMaintenanceDisposable_P11U2iViewer_20261126181546` was dropped with AdminCli `drop`, and its storage was removed.
  - LocalDB instance `EqU2iViewer` was stopped and deleted.
- **Storage and ports:**
  - No task storage folders or listening task ports remain.
  - The user preview ports 5174/5180/5310 are still listening and untouched.
- See [cleanup.log](cleanup.log).
