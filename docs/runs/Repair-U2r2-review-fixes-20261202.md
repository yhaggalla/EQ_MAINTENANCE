Runner: Codex CLI gpt-6.2-sol / high, started by the orchestrator | Repair-U2r2 (review fixes for Repair-U2r, U2-C39..C44)

Builder in F:\CODEX\EQ_MAINTENANCE, continuing the uncommitted Repair-U2r working tree. The user is asleep; no interactive approval. Keep records short.

Authority: docs/DECISIONS.md "2026-12-01 QC part register from the final Excel list" and "2026-12-01 Repair-U2r implementation"; docs/evidence/Repair-U2r/REPORT.md. Fix these focused-review findings (Claude eq-review-opus-high, 2 Dec 2026):

H1. QcPartImporter.cs:144-168 treats parts replaced by the kept demo special jobs (demo seed actor in DemoSubjects) as demo-only: it overwrites their register record and nulls CurrentInstallationId while the jobs' open Installations/InstallationEvents remain (QC01 hoist.drive.motor.a job-101, hoist.rope.set.main job-102; likely QC02 jobs 201-203). Result: Record Original 409 (InstallationEngine.cs:92-93), Record replacement 409 (:106-108), DeriveAsync restores the job values, and the history endpoint hides the kept special jobs' entries (SparePartRegister.cs:145-150). Fix so that job-linked history and open installations are kept as real records and the register record stays consistent with them (the user kept the demo special jobs; only spare-part demo data goes). Add an integration test: after seed-demo + import, record a replacement on QC01 Motor 2 succeeds and the job history is visible.
M2. RTG/ES (types without a workbook) lost the ability to register existing, 3D-bound positions (old Add spare part path removed from jobs/SparePartsPart.tsx). Restore that path for types without a workbook, next to the new Add Major Component. Admin-created sub assemblies must inherit/pick a legacy sub code from the parent instead of falling back to QC sub "171" (ComponentHierarchy.cs:128-130; SparePartRegister.cs:329).
L3. AddComponentAsync has no lock (WorkEndpoints.cs:91, lockFor null without PositionId): concurrent identical adds race to a 500. Lock the sub assembly and map a unique-index violation to 409.
L4. Duplicate check counts retired/hidden components: return a clear message that a retired component with that name exists (offer reactivation where Admin), not a bare "already exists".
L5. ListAsync (SparePartRegister.cs:129-131) builds every fleet row before filtering; filter by equipment/type/group/search in SQL first and keep a sane cap for unfiltered lists.
L6. The csproj embeds the untracked outputs/...final.xlsx. Copy it to assets/reference/qc-selected-part-list-final-20261201.xlsx (byte-identical, record its SHA-256), embed from there, keep outputs/ unchanged.
Q. Special jobs that target a now-retired QC position must still open (show the retired part read-only) instead of NotFound.

Do not touch documents/ (two workbooks there show as modified/new from before this run; leave them exactly as they are and do not stage them). Boundaries as in docs/runs/Repair-U2r-qc-part-register-20261201.md (isolated LocalDB EqU2pR*, own ports, never the user's preview 5174/5180/5310/5312 or MSSQLLocalDB databases, no Api bin/obj/wwwroot of the preview, no network/deployment/secrets).

Checks: dotnet build + dotnet test (on isolated outputs/instance), EF no pending changes, web vitest/typecheck/lint/build, the Repair-U2r reconciliation (341 x 14) and tools/p11/equipment-layout.mjs. Records: D-457 onward under "2026-12-02 Repair-U2r2 review fixes"; one IMPLEMENTATION_STATUS line; append to docs/evidence/Repair-U2r/REPORT.md. Do not commit.

If you hit the Codex usage limit, write docs/evidence/Repair-U2r/handover-<stamp>.md (done / in progress / remaining / checks run) and stop.

Final message: fixes per finding, files, checks with counts.
