Runner: Codex CLI gpt-6.2-sol / high, started by the orchestrator | Repair-U2m review fixes

Builder in F:\CODEX\EQ_MAINTENANCE. The user is away; no interactive approval. Lane A (D-418): minimal tokens; reuse existing tests and checks.

Read only: docs/evidence/Repair-U2m/review-claude-20261128.md (findings 1–6) and docs/DECISIONS.md heading "2026-11-28 Repair-U2m focused review and user decisions" (authority), plus D-419..D-429 as needed. The working tree holds the uncommitted Repair-U2m changes: keep them.

Fix:
1. Finding 1: `.equipment-record-view` rows so the RTG/ES RecordsSummary stays inside the viewport at >=1280 px (e.g. `minmax(0,1fr) auto`, or 100% only when the model slot is the only child). QC layout must stay as now (both cards to the viewport bottom, canvas fix D-427 intact). Extend tools/p11/equipment-layout.mjs to cover RTG01 and one ES at 1440.
2. Finding 2 + decision: Jobs Export carries the active flag for overdue, dueSoon and notRecorded; with OK selected disable Export with a short title reason. No server change.
3. Finding 3 + decision: Jobs > Spare parts condition all-equipment view keeps one group header per equipment (original equipment order); order Overdue, Due soon, rest inside each group, keeping source order within each bucket; group counts/badges complete. Fix the test fixture expectation accordingly.
4. Finding 4 + decision: restore the D-377 equipment-card count chips (n registered / n overdue / n due soon) exactly as at HEAD, without the filter. Restore its CSS/tests; restore UX_SPEC wording for the chips.
5. Finding 5: the overdue pulse must not hide the D-412 selected marking (move the pulse to the li or exclude the selected/aria-current line).
6. Finding 6 + decision: "Not recorded" = no condition only (matches the server); a part with a condition but no prediction is OK. Update flagOf, counts and tests.
Also add a small unit test for the Admin-only legend (U2-C23).

Boundaries as in docs/runs/Repair-U2m-adjustments-20261128.md (isolated tmp/ outputs; never touch the user's preview 5174/5180/5310/5312 or its database/storage/API bin/obj/wwwroot; documents/, CICT-ENG_MAIN_PAGE, As-bulit drawing/, rtg-workbench/, artifacts/prototypes/p02-ui read-only; no network, deployment or secrets).

Checks: web unit tests, typecheck, lint, build; the layout check for QC01, RTG01 and one ES at 1440; refresh screenshots at 1440 of the equipment card (with chips) and the Jobs spare list (all-equipment, one flag selected) into docs/evidence/Repair-U2m/screens/ (replace stale ones).

Records: next D-numbers after D-429 under "2026-11-28 Repair-U2m review fixes" (one row each); amend the IMPLEMENTATION_STATUS Repair-U2m line and REPORT.md. Do not commit.

Final message: each finding with status, files, checks with counts.
