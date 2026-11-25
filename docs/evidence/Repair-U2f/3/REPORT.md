# Repair-U2f-3 — QC and draft RTG 3D for all units (U2-C07)

25-26 November 2026 · local builder evidence only. D-388; implementation decisions D-396 to D-400. [Run prompt](../../../runs/Repair-U2f-3-qc-rtg-3d-20261125.md) · [Takeover note](handover-20261125-2345.md)

## Runtime
Started as Codex CLI exec `gpt-6.2-sol` / xhigh. Stopped by the Codex usage limit at 23:33 on 25 November during web validation; no check was recorded as final. On the user's decision ("Claude finishes now") the run was completed by the Claude Code subagent "eq-build-opus-xhigh", model claude-opus-5-5, effort xhigh (per agent definition), from the uncommitted tree. The prepared Codex resume prompt was not used. This report was saved by the orchestrator from the builder's final report (the builder could not write it).

## Implementation
- RTG source: rtg-workbench revision 2.8 `scene.glb`, `manifest.json`, `technical-specifications.json` and `checksums.json` copied byte for byte to `artifacts/models/cict-zp12-1874-rtg-provisional/1`; `rtg-workbench/` unchanged ([integrity](artifact-integrity.txt)).
- Registration (`SceneRegistrar`, `RtgModelReference`): manifest and sheet checked against the workbench checksum register; draft RTG family `CICT-ZP12-1874-RTG-PROVISIONAL` created when absent; draft status kept with a "provisional geometry" warning; 291 positions, 9 area markers, 15 containers and a 29-32 m envelope required; 89 RTG-model-scoped observations with source, page or photo and qualifier. QC height guards unchanged. Positions and hotspots must use an active, non-reserved sub definition.
- Validation (`tools/model-generator/validate.mjs`): family-neutral checks plus J526A and RTG profiles; unknown family fails. J526A gives the same 26 checks and results as `90d47ce`; RTG validated with 29 checks ([comparison](model-validation-comparison.json), [QC](qc-model.json), [RTG](rtg-model.json)).
- Eligibility: QC and RTG are scene types; B1 also requires the same equipment type; ES validation returns 422 `scene_type_unavailable`; scene read adds `sceneNotValidated`. Fleet `has3dView` and detail `scene.available` use the same rule.
- `seed-demo`: registers and promotes both scenes, reviews the RTG template (291 templates, applicability = manifest classifications, confirmed, activated with a reason), and binds QC01-QC14 and RTG01-RTG46 through the Admin services. Records-only U1 positions stay as noVisual. An earlier demo database gains the bindings once; repeat = noChange.
- Viewer: same lazy viewer and route. RTG adds Flat (orthographic front elevation, `view=flat`) and 3D in the model toolbar (WebGL only), plus a "Draft model" tag when the manifest is a draft. QC keeps U1-C89 (no Flat; quay context only for J526A). The RTG Technical tab shows the RTG observations; the RTG page keeps "Records for <code>".
- Docs: API_CONTRACT, DATA_CONTRACT B1/s10.4/s10.9, ARCHITECTURE s7, UX_SPEC, LOCAL_DEVELOPMENT, SOW V2 (docs and documents), APPROVED_REQUIREMENTS and Master control lines (authorised), TEST_REPORT, HANDOVER, IMPLEMENTATION_STATUS, DECISIONS.

## Verification
| Check | Result | Evidence |
| --- | --- | --- |
| Isolated validation, `EQ_REQUIRE_SQL=1`, EqU2f3Repair | 409 backend: 408 passed, 1 optional live-issuer skip, 0 failed; web 190/190, typecheck, lint, build, bundle guard | [log](validation.log) |
| Web re-run after the final toolbar change | 190/190, passed | [log](validation-web-final.log) |
| New tests | `RtgSceneTests` 2/2 (SQL); `rtgView.test.tsx` 4/4 | in the validation logs |
| Scene walkthrough (final build) | 42/42 | [result](scenes/scene-walkthrough.json), [screens](scenes/screens/) |
| P10 bound-QC viewer | 72/72 | [log](walkthroughs/qc-viewer.log) |
| P09 dashboards | 54/54 | [log](walkthroughs/dashboards.log) |
| Fresh seed-demo + U1 comparison | 25/25 | [result](demo/browser-checks.json), [seed](demo/seed-reports.json) |
| Accessibility audit | 20/20 | [log](walkthroughs/a11y.log) |

Binding counts: QC 14 units, 5,432 distinct position IDs, 19 area markers each; RTG 46 units, 13,386 distinct position IDs, 9 area markers each; ES 0. The 42/42 walkthrough covered previous-demo upgrade, protected access (200 with checksum ETag, 401 anonymous, 403 without Fleet view and restored), RTG part selection, Flat/3D, isolation, technical sheet, Draft tag at 1440 and 390 px, QC14 without the RTG controls, the 401/403/404/checksum/schema/context-loss fallbacks for QC14 and RTG01, RTG without WebGL, a verified RTG without a binding, and ES. Performance spot check: SwiftShader cold usable 2.9 s, 341 draw calls, 134,740 triangles; local Intel UHD 630 RTG01 1.9 s load, 64 fps ten-second orbit, 17.8 MB heap (QC14 1.3 s, 64 fps, 12.5 MB). The office-PC budget (OPS03) remains unmeasured. P09 and P10 ran on the build before the final RTG toolbar move, which does not affect their pages.

## Not run and open items
Not run: P06/P07/P07B/P08/P08B walkthroughs (unaffected), the optional P05 live-issuer test, office-PC FPS. Open: `documents/` could not be written in the takeover or orchestrator session, so PACK_MANIFEST checksums for APPROVED_REQUIREMENTS.md and the Master control file are stale, and the Codex edit changing "full RTG/ES 3D authoring" to "ES 3D authoring" in APPROVED_REQUIREMENTS should be reverted (the app integrates the drafted RTG model; it does not author RTG geometry) — left for the user. RTG geometry stays provisional. [Cleanup](cleanup.txt). U2 NOT APPROVED; P12 not started. Next: independent Claude review of Repair-U2f, then the U2 repeat.
