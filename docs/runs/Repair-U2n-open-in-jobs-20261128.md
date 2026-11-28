Runner: Codex CLI gpt-6.2-sol / high, started by the orchestrator | Repair-U2n (U2-C26 Open in Jobs target)

Builder in F:\CODEX\EQ_MAINTENANCE. The user is away; no interactive approval. Lane A (D-418): minimal tokens, reuse existing tests and checks, no evidence matrix or new tools/repair-* script unless a check really needs one.

Read only: docs/DECISIONS.md heading "2026-11-28 U2 adjustment requested by the user (U2-C26)" (authority) and the user screenshot docs/runs/Repair-U2m-user-image6-20261128.png. Reference behaviour (read-only U1 prototype): artifacts/prototypes/p02-ui/js/panel-tabs.js (`P.jobsLink`, lines ~44-57, 116, 124) and artifacts/prototypes/p02-ui/js/views-eqjobs.js (`special`, scoped history section ~lines 114-135).

App code: src/eq-web/src/fleet/CurrentPanel.tsx (openInJobs, SpecialPanel "View in Jobs", ComponentRecord "Open in Jobs"), src/eq-web/src/fleet/EquipmentPage.tsx (~line 354 jobsLink / partJobsLink use historyLink), src/eq-web/src/jobs/HistoryPart.tsx (historyLink, standalone page), src/eq-web/src/jobs/SpecialJobsPart.tsx, src/eq-web/src/jobs/SparePartsPart.tsx, src/eq-web/src/app/routes.tsx (eq/jobs/special/history). Also the history drawer's Open in Jobs if it uses historyLink.

Do:
1. Spare part status tab "Open in Jobs" -> EQ Jobs Spare parts condition filtered to the equipment, plus main/sub/part when the crane-view selection has one (add that narrowing to the Jobs spare list if it lacks it; client-side is fine if the API has no such parameter; no server change).
2. Projects/Special tab "Open in Jobs" / "View in Jobs" and the part record "Open in Jobs" -> EQ Jobs Special/Projects for the equipment (normal Jobs frame, tiles, filter bar, board) with a "History of <scope>" panel above the board when a scope/target is given, with "Add special job here" (write permission, active equipment) and "Clear scope", as in U1. Reuse the existing scoped-history content (HistoryPart) inside that panel; invalid target -> the U1 warning notice and equipment only.
3. The old /eq/jobs/special/history?... URL redirects to the new Special/Projects scoped URL (keep saved links working). The Special page's own "Scoped history" button follows the same target.
4. Keep role rules: Management sees no Open in Jobs; users without eq.jobs.view see the existing note. No server or permission change.
Update/extend the affected unit tests (do not weaken them).

Boundaries (D-352): isolated tmp/ outputs and task-owned LocalDB/ports for any browser check; never touch the user's preview 5174/5180/5310/5312, EqMaintenanceDisposable_Local, its storage or src/Cict.EqMaintenance.Api bin/obj/wwwroot; documents/, CICT-ENG_MAIN_PAGE, As-bulit drawing/, rtg-workbench/, artifacts/prototypes/p02-ui read-only; no network, deployment or secrets.

Checks: web unit tests, typecheck, lint, build; two 1440 px screenshots (Jobs Spare parts condition opened from a QC01 spare line; Jobs Special/Projects with the QC01 part-scope History panel) into docs/evidence/Repair-U2n/screens/.

Records: next D-number after D-436 under "2026-11-28 Repair-U2n implementation" (one row per change: what, why, files); prepend one line to docs/IMPLEMENTATION_STATUS.md; UX_SPEC only where behaviour changed; short docs/evidence/Repair-U2n/REPORT.md. Do not commit.

If you hit the Codex usage limit, stop at a safe point and write docs/evidence/Repair-U2n/handover-<stamp>.md (done / in progress / remaining / resources / checks run).

Final message: changes, files, checks with counts.
