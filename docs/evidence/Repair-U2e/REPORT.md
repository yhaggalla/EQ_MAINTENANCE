# Repair-U2e report (U2 parity review repeat N1: consecutive Escape bypassed the unsaved-changes guard)

**Outcome: repair completed locally - builder evidence only. N1 is fixed: on a dirty Add special job or Edit job form every Escape now alternates between the form and "Discard unsaved changes?", the form never closes without the guard, and "Add special job" / "Edit" keep opening afterwards. Real-input check in headless Chrome 22/22 PASS (the same check on the unfixed build: 11 FAIL). Acceptance matrix 89 PASS / 6 BLOCKED / 2 NOT RUN / 0 FAIL. N2 accepted by the user, unchanged. U2 remains NOT APPROVED. Nothing committed; P12 not started.** A short focused re-check follows separately. This report does not pass its own work.

Run prompt: [Repair-U2e-n1-escape-20261124-2327.md](../../runs/Repair-U2e-n1-escape-20261124-2327.md). Failed report repaired: [U2 parity review repeat](../U2-parity-review/repeat-20261124-2250.md), finding N1. User decision: DECISIONS "2026-11-24 User decisions on the U2 parity review repeat" (fix N1, accept N2). Decisions D-382..D-384. Acceptance matrix: [acceptance-matrix.md](acceptance-matrix.md).

Runtime: Claude Code CLI `claude-opus-5-5` / high (stated by the user for this session), one session; no subagent, fallback or escalation.

## Finding, reproduction and cause

| Item | Detail |
| --- | --- |
| N1 (Medium) | Three consecutive Escapes on a dirty Add special job / Edit job form closed the form's `<dialog>` natively past the guard; the guard stayed `open` inside the closed form (invisible), React still held the form open, and "Add special job" / "Edit" did nothing until the user left the tab |
| Reproduced | Yes, with real input on a SPA build of HEAD `168b130` (unfixed code, same backend): [real-input-escape-baseline-HEAD.json](real-input-escape-baseline-HEAD.json) - Escape 3 closed the form natively (`ADD-esc3`/`EDIT-esc3` FAIL), the guard was nested inside the form (`*-esc1` FAIL), "Add special job" / "Edit" did not open again (`*-reopen` FAIL); 11 of 22 checks FAIL |
| Cause | The shared `Dialog` (`src/eq-web/src/ui/u1.tsx`) handled Escape only through the native `cancel` event. Chrome's close watcher lets a page prevent `cancel` once without new user activation; the next Escape closes the `<dialog>` natively. Nothing told React, so DOM and state diverged. `DiscardDialog` was rendered inside the form's `<dialog>`, so it went invisible with it. The U1 prototype (`dialogs.js` `trapFocus`) handles Escape on `keydown` (`preventDefault` + `stopPropagation`), so the close watcher never runs, and its `confirmDialog` is appended to `document.body` |

## Change (front end only)

- `src/eq-web/src/ui/u1.tsx`, shared `Dialog` (D-382):
  - Escape is handled on the dialog's `keydown` like the prototype: `preventDefault` + `stopPropagation` + `onClose`. An Escape already handled by an inner control (`defaultPrevented`) or during IME composition is left alone. Page-level Escape handlers (equipment Details drawer, TV modes) still do not see an Escape that a dialog took.
  - Safety net: a `cancel` that is still cancelable is prevented and calls `onClose` (as before); an uncancelable `cancel` is left to the `close` handler. If the element closes natively while the component is still mounted, it is re-opened (`showModal`), focus goes back to the last focused control inside it, and `onClose` is called, so `onClose` decides (close, or keep open behind the guard). DOM and React state can no longer diverge.
  - Unmount behaviour unchanged: the element closes and focus returns to the opener.
- `src/eq-web/src/jobs/JobDialogs.tsx`, `DiscardDialog` (D-383): rendered through `createPortal` to `document.body`, a sibling of the form's dialog, as the prototype's `confirmDialog`. Markup, wording, focus (Keep editing) and actions unchanged.
- No change to the Resolve dialog (N2 accepted), to any other dialog's code, to the API, data, permissions or styles.

Every other shared-`Dialog` user (Verify model association, Retire, FAC Update progress / Put on hold / Add FAC job / Edit FAC job, Admin correction, Update progress / Complete job, Cancel / Reopen job, Add spare part, Update condition, Update status, Set/Change value, Resolve source conflict) passes a plain close callback: Escape still closes it once and focus returns to the opener (unit test with two open/close cycles; real-input check `OTHER-*` on "Cancel..."; P07/P09/a11y walkthroughs).

## Tests and checks (D-384; actual results)

All runs used isolated outputs (D-352) under `tmp/repair-u2e/out/validate`, the task-owned LocalDB instance `EqU2eRepair`, one marked disposable database per run, task ports only (5386/5387 and the walkthroughs' own, 5487-5489 with CDP 9487/9489 for the real-input check) and headless Chrome resolving loopback only. One check at a time, 23:35-23:55 Asia/Colombo.

| Check | Result |
| --- | --- |
| New unit tests `src/eq-web/src/repairU2e.test.tsx` (4) | Pass on the fix; **all 4 fail** on the unfixed `u1.tsx`/`JobDialogs.tsx` (checked by swapping the two files back temporarily). Keydown Escape: default prevented, propagation stopped, `onClose` once, dialog kept open, other keys / handled Escape ignored; native close while mounted re-opens and calls `onClose`, uncancelable `cancel` deferred; a closing dialog closes on Escape and returns focus (two cycles); Add special job Escape x4 alternates guard / form with the guard a child of `document.body`, a native close re-opens and asks again, Discard closes, "Add special job" opens again |
| Existing F7 test (`repairU2c.test.tsx`) | Unchanged, passes |
| Isolated validation ([log](logs/validate-final.log)) | **VALIDATION PASSED**: build 0 warnings / 0 errors; Domain 68/68, Application 35/35, SharedAuthCompatibility 14 + 1 optional live-issuer skip, Architecture 10/10, API/SQL integration 276/276 with `EQ_REQUIRE_SQL=1`; web typecheck, lint, **186/186** unit tests (182 + 4 new), build and bundle guard (5 files, 0 failures). A first attempt failed only on lint (`no-useless-assignment` in the new test); fixed and rerun in full |
| Real-input check ([result](real-input-escape.json), script `tools/repair-u2e/probe-escape.mjs`) | **22/22 PASS.** Real mouse (`Input.dispatchMouseEvent`) and keys (`Input.dispatchKeyEvent`). Add special job and Edit job each: opens; Escape 1 guard (sibling of the form, Keep editing focused, form open); Escape 2 form with the typed text; Escape 3 guard again; Escape 4 form; rapid Escape x10 ends on the form with the text and no guard; Discard closes both; the opener opens it again; a pristine form closes on one Escape with focus back on the opener. "Cancel..." (no guard): Escape closes it, focus returns to "Cancel...", it opens again. No page errors. Database dropped |
| Same check on the unfixed build ([result](real-input-escape-baseline-HEAD.json)) | 11/22 FAIL, matching N1 (see above). Its `OTHER-esc` focus miss happened after the run was already in the N1 state (an Edit form still held open by React), so it is a consequence of N1, not a separate difference |
| U1 prototype, same keys (reference, in both result files under `prototypeAdd`) | Escape 1/3 guard, 2/4 form, as the fixed app |
| P07 EQ work walkthrough ([result](walkthroughs/eq-work/result.json), [log](walkthroughs/eq-work.log)) | **27/27 PASS**, database dropped |
| P09 dashboards walkthrough ([result](walkthroughs/dashboards/result.json), [log](walkthroughs/dashboards.log)) | **54/54 PASS**, database dropped |
| Accessibility audit ([result](walkthroughs/a11y/result.json), [log](walkthroughs/a11y.log)) | **20/20 PASS**, 48 pages, 0 rule violations, database dropped |
| Acceptance matrix ([acceptance-matrix.md](acceptance-matrix.md)) | 97 cases: **89 PASS, 6 BLOCKED, 2 NOT RUN, 0 FAIL** (unchanged). Rerun here: validation, P07, P09, accessibility; every other result is read from Repair-U2d, Repair-U2c, Repair-U2b, Repair-U2 or P11 and marked "not rerun". The generator writes this run's instance name into the Environment column of every row, also for rows read from earlier folders |

Not run (per the run prompt): TV soak, performance, other walkthroughs.

## Remaining issues

- N2 (Jobs "Resolve..." for a D-380 condition-only conflict): accepted by the user as a difference, not changed.
- Earlier open items unchanged (wall-display PC for OPS03/Q3, sample population, three.js workaround recheck).

## Files changed

- Web: `src/eq-web/src/ui/u1.tsx` (shared `Dialog`), `src/eq-web/src/jobs/JobDialogs.tsx` (`DiscardDialog` portal).
- Tests: new `src/eq-web/src/repairU2e.test.tsx`.
- Tooling: new `tools/repair-u2e/probe-escape.mjs`.
- Docs: `DECISIONS.md` (D-382..D-384), `IMPLEMENTATION_STATUS.md`, `HANDOVER.md`, `CLAUDE.md`, `AGENTS.md`, this folder.

## Steps for the user's running preview (not executed)

After the orchestrator commits: stop the Portal preview (`./scripts/portal-local.ps1 stop` in `F:\CODEX\CICT-ENG_MAIN_PAGE`), start it again with `-WithEq` (rebuilds the EQ SPA; no migration), enable EQ under Portal Admin > Applications, then in EQ Jobs > Projects / Special type in Add special job and press Escape several times: the guard and the form alternate, and the button keeps working.

## Resources

Task-owned only: LocalDB instance `EqU2eRepair` (created 23:35; every run's database dropped by its driver; 0 user databases at the end; stopped and deleted), scratch `tmp/repair-u2e/` (gitignored: isolated build `out/validate`, the unfixed baseline SPA `out/baseline-webroot`, console logs, the lint-failed first validation log; do not commit). The unfixed baseline was built by restoring the two HEAD files temporarily and copying the fixed files back (`git diff --stat` checked afterwards). The integration tests created `%TEMP%\eq-*` folders through the existing fixtures (same pattern as earlier runs; left in place). The user's Portal preview (5174/5180/5310), prototype server 5312, `EqMaintenanceDisposable_Local`, its storage, `src/Cict.EqMaintenance.Api` bin/obj/wwwroot, the Portal repository, `documents/`, `As-bulit drawing/` and the prototype folder were not touched (the prototype was only served read-only on task port 5489). No network, deployment or secret.
