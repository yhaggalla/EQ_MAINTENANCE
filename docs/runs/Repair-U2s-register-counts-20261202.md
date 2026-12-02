Runner: Codex CLI gpt-6.2-sol / high, started by the orchestrator | Repair-U2s (U2-C47)

Builder in F:\CODEX\EQ_MAINTENANCE. Lane B (small API response change). Keep tokens and records short.

Authority: docs/DECISIONS.md "2026-12-02 Jobs spare register counts with the 1,000-row cap (U2-C47, user report)".
Code: src/Cict.EqMaintenance.Infrastructure/Work/SparePartRegister.cs ListAsync (SQL-first filtering, 1,000 cap for unfiltered requests, Repair-U2r2 L5), the spare register endpoint in src/Cict.EqMaintenance.Api/Endpoints/WorkEndpoints.cs, ExportService.cs (stays uncapped), web src/eq-web/src/jobs/SparePartsPart.tsx (KPI tiles ~line 77-78, Flag select counts, the "Showing the first 1,000 positions" note) and its types.

Do: return uncapped totals for the filtered set (total, overdue, dueSoon, notRecorded, ok, plus a truncated flag) computed in SQL, without building every row; the UI tiles and Flag option counts use them in every view (All, QC, RTG, ES, equipment, search). Keep the row cap and note only for the visible list. Keep the response backward compatible (add fields). Update API_CONTRACT. Add/adjust unit and integration tests (one proving All totals equal the sum over types when the list is capped).

Boundaries: task-owned LocalDB instance named EqU2pS* and own ports for any DB/browser check; never touch the user's preview (5174/5180/5310/5312, MSSQLLocalDB databases, EqMaintenanceDisposable_Local, src/Cict.EqMaintenance.Api bin/obj/wwwroot; build with ArtifactsPath under tmp/); documents/, CICT-ENG_MAIN_PAGE read-only; untracked user files in outputs/ and documents/ untouched; no network, deployment or secrets.

Checks: dotnet build + the touched test projects, web vitest/typecheck/lint/build. Records: D-465 under "2026-12-02 Repair-U2s implementation"; one IMPLEMENTATION_STATUS line. Do not commit.
Final message: changes, files, checks with counts.
