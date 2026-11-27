Runner: Codex CLI gpt-6.2-sol / high, started by the orchestrator | Repair-U2m follow-up (U2-C20 amended)

Builder in F:\CODEX\EQ_MAINTENANCE. The user is away; no interactive approval. Lane A (D-418): minimal tokens, no new evidence matrix or verification script.

Read only: docs/DECISIONS.md entries "2026-11-28 U2 adjustments requested by the user (U2-C16..C25)", "Repair-U2m implementation" (D-419..D-428) and "2026-11-28 User correction to U2-C20 (flag filter location)"; docs/evidence/Repair-U2m/REPORT.md. The working tree holds the uncommitted Repair-U2m changes: keep them.

Task: move the D-423 counted flag filter (All, Overdue, Due soon, OK, Not recorded) from the equipment page Spare part status card (src/eq-web/src/fleet/CurrentPanel.tsx and related CSS) to the EQ Jobs tab's spare part condition list (src/eq-web/src/jobs/SparePartsPart.tsx). In the Jobs list: filter next to its search, counts scoped to the current list, ordering Overdue, then Due soon, then the rest (existing order inside groups). Remove the filter from the equipment card (keep its search, ordering and the D-424 overdue pulse unchanged). Update affected unit tests (move the filter tests to the Jobs list; do not weaken them).

Boundaries as in docs/runs/Repair-U2m-adjustments-20261128.md (isolated tmp/ outputs, never touch the user's preview 5174/5180/5310/5312 or its database/storage/API bin/obj/wwwroot; documents/, CICT-ENG_MAIN_PAGE, As-bulit drawing/, rtg-workbench/, artifacts/prototypes/p02-ui read-only; no network, deployment or secrets).

Checks: web unit tests, typecheck, lint, build; one 1440 px screenshot of the Jobs spare part list with the filter into docs/evidence/Repair-U2m/screens/.

Records: next D-number after D-428 under a new heading "2026-11-28 Repair-U2m follow-up" (one row: what, why, files); amend the IMPLEMENTATION_STATUS Repair-U2m line and REPORT.md (C20 location); UX_SPEC only where it described the card filter. Do not commit.

Final message: changes, files, checks with counts.
