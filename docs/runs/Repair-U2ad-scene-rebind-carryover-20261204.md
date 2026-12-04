# Repair-U2ad: Admin scene re-binding carries over reviewed decisions (Lane B)

Runner: Claude subagent `eq-build-opus-high` (D-443; Claude only until notice). Orchestrator: inline session. Date: 4 December 2026.

## Problem (found in the user's preview, 4 Dec 2026)
The user registered and promoted QC scene v3 (rev 22) in the preview and pressed Admin > Equipment > QC01 > 3D model binding >
**Validate against cict-j526a-sts-scene v3 (rev 22)**. Result: draft, "181 exact-key matches, 19 hotspots, 160 unaccounted, 0 errors";
the unaccounted keys are workbook-list positions (`list.boom-apex-...` etc.). QC01 has 341 active positions (03_12 QC list).
Cause: the web button sends no `mappings` / `noVisual`, and `SceneBindingAdmin.ValidateAsync`
(`src/Cict.EqMaintenance.Infrastructure/Admin/SceneBindingAdmin.cs`) only proposes exact-key matches. So any QC (or RTG) with a
workbook list can never be switched to a new scene version from the Admin UI. The demo seeder already does the right thing for fresh
databases (`DemoSeeder.Scenes.cs` `BindSceneAsync`, lines ~111-148): it carries over the previous binding's AdminMapping entries and
noVisual notes and marks the remaining positions without an exact key as noVisual. The QC/RTG list import also writes AdminMapping
entries into the active binding (`QcPartImporter.cs` ~700-740, D-503 "workbook row binds to its approved model part").

## Change (user approved: "Yes, start the fix")
1. When Admin validates a binding and the request carries **no** `mappings` and **no** `noVisual` (the web button), the server builds
   defaults from the equipment's current **active** binding (any scene version):
   - carry over its AdminMapping entries whose node exists in the target version and whose position is still active (same B4/B5 checks
     as an explicit mapping; a carried entry that fails a check is not an error, its position simply stays to be accounted for);
   - carry over its noVisual entries (with their notes) for positions still active and not otherwise bound;
   - mark the remaining active **workbook-list** positions (identify them by the reliable stored link to the QC/RTG workbook register, not by
     a key-prefix guess; check how `QcPartImporter` / `ComponentWorkbookRow` link rows to positions) that have no exact-key node and no
     carried entry as noVisual with a note such as "Workbook list part without its own model part; shown at its Sub Assembly anchor".
   - Exact-key proposals and hotspots work as today. Any other position still unaccounted is reported as today (the check keeps its purpose).
2. A request that carries explicit `mappings` or `noVisual` behaves exactly as today (no defaults added). API shape unchanged.
3. Prefer one shared helper used by both the Admin default and the seeder, only if the seeder's results stay identical (its tests must
   pass unchanged); otherwise leave the seeder alone.
4. Report: add the carried / defaulted counts to the validation report if cheap (additive fields), and show them in the web "Latest:" line
   in `src/eq-web/src/admin/EquipmentPages.tsx` only if trivial. No other UI change.
5. Confirm the 3D view still places noVisual workbook positions at their Sub Assembly anchor under the new binding (read
   `SceneAssets.cs` ~132-148 / `FleetRead.cs` ~140 and the viewer); if noVisual would hide them, stop and report instead of changing it.

## Tests
New folder `tests/Cict.EqMaintenance.Api.IntegrationTests/RepairU2ad/`: a QC with the workbook list bound on v1 (including at least one
importer AdminMapping remap and one noVisual note) validates against v3 with an empty body -> ok, remap kept on the same node, notes kept,
list positions noVisual, activation succeeds; a non-workbook active position without a key stays unaccounted (ok = false); an explicit
body behaves as before; RTG path if it shares the code. Run the affected .NET tests and the full .NET suite on a task LocalDB you create
and delete; web typecheck/lint/tests only if the web file changed.

## Boundaries
- Lane B. No migration, schema, auth, Portal, CictEng.Auth, model file or `documents/` change.
- Another session has **uncommitted** work in this checkout (Repair-U2ac: approvals, InstallationEngine, JobWork*, SparePartRegister,
  WorkRequests, ApprovalsPage, SparePartsPart, docs/*.md contracts and records, two test files, tools/repair-u2z). Do **not** edit, revert,
  stage or format any of those files. Do not edit `docs/DECISIONS.md`, `docs/IMPLEMENTATION_STATUS.md`, `docs/HANDOVER.md`,
  `docs/API_CONTRACT.md`, `docs/DATA_CONTRACT.md`, `docs/UX_SPEC.md`, `CLAUDE.md`, `AGENTS.md`.
- Do not touch the user's preview database `EqMaintenanceDisposable_Local`, its storage or running preview processes/ports.
- No commit, push or deployment.

## Deliverable
Final report (the orchestrator saves it as `docs/evidence/Repair-U2ad/REPORT.md`): files changed, behaviour, test counts with commands,
anything not run, and **proposed record text**: one DECISIONS entry (number left as D-5xx for the orchestrator), one IMPLEMENTATION_STATUS
line, a HANDOVER block, and the API_CONTRACT sentence for the default.
