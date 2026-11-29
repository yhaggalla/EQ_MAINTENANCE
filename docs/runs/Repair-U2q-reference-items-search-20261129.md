Runner: Codex CLI gpt-6.2-sol / high, started by the orchestrator | Repair-U2q (U2-C34, U2-C35, U2-C36)

Builder in F:\CODEX\EQ_MAINTENANCE. The user may be away; no interactive approval. Lane B (D-418), but keep tokens low: reuse existing tests/tools; no new evidence matrix.

Authority: docs/DECISIONS.md heading "2026-11-29 U2 adjustments requested by the user (U2-C34..C36)". Background: D-345 (reference rows), D-409/D-412 (focus=part), D-442 (Add spare part prefill), D-446 (spare tags).

1. U2-C34: src/eq-web/src/fleet/WorkbookTree.tsx (select() returns early at line ~70 for items without targetId), fleet/EquipmentPage.tsx (URL selection), qc/QcView.tsx + qc/workbookScene.ts (workbookItemNode already resolves anchorKey), fleet/CurrentPanel.tsx (right card note). Add a client-only selection for a workbook item key (e.g. `item=<workbook key>` URL param), frame the anchor with an "At unit" selected label, breadcrumb shows the item, right card shows the plain note (no tabs data errors). Back/Reset/saved links behave like other selections. No server change.
2. U2-C35: reproduce POST /equipment/{id}/spare-parts (src/Cict.EqMaintenance.Api/Endpoints/WorkEndpoints.cs:90, Infrastructure/Work/SparePartRegister.cs, dialog in src/eq-web/src/jobs/SparePartsPart.tsx or JobDialogs.tsx) with the user's values on an isolated environment; fix the root cause (client payload or server). Map rejected requests (problem details / validation) to a specific message in the dialog. Add a test that would have caught it.
3. U2-C36: one shared accessible searchable select component (type-to-filter, arrow keys, Enter, Escape, label association) used for long option lists: Add spare part Main-part position and Spare-part type, and the other long selects in src/eq-web/src (admin, jobs, fleet). Short lists (under ~10 options) may stay native. Keep the existing value/onChange contracts and tests passing.

Boundaries (D-352): isolated tmp/ outputs and a task-owned LocalDB instance named EqU2q* plus own ports for browser/API checks (tools/p11/harness.mjs, EQ_ARTIFACTS/EQ_WEBROOT); never touch the user's preview 5174/5180/5310/5312, EqMaintenanceDisposable_Local, its storage or src/Cict.EqMaintenance.Api bin/obj/wwwroot; documents/, CICT-ENG_MAIN_PAGE, As-bulit drawing/, artifacts/prototypes read-only; untracked .specify/, .agents/, .claude/skills/speckit-* untouched; no network, deployment or secrets.

Checks: web vitest, typecheck, lint, build; dotnet tests for the touched server project if the server changes; tools/p11/equipment-layout.mjs must still pass (instance EqU2p* naming is asserted there: use EqU2pQ*). Screenshots 1440 px into docs/evidence/Repair-U2q/screens/: QC01 reference item selected in 3D; Add spare part with the searchable position list open; the specific error message case if any remains.

Records: D-448 onward under "2026-11-29 Repair-U2q implementation" (what, why, files); one line prepended to docs/IMPLEMENTATION_STATUS.md; UX_SPEC where behaviour changed; short docs/evidence/Repair-U2q/REPORT.md with the U2-C35 root cause. Do not commit.

If you hit the Codex usage limit, stop at a safe point and write docs/evidence/Repair-U2q/handover-<stamp>.md (done / in progress / remaining / checks run).

Final message: changes, files, root cause of U2-C35, checks with counts.
