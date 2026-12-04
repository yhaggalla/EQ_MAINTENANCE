# Review-U2ad re-check (same reviewer, read-only)

Runner: the same Claude subagent `eq-review-opus-high` that ran Review-U2ad. Date: 4 December 2026.

Re-check the Repair-U2ad2 fixes for your findings M1, L1, L2, N2 (brief `docs/runs/Repair-U2ad2-review-fixes-20261204.md`,
builder summary appended to `docs/evidence/Repair-U2ad/REPORT.md`). Scope: `git diff` of
`src/Cict.EqMaintenance.Infrastructure/Admin/SceneBindingAdmin.cs`, `src/eq-web/src/admin/EquipmentPages.tsx`, `src/eq-web/src/admin/types.ts`,
and `tests/Cict.EqMaintenance.Api.IntegrationTests/RepairU2ad/SceneRebindCarryOverTests.cs`.

Also judge one edge: a carried noVisual note equal to the workbook default note is still kept when the part's own key names a target
position node of a different sub code (the carried-note branch only checks `ExactKeyBinds`), so that B4 error stays hidden. Is that
acceptable as a carried earlier decision, or must M1 also apply there?

The shared checkout may not build because another session has uncommitted edits (InstallationEngine.cs, SparePartRegister.cs); if you
run tests, use a clean HEAD copy plus the four files on your own task LocalDB (create and delete it). Read-only: no edits, no commits,
do not touch `EqMaintenanceDisposable_Local` or running processes.

Verdict: PASS or NEEDS FIXES, findings ranked with file:line and a concrete failure scenario.
