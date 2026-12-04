# Repair-U2ad: Admin scene re-binding carries over reviewed decisions (Lane B)

Runner: Claude subagent `eq-build-opus-high` (claude-opus-5-5, high). Brief: [docs/runs/Repair-U2ad-scene-rebind-carryover-20261204.md](../../runs/Repair-U2ad-scene-rebind-carryover-20261204.md). Saved by the orchestrator from the builder's final report.

## Trigger
User preview, 4 Dec 2026: QC01 "Validate against cict-j526a-sts-scene v3 (rev 22)" gave "181 exact-key matches, 19 hotspots, 160 unaccounted, 0 errors" (workbook-list positions `list.*`). The web button sends no `mappings` / `noVisual`, so a QC/RTG with a workbook list could not move to a new scene version from the Admin UI.

## Files changed
- `src/Cict.EqMaintenance.Infrastructure/Admin/SceneBindingAdmin.cs`: `ValidateAsync` defaults, `WorkbookNoVisualNote` constant, additive report and audit fields; the previous active binding is read once and reused for B6 (B6 unchanged).
- `src/eq-web/src/admin/types.ts`: optional `BindingReport` fields `defaultsApplied`, `carriedMappings`, `carriedNoVisual`, `workbookNoVisual`.
- `src/eq-web/src/admin/EquipmentPages.tsx`: "Latest:" line adds "N carried mappings, N carried without visual, N workbook parts without own model part" only when `defaultsApplied`.
- New `tests/Cict.EqMaintenance.Api.IntegrationTests/RepairU2ad/SceneRebindCarryOverTests.cs`.
- Not changed: seeder, `QcPartImporter`, `SceneAssets.cs`, `FleetRead.cs`, viewer, migrations/schema/auth/Portal/`documents/`.

## Behaviour
Defaults apply only when `mappings` and `noVisual` are both absent or empty (the web button). An explicit request is unchanged; the request shape is unchanged.
1. Explicit mappings / noVisual (empty here).
2. Carried mappings: each `adminMapping` entry of the current active binding (any version) is re-bound to the same node with its note when the node exists in the target version and is free (B5) and, for a position, the position is active, the node is a position node and the sub code matches (B4); for a hotspot, the instance is active and the node is a hotspot of that sub code. A failing entry is skipped without an error.
3. Default noVisual for an active position not yet accounted for that the exact-key pass would not bind: keep the previous noVisual note if any (`carriedNoVisual`); else, for a workbook-list part (stored link `ComponentWorkbookRow != null` and `ComponentSubAssemblyId != null`, as `QcPartImporter` keys on, D-496 / D-500), note "Workbook list part without its own model part; shown at its Sub Assembly anchor" (`workbookNoVisual`).
4. Exact-key proposals, hotspots, unaccounted check, errors and B6 orphans as before; other unaccounted positions still give `ok = false`.

Report adds `defaultsApplied`, `defaultsFromBindingId`, `carriedMappings`, `carriedNoVisual`, `workbookNoVisual`; the `scene.binding.validate` audit adds `defaults` and the three counts.

Interpretations: the workbook default also applies to a first binding (nothing carried); an exact-key node with the position's own key wins over an earlier noVisual note (as in the seeder).

Seeder left alone (it defaults every keyless position and does not pre-check B4/B5); its empty-list call now goes through the defaults path with no previous binding and no workbook rows, so the result is identical; seeder tests pass.

3D: no change needed. noVisual positions are listed only in `noVisualPositionIds`; `FleetRead.HierarchyAsync` gives them `nodeKey` null / `visual` "unbound" as today; `workbookScene.ts` places register items at `anchorKey`, else bound node, else the Sub Assembly anchor.

## Tests
Task LocalDB `EqU2adT1` (created, then stopped and deleted); separate build output `tmp/u2ad/artifacts`; logs in `tmp/u2ad/`. The user's preview database, storage and processes were not touched.
1. `EQ_LOCALDB_INSTANCE=EqU2adT1 EQ_REQUIRE_SQL=1 dotnet test tests/Cict.EqMaintenance.Api.IntegrationTests/Cict.EqMaintenance.Api.IntegrationTests.csproj --artifacts-path F:/CODEX/EQ_MAINTENANCE/tmp/u2ad/artifacts --filter "FullyQualifiedName~RepairU2ad"`: first run failed on a test assumption (the short rail's own key is the hinge-joint node; test fixed, not code); second run 1/1 passed.
2. `EQ_LOCALDB_INSTANCE=EqU2adT1 EQ_REQUIRE_SQL=1 dotnet test Cict.EqMaintenance.sln --artifacts-path F:/CODEX/EQ_MAINTENANCE/tmp/u2ad/artifacts`: 477 total, 476 passed, 0 failed, 1 opt-in skip (`LiveIssuerTokenTests.Real_issuer_tokens_against_the_0_2_1_portal_validator`).
3. `src/eq-web`: `npm run typecheck` exit 0; `npm run lint` exit 0; `npm test` 24 files, 283 passed.

New test coverage: full demo seed (QC01 on v3 before the workbook import, unbound workbook parts plus the D-503 remap, as in the user's preview); explicit noVisual body against v1 gets no defaults (`ok = false`, 0 errors); empty body v3 -> v1 `ok = true`, remap carried, 160 workbook defaults, activation succeeds; with one Admin noVisual note changed and one entry deleted, empty body v1 -> v3 `ok = true`, remap and note kept, 159 carried + 1 defaulted, no orphans/changes, each active position exactly once, hotspots unchanged; `SceneRead` nothing unbound, `noVisualPositionIds` = workbook parts, left mesh resolves to "Short rail - left side"; a non-workbook Admin position without a key stays unaccounted, activation refused 409 `binding_orphans_unresolved`, previous binding stays active; RTG01 empty body `ok = true`, activation succeeds.

## Not run
- 1440 px screenshot of the "Latest:" line (no separate stack beside the user's preview; typecheck/lint only).
- The button in the user's preview (user step).
- Independent review (focused review follows).

## Open
1. A user-added register part (D-499: no workbook row, no scene key) still stays unaccounted, and the web UI cannot send an explicit noVisual. Decision needed whether to default it too.
2. User: press the v3 validation again in the preview, then activate.

## Review-U2ad (focused, Claude eq-review-opus-high): NEEDS FIXES
- M1 Medium: a workbook part whose own key names a node with a different sub code was defaulted to noVisual, suppressing the B4 error (check weakened).
- L1 Low: a carried mapping that fails on a still-existing node is dropped without any report line.
- L2 Low: no tests for a failed carry or the M1 case.
- N1 Note: empty arrays count as "no request" (contract sentence). N2 Note: carried workbook-default notes counted as "carried". N3 Note: user-added register parts (D-499) still block a UI rebind (user decision).
- Checked correct: explicit request unchanged, carried B4/B5/B3 checks, ordering, workbook identification, non-workbook keyless parts unaccounted, activation re-check, seeder/importer unaffected, web additive, 3D placement.
- Ran: RepairU2ad 1/1; P06/P10/RepairU2f/RepairU2z2/QcPart 24/24; web typecheck. Fixes: Repair-U2ad2 (docs/runs/Repair-U2ad2-review-fixes-20261204.md).

## Repair-U2ad2 (review fixes M1, L1, L2, N2; same builder)
Brief: [docs/runs/Repair-U2ad2-review-fixes-20261204.md](../../runs/Repair-U2ad2-review-fixes-20261204.md).
- M1: the workbook default skips a part whose `SemanticKey` names a position node of the target version; the exact-key pass handles it (B4 error as before). Carrying an earlier noVisual note is unchanged.
- L1: skipped carried Admin mappings go to `carriedSkipped` ("node -> reason", up to 200) and `carriedSkippedCount` (also in the audit); with defaults, B6 `changed` lists "<node> -> (no visual)". The web "Latest:" line shows the skipped count.
- L2: new step 3b in `SceneRebindCarryOverTests` (v4 registered from v3 with two nodes reclassified): a carried remap failing B4 is skipped and reported; a failing test-setup mapping falls back to the workbook default with a "(no visual)" change line; the short rail (own key = hinge-joint node) is not defaulted and gives exactly one B4 error; activation refused, v3 binding stays active. "Node missing from target" not tested (a manifest-only key rename makes a draft version, P10).
- N2: a carried note equal to the workbook default note counts under `workbookNoVisual`.

Tests (clean HEAD copy `tmp/u2ad/tree` plus the four Repair-U2ad files, because the shared checkout did not build during the other session's in-progress edits to `InstallationEngine.cs` / `SparePartRegister.cs`; task LocalDB `EqU2adT2`, created and deleted): Infrastructure build 0 warnings / 0 errors; RepairU2ad 1/1; P06 AdminWorkflow + P10 Scene* + RepairU2f + RepairU2z + RepairU2ad 28/28; RepairU2y 27/27; web typecheck 0, lint 0, vitest 24 files 283/283. Full .NET suite not rerun (last: 476 passed, 1 opt-in skip). No screenshot. Open: D-499 user-added register parts (unchanged).

## Review-U2ad re-check (same reviewer): PASS
Diff-only at the orchestrator's request (the reviewer stopped and deleted its own LocalDB run `EqU2adRv2`; result not used) plus the builder's logs `tmp/u2ad/run4-6.txt` (written after the last source edit) and web typecheck / eslint exit 0. M1, L1, L2, N2 verified fixed; explicit request unchanged; activation re-check unchanged; web additive.
- Low (fixed inline by the orchestrator): a carried note equal to the server's workbook default note was kept for a part whose own key names a target position node of another sub code, hiding B4. Now that note is skipped for such a part (helper `OwnKeyNamesPositionNode`, shared with the M1 branch), so the exact-key pass binds it or reports B4; Admin-written notes are kept. Check: Infrastructure build in a clean HEAD worktree with the file, 0 warnings / 0 errors; no test added, tests not rerun.
- Notes: N-a a workbook part whose own-key node is taken by another carried mapping is unaccounted without a reason line (rare); N-b QC01 may show "1 carried mappings skipped" (D-503 swap entry for the deactivated old short rail; harmless); N-c the "(no visual)" lines are only in the stored report JSON; N1 contract sentence added (D-537); N3 D-499 user-added parts open (user decision).
