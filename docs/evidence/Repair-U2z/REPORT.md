# Repair-U2z: QC01 short rails missing from the register (U2-C59)

3 December 2026. Lane B. Runner: Claude Code subagent eq-build-opus-high (claude-opus-5-5, effort high). Decisions D-496 to D-498. Not committed, not deployed. U2 is NOT APPROVED. (Saved by the orchestrator from the builder's final report; subagents cannot write this file.)

## User report
In Jobs > Spare parts condition (Type All), the search "short" lists 6 Short rail rows for QC01: Locating block, Rest plate left and right, Base plate left and right, and Rail clips & bolts. "Short rail - left side" and "Short rail - right side" are missing. QC02 lists all 8. The user also cannot find the two short rails in QC01's right card. The workbook has both rows for every QC, at QC01 rows 69 and 70 under Trolley > Trolley Rail System > Short rail.

## Reproduction
All runs used task LocalDB `EqU2zU1` with isolated builds under `tmp/u2z/`. The user's preview database was not opened or queried.

| Scenario | Database history | QC01 "short" | Rows checked | Problems |
|---|---|---|---|---|
| fresh | Reference setup, `seed-fixtures`, `seed-demo` (imports both workbooks) | 8 | 12,318 | 0 |
| legacy | Legacy fixtures (AdminCli 7f65067), then the current seed | 8 | Search spot check | 0 |
| upgraded | The preview history replayed with the historical AdminCli builds: legacy fixtures (7f65067), U2h `seed-demo` (9e2fadd), U2r QC import (3122c18), U2u `seed-demo` with the QC and first RTG imports (3eeb4e2), then the current migrate and `seed-demo` | 8 | 12,318 | 0 |
| drift | Fresh. An Admin then deactivates QC01 "Short rail - left side" through the Admin API, and one RTG07 part is renamed | 7 before the import, 8 after | 12,318 | 3 before, 0 after |

Neither the known code history nor the import order loses the short rails. QC01 maps like QC02: "Short rail - left side" reuses `trolley.rail.hinge-joint` (key in the approved mapping), "Short rail - right side" reuses `trolley.rail.short-rail.right` (model key), and `trolley.rail.short-rail.left` is retired.

The preview symptom appears once a workbook position stops being an active register part after it was imported, for example when an Admin deactivates it on the equipment structure page. The drift rehearsal produced exactly this, and the old import then reported the crane as unchanged.

## Root cause (D-496)
`PartWorkbookImporter.RunCoreAsync` took a stored `ComponentWorkbookRow` as proof that a position belongs to that row. On every later import it then skipped all position facts: state, register flag, name and sub-assembly. As a result:
- A part that was retired, removed from the register or renamed after its first import stayed out of Jobs, the tree and the right card for good, and every later import said "unchanged".
- A second position with the same row number made `ToDictionary` throw. The regression test hits this on the old code: "Key: 69".
- The row number was never checked against the row's component.

`tools/p11/qc-register-reconcile.mjs` only ran on a freshly seeded database and compared IDs and counts, so it could not show this.

## Fix
- **Importer:** a stored row link counts only while the position still carries that row's component identity, and duplicate links are grouped. Matched workbook parts become active major spare parts with the workbook name again, in place: the ID, condition, history, installations and scene binding entries are unchanged, and nothing is deleted. A stale second link retires, and an unmatched row falls back to the existing matching. The preview and import report a per-crane `restored` count, and a repeat import is unchanged.
- **D-497:** while a row is in the approved workbook, the next import reverses an Admin deactivation, undesignation or rename of its part and shows it as Restore. User-added major components and non-workbook positions are unchanged.
- **Admin preview:** a new **Restore** column.
- **Migration:** none. No schema change; the report gains one additive field.
- **D-498:** `tools/repair-u2z/workbook-coverage.mjs` checks every workbook row on every crane. Each row must be one active major spare part with the workbook path and name in Jobs for that crane, appear in the equipment tree and the equipment register (Current), and be found by the Jobs search for its name. The tool also lists active major spare parts that have no workbook row. `qc-register-reconcile.mjs` gains the Jobs search check.

## Affected parts per crane
`missing-parts.csv` holds every problem found; `coverage-*.json` holds the per-crane counts.
- **fresh and upgraded:** QC01-QC14 each 341/341, RTG01-RTG46 each 164/164. No duplicates, leftovers or parts without a workbook row; 0 problems.
- **drift before re-import:** QC01 340/341 ("Short rail - left side"); RTG07 163/164 ("Gantry tyre 01" renamed, which also shows as one extra part). 3 problems.
- **drift after re-import:** the Admin preview showed Restore QC01 = 1 and RTG07 = 1; after confirming, 0 problems, QC01 "short" returns 8, and the next preview has nothing to restore, add or retire.
- **User's preview:** QC01 rows 69 and 70 are missing. This cannot be checked here.

## Checks
- **Build:** 0 warnings, 0 errors.
- **.NET:** 444 tests, 443 passed, 1 opt-in skip. RepairU2z 2/2: the restore test (fails on the old importer), plus a test confirming EF has no pending model changes.
- **QC reconciliation with search:** 14 x 341 PASS; repeat import unchanged (0 restored).
- **Coverage:** fresh 0 problems, upgraded 0, drift 3 before and 0 after.
- **Web:** Vitest 274/274 (serial), typecheck and lint pass.

## User's preview steps
1. Stop the preview and restart it the usual way (`portal-local.ps1 start -WithEq`). The API and SPA rebuild; no new migration is needed.
2. As Admin, open **Component hierarchy**, select **QC**, then **Preview QC workbook**. Check the **Restore** column: QC01 should show 2 if its short rails were retired, removed from the register or renamed. Select **Confirm import**, then do the same for **RTG**.
3. Open **Jobs > Spare parts condition**. Set **Right card** to **All** and search "short": QC01 should list 8 rows. A second preview shows 0 in Restore.
4. If QC01 still lists 6 and Restore showed 0, run this read-only query on your own preview database and share the result:
   `SELECT p.SemanticKey, p.DisplayName, p.State, p.IsMajorSparePart, p.ComponentWorkbookRow, g.Name AS SubAssembly, g.IsActive FROM eq.PartPosition p JOIN eq.Equipment e ON e.Id = p.EquipmentId LEFT JOIN eq.ComponentGroup g ON g.Id = p.ComponentSubAssemblyId WHERE e.Code = 'QC01' AND (p.SemanticKey LIKE 'trolley.rail.%' OR p.DisplayName LIKE '%short%');`

## Notes
- The right card hides Not recorded parts by default (D-472), so the short rails appear there only after they are ticked or recorded.
- In 3D, the left short-rail mesh `trolley.rail.short-rail.left` is bound to a retired legacy position; the workbook part sits on the hinge-joint geometry. Open question for the user.
- The Admin API undesignate call returned 400, so undesignation was rehearsed in the test through SQL setup only.
