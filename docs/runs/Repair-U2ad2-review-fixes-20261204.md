# Repair-U2ad2: Review-U2ad fixes (M1, L1, L2, N2)

Runner: same Claude builder `eq-build-opus-high` (resumed). Date: 4 December 2026. Review: NEEDS FIXES (no High).

- **M1 (Medium):** in the workbook-default branch only, do not default a position whose `SemanticKey` names a Position-kind node in the
  target version (whatever its sub code or bound state); it falls through to the exact-key pass so B4 / exact-key behaviour is as before.
  Carrying an earlier Admin noVisual note keeps its current behaviour.
- **L1 (Low):** when defaults apply, report carried entries that were skipped (`carriedSkipped`: "node -> reason"), and add a `changed` line
  "<node> -> (no visual)" for any position that had a node in the previous binding and has none in the draft. Show the skipped count on the
  Admin "Latest:" line.
- **L2 (Low):** add test cases: a carried AdminMapping that fails B4 / its node is missing from the target (skipped, reported, no error), and
  a workbook position whose own key names a node with a different sub code (B4 error, `ok = false`). A manifest-edited version as in
  P10 `SceneViewerTests` is fine.
- **N2 (Note):** a carried noVisual note equal to `WorkbookNoVisualNote` counts under `workbookNoVisual`, not `carriedNoVisual`.

Same boundaries as Repair-U2ad (no shared records, no preview DB, no commit). Rerun the RepairU2ad tests, the scene-binding / import set
(P06.AdminWorkflowTests, P10.SceneViewerTests, RepairU2f, RepairU2z2, QcPart), web typecheck/lint/tests; full suite only if the shared code
path changed beyond SceneBindingAdmin. Report changes, test counts and updated proposed record text.
