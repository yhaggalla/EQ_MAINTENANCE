Runner: Codex CLI gpt-6.2-sol / high, started by the orchestrator | Repair-U2x2: Low findings of the focused Claude review of Repair-U2x (commit 6111ec5)

Builder in F:\CODEX\EQ_MAINTENANCE. Lane B. Keep records short. Authority: D-387, D-476, D-477 and the "Focused review Part 2" paragraph at the end of docs/DECISIONS.md. Next free decision number: D-479.

Fix:
- L1: InstallationEngine.cs ~276-281 clears ManualNextReplacementOn on any change of the current installation, incl. Record Original (null -> baseline). Clear it only when a replacement / condition replacement becomes current or a void changes the current item. Test.
- L2: migration 20261203074046_SparePartConditionSchedule Down: add a data guard (THROW when ManualNextReplacementOn or CorrectedItemOn is non-null), as in 20261202170726_SparePartRightCardVisibility. Editing this not-yet-released migration is allowed only for Down; Up unchanged.
- L3: web vitest for SparePartsPart RowPanel (action order; "Send for approval" for EQ Team vs "Save condition" for Section Head/Admin; date and life extension detection; amendment payload only changed fields) and ApprovalsPage spare old -> requested rendering.
- L4: a life change is an extension also when the resulting next-replacement date is later than the current effective date (workbook-due rows). Test.
- L5: CurrentPanel.tsx right card: star "*" for a life set for this equipment (position and override), consistent with the register.
- L6: when a job correction changes the current event's business date, clear CorrectedItemOn (the correction wins; history keeps both). Test.
- L7: a fixed next-replacement date before the current fitted/replaced date is rejected with a specific message (server and dialog). Test.

Boundaries: task LocalDB EqU2x2U*, own ports, ArtifactsPath under tmp/; never the user's preview (5174/5180/5310/5312, MSSQLLocalDB databases, EqMaintenanceDisposable_Local, src/Cict.EqMaintenance.Api bin/obj/wwwroot); documents/ read-only; outputs/ unchanged; no network or secrets.
Checks: dotnet build + full tests, EF no pending changes, web vitest/typecheck/lint/build, tools/p11/spare-condition-approval.mjs.
Records: D-479.. under "2026-12-03 Repair-U2x2"; update the top Repair-U2x status line; short docs/evidence/Repair-U2x/FIXES-U2x2.md. Do not commit. Usage limit: write tmp/repair-u2x2-handover.md and stop.
Final message: per finding what changed, files, checks with counts.
