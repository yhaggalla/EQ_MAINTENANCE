# Re-check: Repair-U2z2 (fixes for review-claude-20261204, plus the D-503 left short-rail mesh)

4 December 2026. Reviewer: Claude subagent eq-review-opus-high (claude-opus-5-5, high), the same reviewer as the first review. Read-only. Saved by the orchestrator from the reviewer's final report, because subagents cannot write this file.

The reviewer recreated LocalDB `EqU2zRvC` for this run and deleted it at the end. Scratch files are under `tmp/u2z-review-c/`. The user's preview was not touched: not MSSQLLocalDB, its database, the Api bin/obj/wwwroot, or the preview ports. `tmp/u2z-review/`, `tmp/u2y*` and `outputs/` were not used. The tracked-file status is the same as at the start of this re-check.

**Verdict: PASS.** Every finding from the first review (M1, L1, L2, L3, N2) is fixed and tested. The D-503 binding swap is correct for today's data. Two new findings are Low and do not block (R1, R2).

## Earlier findings

| ID | Status | Evidence |
|---|---|---|
| M1: the RTG import retires user-added components | **Fixed** | In `QcPartImporter.cs`, a part is retired only when `(p.ComponentWorkbookRow.HasValue \|\| p.ComponentSubAssemblyId is null) && !kept && !Deactivated`, on QC and on RTG. A component a user adds has a sub-assembly and no workbook row (`SparePartRegister.cs:550-551`), so it is never retired. Legacy positions have no sub-assembly. Only the importer and AddComponent set a sub-assembly, and the importer always sets the row number with it. Test: `WorkbookRestoreTests.cs:120-132` and `:170-171` add components on RTG07 and QC01 through `SparePartRegister.AddAsync`; both stay Active with no row, and every RTG reports Retired 0 (`:161`). D-499 now matches the code. |
| L1: a row link ignores the sub-assembly | **Fixed** | A row link now needs `ComponentIdentity == identity && ComponentSubAssemblyId == FindSub(...).Id`. `FindGroup`/`FindSub` repeat the `Group` lookup (legacy ID first, then parent, level and name) but never create a group, so a preview adds none. If no sub-assembly is found, the row falls back to the normal match. Test: `:117-118` and `:150-151` swap the row numbers of two QC01 parts that have the same name under different sub-assemblies. After the import, each part has its own row back (`:164`, snapshot includes the sub-assembly). |
| L2: restores leave no record per position | **Fixed** | `Restore()` writes a `position.restore` audit entry with before and after values (state, register flag, name) and the reason `Restored by the workbook import (QC/RTG row n)`. If the register flag comes back and a register row exists, the revision goes up and a `designation` history row is added. The `history` query skips only designation rows with that reason, so these rows never mark a part as user-preserved. Admin designation rows have no reason, so they still count as before. Test: `:173-183` checks 3 audit entries (left rail, right rail, RTG07), +1 history row (right rail only), designation revision equal to the register revision, and the reason prefix. |
| L3: missing tests | **Fixed** | `:146-149` gives a stale link an **Active** owner with another identity in the same sub-assembly. The import retires that position, keeps its row link and deletes nothing; QC01 reports Retired 1 (`:155`, `:168-169`). `admin.test.tsx` adds a test for the Restore column: headers, tooltip, a value of 2, a missing `restored` shown as 0, and the dialog text. |
| N2: coverage tool wording | **Fixed** | The header of `tools/repair-u2z/workbook-coverage.mjs` now says the undesignate call is refused (400, recorded as `undesignateStatus`) and that the integration test covers it. The reverse check now reads "path and name match no workbook row: renamed, leftover or duplicate". |
| N1: matched rows are not refreshed (Repair-U2y step 2) | Open, as agreed | Left to Repair-U2y step 2. Not a U2z defect. |

## D-503 binding swap (`BindModelPartsAsync`)

**Scope:**
- 12 approved mapping items have a model part key that is not itself an item key.
- For 11 of them, the approved key is a `list.*` key. The row reuses the legacy position named by the model key, which already owns that mesh, so no swap happens.
- A position created as new has no binding entry (`own` is null), so no swap happens either.
- Only "Short rail - left side" reuses another legacy position (`trolley.rail.hinge-joint`). This matches D-503.

**Correctness:**
- **One statement:** the swap is a single `ExecuteUpdate`. SQL Server checks unique indexes per statement, so no half-swapped state is ever visible.
- **Check constraint:** `CK_SceneBindingEntry_Target` still holds. Both entries keep a position ID and have no sub-instance, because a target with no position is skipped.
- **Validation rule:** both nodes must be Position nodes with the same `SubCode` in the binding's model version. So the B4 rule (`SceneBindingAdmin.cs:76` and `:106`: a node's classification must match its position's sub-mechanism) still holds for both positions after the swap.
- **Idempotent:** once the mesh opens the row's part, the swap is skipped. A repeat import is unchanged (`:188`, `:214`).
- **Other workbook parts:** the swap never takes a mesh from another workbook part. It is skipped when the mesh's current owner was claimed by a row in the same run.
- **No partial state:** the swap runs inside the import transaction in all three callers:
  - `ImportAsync`;
  - the Admin confirm, through CommandRunner's ReadCommitted transaction (`Admin/Support.cs:125-128`);
  - DemoSeeder (`DemoSeeder.cs:78`).

  The `scene.binding.remap` audit is in the change tracker, so the batch outcome is "imported".
- **Preview writes nothing:** `qcScene` is loaded only on apply, and `Restore`, the audits and the binding swap run only on apply.
- **Other cranes and positions:**
  - Only each crane's active binding is touched, and within it only the row's own entry and the mesh's entry.
  - No other entry changes, and RTG is not affected (`!rtg`).
- **History and position integrity:**
  - Positions keep their ID and semantic key. The hinge-joint position continues as "Short rail - left side", and the retired legacy `trolley.rail.short-rail.left` position takes the hinge-joint node.
  - The position snapshot is the same before and after (`:213`).
  - The binding entries are the same after a repeat import (`:166`).
  - In the upgrade case there are 14 more remap audits (`:211`).

**Admin validation:** `SceneBindingAdmin.ValidateAsync` binds only Active positions by exact key (lines 50 and 101-110). After an Admin re-validation, the left mesh is unbound and the hinge-joint mesh opens "Short rail - left side" again. The next QC import moves it back; the test covers this on QC02 (`:206`, `:212`). D-503 records this as open.

## New findings (Low, do not block)

### R1 (Low, visibility): the 3D remap does not show in the import preview
- **Evidence:** `BindModelPartsAsync` runs only on apply, and `QcPartImportEquipment` has no remap field.
- **When:** on a database from before U2z2, such as the user's preview.
- **Effect:**
  - The Admin preview shows nothing for these changes: for QC02..QC14, Restore, New and Retire are all 0.
  - Confirm then changes 14 scene bindings, which are visible only as `scene.binding.remap` audit entries.
- **Fix:** add a `remapped` count per crane, worked out read-only in the preview with the same skip rules. Show it in the dialog (as a column or a note) and include it in the batch report.

### R2 (Low, latent guard and tests): the owner check covers only parts claimed in the same run
- **Evidence:** the guard in `BindModelPartsAsync` is `if (target is not null && (owner is null || keptIds.Contains(owner.Value))) continue;`.
- **When:** an **active** position that no workbook row claims owns `trolley.rail.short-rail.left`, for example a user-added component or a position an Admin mapped there.
- **Effect:** the swap silently moves that active position onto the hinge-joint node. No such data exists today: on all 14 QCs the owner is the retired legacy position.
- **Fix:**
  - Also skip the swap when the owner is Active, so only retired or legacy owners give up the mesh.
  - Add tests for three skip cases: the owner is claimed by a row, the `SubCode` does not match, and the target entry has no position.

## Checks run
- **.NET build** (integration test project, `--artifacts-path tmp/u2z-review-c/art2`): 0 warnings, 0 errors.
- **.NET tests** (`EQ_LOCALDB_INSTANCE=EqU2zRvC`, `EQ_REQUIRE_SQL=1`):
  - Filter: RepairU2z, RepairU2f (incl. RtgSceneTests), RepairU2v, SparePartConditionApprovalTests, SceneViewerTests and AdminWorkflowTests.
  - Result: **53 total, 53 passed, 0 failed, 0 skipped** (5 min 25 s), including both RepairU2z tests.
  - The full suite was not rerun. The builder reported 445 tests: 444 passed, 1 skipped.
- **Web:**
  - `vitest run src/admin`: 4/4, including the new Restore-column test.
  - `tsc --noEmit`: pass.
  - `eslint src/admin`: clean.
- **Code checks:** the mapping data has 466 items. 12 have a separate model part key, and 1 of those reuses another legacy key (the left short rail). The transaction scope is confirmed for all three import callers.
- **Cleanup:** LocalDB `EqU2zRvC` deleted. The tracked-file status is the same as at the start.

VERDICT: PASS
