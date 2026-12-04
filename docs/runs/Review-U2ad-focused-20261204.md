# Review-U2ad: focused independent review of Repair-U2ad (Lane B)

Runner: Claude subagent `eq-review-opus-high` (read-only). Date: 4 December 2026.

Review the uncommitted Repair-U2ad change in F:\CODEX\EQ_MAINTENANCE against its brief
`docs/runs/Repair-U2ad-scene-rebind-carryover-20261204.md` and the builder report `docs/evidence/Repair-U2ad/REPORT.md`.
Scope: `git diff` of `src/Cict.EqMaintenance.Infrastructure/Admin/SceneBindingAdmin.cs`, `src/eq-web/src/admin/EquipmentPages.tsx`,
`src/eq-web/src/admin/types.ts`, and the new `tests/Cict.EqMaintenance.Api.IntegrationTests/RepairU2ad/`.

Check: correctness of the default path (carried AdminMapping B4/B5 checks, hotspot carry-over, noVisual note carry, workbook-part
identification by `ComponentWorkbookRow` + `ComponentSubAssemblyId`, ordering with the exact-key pass, B3 double counting, B6 orphan /
changed reporting now that the previous binding is read earlier); that an explicit request behaves exactly as before; that no check is
weakened beyond the stated intent (non-workbook keyless positions still unaccounted); activation's re-check still holds; the seeder and
importer paths are unaffected; the test actually proves the claims; web change is additive. Note anything the defaults could silently
accept that an Admin should have reviewed.

Read-only: no edits, no commits, do not touch the user's preview database `EqMaintenanceDisposable_Local` or running processes. You may run
the RepairU2ad test on your own task LocalDB instance (create and delete it) if useful.

Verdict: PASS or NEEDS FIXES, with findings ranked (High / Medium / Low / Note), each with file:line and a concrete failure scenario.
