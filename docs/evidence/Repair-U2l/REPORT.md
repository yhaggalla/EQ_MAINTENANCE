# Repair-U2l: U2-C15 model loading spinner

27 November 2026 (Asia/Colombo). This is local builder evidence only.

| Item | Detail |
| --- | --- |
| Run prompt | [Repair-U2l-loading-spinner-20261127.md](../../runs/Repair-U2l-loading-spinner-20261127.md) |
| User screenshot | [Repair-U2l-user-screenshot-20261127.png](../../runs/Repair-U2l-user-screenshot-20261127.png) |
| Decision | D-417 in [DECISIONS.md](../../DECISIONS.md) |
| Baseline | `0b75307` |
| Runtime | Claude Code builder subagent `eq-build-opus-high` (`claude-opus-5-5`, high). The orchestrator paused the run at the user's request and resumed it after a session restart. There was no fallback. |

The orchestrator saved this report from the builder's final hand-back, because the builder subagent was blocked from creating this file.

## What changed

### Loading

**Before:** while the 3D view loaded, the model area showed the Fleet card illustration of the equipment type, stretched over the whole area. The text "Loading the QC view" sat below it. A bottom notice, "Loading the crane model…", followed.

**Now:** one shared indicator, `ModelLoading`, covers the whole load:

1. The lazy viewer code and the scene/binding read, in a pending area the size of the viewer (`ModelAreaPending`).
2. The manifest and model download and parse, centred over the viewer stage, until the viewer is ready.

**What it looks like:**

- A small white pill with the app's spinner and the text "Loading 3D model…".
- Screen readers get `role=status`, `aria-live=polite` and `aria-busy`.
- With reduced motion or `motion=off`, the spinner does not turn.

This applies to QC and RTG. The error, no-WebGL and No visual notices are unchanged.

### Unavailable states

"3D unavailable" and "No verified model association" now show the compact cube icon in the U1 `vp-msg` card, for QC and RTG.

- **Unchanged:**
  - their texts;
  - the Retry button;
  - the Admin link.
- **ES:** it keeps "3D view not available in stage 1" with its type icon.

### Unchanged

- **Illustrations kept:** the Fleet cards and the equipment header keep their illustrations.
- **Helper removed:** `TypeThumbnail` is now unused and has been removed.
- **No other change:** API, data, viewer core, `documents/` and Portal.

### Files

- **Source:**
  - `src/eq-web/src/fleet/common.tsx`
  - `src/eq-web/src/qc/QcView.tsx`
  - `src/eq-web/src/fleet/EquipmentPage.tsx`
  - `src/eq-web/src/styles/app.css`
- **Tests:** `src/eq-web/src/qc/modelLoading.test.tsx` (new, 9 tests).
- **Walkthrough:** `tools/repair-u2l/verify-loading.mjs` (new).
- **Docs:**
  - `DECISIONS.md` (D-417)
  - `UX_SPEC.md` (s68)
  - `API_CONTRACT.md`
  - `TEST_REPORT.md`
  - `HANDOVER.md`
  - `IMPLEMENTATION_STATUS.md`

## Checks

All checks ran on isolated outputs under `tmp/repair-u2l/`, with the task LocalDB instance `EqU2lLoad`.

| Check | Result | Evidence |
| --- | --- | --- |
| `tools/validate.ps1 -IsolatedOutput tmp\repair-u2l`, `EQ_REQUIRE_SQL=1`, run through cmd redirection | **VALIDATION PASSED.** Backend: 414 tests (413 passed, 1 optional live-issuer skip, 0 failed); build 0 warnings. Web: typecheck, lint, **220/220** tests, isolated build, bundle guard. | [validation.log](validation.log) |
| The new unit tests against the `0b75307` source | 8 of 9 fail. The QC "No verified model association" case passes because QC already used the cube icon. | [unit-without-fix.txt](unit-without-fix.txt) |
| `tools/repair-u2l/verify-loading.mjs before` (HEAD build) | **8/8.** The illustration is reproduced while QC01 and RTG01 load, and in the RTG unavailable states. | [log](loading-before.log), [json](before.json) |
| `tools/repair-u2l/verify-loading.mjs after` | **41/41** | [log](loading-after.log), [json](after.json) |
| P10 bound-QC viewer walkthrough | **74/74**; no step changes needed | [log](p10-viewer-walkthrough.log), [json](p10-viewer-walkthrough.json) |
| Scene walkthrough | **42/42**; no step changes needed | [log](verify-scenes.log), [json](scene-walkthrough.json) |

### What the 41 after-checks cover

The test proxy delays the scene read, the manifest and the model file by 3 seconds each. A sampler records the model area on every animation frame and every 50 ms.

- **Loading, for QC01 and RTG01 at 1440 and 390 px:**
  - The indicator is centred during the binding read and during the model download. It has `role=status`, `aria-live=polite` and a turning spinner.
  - About 740 to 760 samples per run all show the indicator. None shows the illustration, an empty area or the old placeholder text.
  - The 3D view then renders and the indicator goes away.
  - There are no console errors.
- **Motion:** with `motion=off` (QC01) and reduced motion (RTG01), the spinner does not turn.
- **Unavailable states, at both widths:**
  - an RTG without an active binding;
  - an RTG and a QC without a verified model;
  - ES01.

  Each shows the compact icon and its message, with no illustration, no canvas and no console errors.
- **Fleet:** the Fleet cards keep their illustrations.

### Screenshots

There are 29 screenshots in [screens/](screens/).

## Notes and open points

- **Interrupted run:** a session restart stopped the first `before` run. Its partial log is kept as [loading-before-interrupted.log](loading-before-interrupted.log). Its database and storage were dropped with the AdminCli guard, and the repeat passed 8/8.
- **Timing failures:** in one cold full web unit run, 4 existing viewer tests failed on timing. Those files passed when run alone (39/39). Two repeat full runs and the validation run each passed 220/220.
- **Not run:**
  - anything against the user's preview or `EqMaintenanceDisposable_Local`;
  - any browser other than local SwiftShader Chrome;
  - the viewer's binding-read failure state in a browser (unit tests only).

## Cleanup

See [cleanup.log](cleanup.log).

- All task databases were dropped.
- LocalDB instance `EqU2lLoad` was stopped and deleted.
- No task ports or processes remain.
- `tmp/repair-u2l/` (gitignored) is kept for the independent check.
