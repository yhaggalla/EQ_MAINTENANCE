Runner: Claude Code CLI session started by the orchestrator (terminal tab) | model claude-opus-5-5 | effort high

=== ORCHESTRATOR NOTES ===
State: HEAD 67bea34. The focused U2 parity review repeat (docs/evidence/U2-parity-review/repeat-20261124-2250.md) found N1 (Medium) and N2 (Low). The user decided (docs/DECISIONS.md, "2026-11-24 User decisions on the U2 parity review repeat"): fix N1, accept N2 (do not change the Resolve dialog). This run is Repair-U2e, a narrow repair. U2 is NOT APPROVED.

Scope, N1 only (read the finding's evidence and needed correction in the review report):
- Shared Dialog (src/eq-web/src/ui/u1.tsx) handles Escape on keydown as the U1 prototype does (dialogs.js: preventDefault + stopPropagation + onClose/requestClose), so Chrome's native close watcher can never close a dialog React keeps open.
- Handle the native close event so DOM and React state cannot diverge.
- Render the unsaved-changes guard (DiscardDialog) outside the form's <dialog> (sibling/portal, like the prototype's confirmDialog).
- Check every other dialog that uses the shared Dialog still closes on Escape and returns focus as before.
- Add a real-browser check with real mouse clicks and typed input (CDP Input events, not JS click()): type in Add special job, Escape x4 — the guard must show at steps 1 and 3, the form must stay open, and "Add special job" must open again afterwards; same for Edit job. Also a unit test for the keydown handling.

Checks: full isolated validation; the EQ work walkthrough (P07), the dashboards walkthrough (P09) and the accessibility audit; the new real-input check. No soak or perf needed.

Environment boundaries (D-352): isolated build outputs under the gitignored tmp/, task-owned LocalDB instance and ports, disposable EqMaintenanceDisposable_* databases dropped at the end. Never stop, restart, migrate, rebuild into or write to the user's Portal preview (5174/5180/5310), EqMaintenanceDisposable_Local, its storage, or src/Cict.EqMaintenance.Api bin/obj/wwwroot. Port 5312 is the user's prototype server. F:\CODEX\CICT-ENG_MAIN_PAGE, documents/, As-bulit drawing/ and artifacts/prototypes/p02-ui are read-only. Do not read files outside F:\CODEX\EQ_MAINTENANCE with the file tools; avoid anything that needs an interactive approval (the user is away). Limited free memory: one heavy check at a time. No external network, deployment or secrets.

Records: decisions from D-381; evidence in docs/evidence/Repair-U2e/ (REPORT.md, logs, the real-input check result); prepend docs/IMPLEMENTATION_STATUS.md with "**<date> Repair-U2e COMPLETE ..." only when done; update docs/HANDOVER.md (runtime: Claude Code CLI claude-opus-5-5 / high) and the CLAUDE.md/AGENTS.md status line. Keep U2 NOT APPROVED. Do not commit, push or deploy. Final short report, then stop; a short focused re-check follows separately.

=== REPAIR TARGET ===
Affected: U2 parity review repeat N1 (shared Dialog, Add special job / Edit job). Failed report: docs/evidence/U2-parity-review/repeat-20261124-2250.md. Fix N1, then stop.

=== SELECTED PHASE: REPAIR ===
Execution recommendation (choose one platform; select in client controls):
Codex: gpt-6.1-sol; reasoning effort high.
Claude Code: claude-opus-5-5; effort high; adaptive thinking.
These recommendations do not switch the actual runtime model or effort.
For corrective code work, inherit the affected phase/review profile when stronger than this default.

Read the Bootstrap, Master control, approved requirements, latest handover and the failed phase/review report. Fix the concrete blocking findings for the current stage.

Reproduce each finding, identify its cause, make the smallest coherent correction and preserve unrelated work, taxonomy, component identities and existing history. Use the selected phase's repository boundaries. Do not weaken authentication, remove meaningful tests, fabricate geometry/records or change acceptance expectations to make a check pass.

Run affected checks and the necessary regression cases. Update the phase evidence, acceptance matrix and handover. Report the finding IDs, changes, proof and remaining issues. Do not run or pass the failed review yourself; stop after the repair so that review is repeated independently before advancing. Do not deploy or run later feature phases automatically.
