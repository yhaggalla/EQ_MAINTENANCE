Runner: Codex CLI gpt-6.2-sol / high, started by the orchestrator | Repair-U2m (U2-C16..C25)

You are the builder for Repair-U2m in F:\CODEX\EQ_MAINTENANCE. Work autonomously; the user is away and no interactive approval is possible.

READ FIRST (authorities): docs/DECISIONS.md entries "2026-11-27 Change lanes and review scope (user decision)" (D-418) and "2026-11-28 U2 adjustments requested by the user (U2-C16..C25)"; the user's screenshots docs/runs/Repair-U2m-user-image1..5-20261128.png (image1 = Technical tab overflow, image2 = empty strips at the bottom of the model card and right card, image3 = Jobs part history page with the parts to remove marked, image4 = history drawer next to the Spare part status card, image5 = 3D canvas running under the right card after a Mechanisms tree pick); CLAUDE.md/AGENTS.md; the "Change lanes" section of the Master control in documents/prompt-pack/EQ_MAINTENANCE_IMPLEMENTATION_PROMPT_PACK.md. Read only what you need from docs/HANDOVER.md (latest entries). U2 is NOT APPROVED.

Token economy (D-418): this is mainly Lane A. Do not re-read the whole pack or SOW. Do not create an evidence matrix, before/after walkthrough suites or a new tools/repair-* script unless a check genuinely needs one. Reuse existing tests and verification scripts.

Tasks
1. U2-C16 Technical tab: no horizontal overflow in the right card; long values and source lines wrap inside the card at 1440 and 390 px.
2. U2-C17 The model card (viewer, toolbar, hint line) and the right card extend to the viewport bottom on the equipment page (desktop); no empty strip below either. Keep the page usable at 390 px.
3. U2-C18 Part history (Jobs part history page and the history drawer): remove the Installation periods cards and the struck-through Before column; keep one table with REV, WHEN (Colombo), WHO, SOURCE, a separate CONDITION column (Original / Replaced / ...), ITEM, BRAND, MODEL / PART NO., SERIAL, REPLACED date, REASON / JOB. The drawer may show a compact form of the same columns but must not drop data.
4. U2-C19 In the Jobs tab a part name is plain text: it no longer navigates to or frames the 3D model. Other D-409/D-412/D-415 behaviour in the equipment page card stays.
5. U2-C20 Spare part status card: add a flag filter (All, Overdue, Due soon, OK, Not recorded, with counts) next to search; ordering Overdue, then Due soon, then the rest (keep existing order inside each group).
6. U2-C21 Overdue spare lines get the same restrained background pulse as active Isolated Fleet cards (reuse the D-212 animation/tokens), honouring prefers-reduced-motion, motion=off and Pause. Other lines static.
7. U2-C22 An open history drawer follows the selected spare line/part: another part with history -> show its history; without history -> close the drawer.
8. U2-C23 "Legend and model information" disclosure renders only for Admin users (role check already available on the client; do not change server authorization).
9. U2-C24 Defect: after a Mechanisms tree pick the 3D canvas extends under the right card and Reset does not recover; reproduce, find the cause (likely the canvas/renderer size or the grid column not recomputed when the part card opens), fix it so the viewer always fits its column; add a unit or browser check that fails without the fix.
10. U2-C25 (Lane B if data changes) Compare the Mechanisms "Excel items only" set (QC01 shows 400 of 575) with the item table of documents/QC Major Components Update 20_11_2026.xlsx (read-only; also note outputs/QC Major Components Update 20_11_2026 - corrected.xlsx if the app was built from it). Produce docs/evidence/Repair-U2m/excel-tally.md: counts, items in the workbook missing from the tree, tree items flagged Excel that are not in the workbook, name/hierarchy mismatches, and which source the app uses. Correct app-side mapping or reference data only when the cause is clear and unambiguous; otherwise list it as an open question for the user. Never edit documents/.

Boundaries (D-352): isolated build outputs under gitignored tmp/, a task-owned LocalDB instance and ports, disposable EqMaintenanceDisposable_* databases dropped at the end. Never stop, restart, migrate, rebuild into or write to the user's preview (5174/5180/5310), EqMaintenanceDisposable_Local, its storage, or src/Cict.EqMaintenance.Api bin/obj/wwwroot. Port 5312 is the user's prototype server. F:\CODEX\CICT-ENG_MAIN_PAGE, As-bulit drawing/, documents/, rtg-workbench/ and artifacts/prototypes/p02-ui are read-only. No external network, deployment, shared/production SQL, publishing or printed secrets. One heavy check at a time. Do not weaken auth, remove meaningful tests or lower acceptance expectations.

Checks: web unit tests, typecheck, lint, build (tools/validate.ps1 if a backend/data change happened, with required SQL). Screenshots at 1440 px of the changed screens (390 px only for layout items U2-C16/C17/C24) into docs/evidence/Repair-U2m/screens/.

Records (Lane A style): continue D-numbers from the next free one (after D-418). Add the implementation decisions to docs/DECISIONS.md under "2026-11-28 Repair-U2m implementation" (one row per change: what, why, files). Prepend one line to docs/IMPLEMENTATION_STATUS.md. Update docs/UX_SPEC.md only where specified behaviour changed. Write a short docs/evidence/Repair-U2m/REPORT.md (items, files, checks with counts, open questions incl. the Excel tally result). Do not commit; the orchestrator commits after the Claude review.

If you hit the Codex usage limit, stop at a safe point and write docs/evidence/Repair-U2m/handover-<stamp>.md (done / in progress / remaining / resources / checks run).

Final message: list each U2-C item with status, files changed, checks run with results, the Excel tally summary and any open questions.
