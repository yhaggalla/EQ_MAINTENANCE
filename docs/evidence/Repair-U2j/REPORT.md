# Repair-U2j: U2-C13 card selection keeps the list

27 November 2026 (Asia/Colombo). Local builder evidence only.

- Run prompt: [Repair-U2j-card-selection-20261127.md](../../runs/Repair-U2j-card-selection-20261127.md)
- User screenshot: [Repair-U2j-user-screenshot-20261127.png](../../runs/Repair-U2j-user-screenshot-20261127.png)
- Decisions: D-412 to D-414 in [DECISIONS.md](../../DECISIONS.md)
- Baseline: `86eb873`
- Runtime: Claude Code builder subagent `eq-build-opus-xhigh` (`claude-opus-5-5`, xhigh), on the user's instruction "run in claude cli..". There was no fallback.

The orchestrator saved this report from the builder's final hand-back, because the builder subagent was blocked from creating this file.

## What changed

### Spare lines (U2-C13, D-412)

**Before:** with a 3D view, a click on a spare line selected the part, and the card reloaded for that part. QC01 went from 10 lines to 1, RTG01 from 3 to 1.

**Now:** the click still selects and frames the part exactly as D-409:

- the tree fit;
- Technical for internal parts;
- an unrelated isolation is left;
- the "At unit" anchor;
- No visual without a camera move.

The card keeps:

- its tab and list scope (whole equipment, or the earlier tree/3D selection);
- its search term and spare flag filter;
- its DOM, and so its scroll position.

The clicked line opens in place and is marked with `aria-current` and the U1 selected-tree pale gold with a gold edge. Clicking another line moves the selection and opens that line; only one line is open at a time.

### Project/special cards (U2-C13, D-412)

**Before:** job cards had no 3D selection at all.

**Now:** a card whose target is a part, submechanism or main mechanism of this equipment frames that target.

- You click anywhere on the card except the title link, which still opens the job.
- For the keyboard, the kind · target line is a button.
- The tab, the All / Open / Completed filter, the search and the list all stay as they were.
- Whole-equipment and fleet-wide jobs are not selectable.

### URL and history

- **`card` parameter:** a client-only parameter that holds the list scope, as `equipment` or `<main|sub|part|group>:<id>`. Unknown values are ignored.
- **Selections that still narrow** (user decision of 27 November 2026): the tree, a 3D pick or label, the breadcrumb, an area choice, Technical component links (D-413), Reset, and links from other pages (D-409).
- **Back trap fixed (D-414):** the viewer's automatic switch to Technical, and its isolation exit, now replace the history entry of the selection just made.
  - Before, a Technical-only part left two entries, so Back could never leave the part.
  - The first after run found this. A new unit test fails without the fix.

### No 3D view

This covers ES, equipment without a verified binding, and browsers without WebGL. A spare line only unfolds, and job cards have no 3D control.

### Files

- **Source:**
  - `src/eq-web/src/fleet/EquipmentPage.tsx`
  - `src/eq-web/src/fleet/CurrentPanel.tsx`
  - `src/eq-web/src/qc/QcView.tsx`
  - `src/eq-web/src/styles/app.css`
- **Tests:**
  - `src/eq-web/src/qc/cardSelection.test.tsx` (new, 9 tests).
  - `src/eq-web/src/qc/rtgView.test.tsx`: the No visual test asserts the kept list. It triggers its re-render with a search keystroke, because the card no longer reloads.
- **Walkthroughs:**
  - `tools/repair-u2j/verify-card.mjs` (new).
  - `tools/p10/workbook-checks.mjs`:
    - AM08-SPARE-OPEN asserts the kept group list and search.
    - AM09-RELOAD waits for the loaded workbook filter, to fix a timing race. Its assertions are unchanged.
- **Docs:** DECISIONS, UX_SPEC s66, DATA_CONTRACT s18.1, API_CONTRACT, TEST_REPORT, HANDOVER, IMPLEMENTATION_STATUS.
- **Not changed:** API, data, migrations, `documents/`, Portal.

## Checks

All checks ran on isolated outputs under `tmp/repair-u2j/` and the task LocalDB instance `EqU2jCard`. The Repair-U2i regression used `EqU2iByU2j`, because its script requires an `EqU2i*` name.

| Check | Result | Evidence |
| --- | --- | --- |
| `tools/validate.ps1 -IsolatedOutput tmp/repair-u2j`, `EQ_REQUIRE_SQL=1`, via cmd redirection | **VALIDATION PASSED.** Backend: 414 tests, 413 passed, 1 optional live-issuer skip, 0 failed; 0 warnings. Web: typecheck, lint, **208/208** tests, isolated build, bundle guard. | [validation.log](validation.log) |
| `tools/repair-u2j/verify-card.mjs before` (HEAD build) | **16/16.** Defect reproduced: QC01 10 lines → 1, RTG01 3 → 1; job cards select nothing. | [log](card-before.log), [json](before.json) |
| `tools/repair-u2j/verify-card.mjs after` | **68/68** | [log](card-after.log), [json](after.json) |
| First after run (before D-414 and the check corrections) | 58/68, kept as evidence | [log](card-after-run1.log), [json](after-run1.json) |
| P10 bound-QC viewer walkthrough | **74/74**. A first run stopped at 44/45 on the AM09-RELOAD timing race. | [log](p10-viewer-walkthrough.log), [json](p10-viewer-walkthrough.json), [first run](p10-viewer-walkthrough-run1.log) |
| Scene walkthrough | **42/42** | [log](verify-scenes.log), [json](scene-walkthrough.json) |
| Repair-U2i viewer walkthrough (regression) | **97/97** | [log](u2i-viewer-regression.log), [json](u2i-viewer-regression.json) |

### What the 68 after-checks cover

The checks ran for QC01 and RTG01, at 1440 and 390 px.

- **Spare-line click:**
  - It frames the part, and the card keeps every line (QC01 10, RTG01 3).
  - The clicked line opens and is marked.
  - The URL carries `card=equipment&focus=part`.
- **Another line, then Back and Forward:** another line moves the selection; Back and Forward restore the earlier and later selections (QC01).
- **Search and filter:** the search and the overdue filter stay after a click.
- **Project/special cards:**
  - A part card or a sub card frames its target, and the card list and filter stay.
  - Whole-equipment and fleet cards have no 3D control.
- **Tree selection:** it still narrows the card to the part.
- **Reset:** it clears the selection, `focus` and `card`, and the card shows every line, folded.
- **Scroll:** the card's scroll position and the clicked line's place in the card are kept.
- **RTG Flat:** a spare-line click selects the part in Flat.
- **Console:** there are no browser console errors.

### Corrections made after the first after run

These were wrong check criteria, not product changes:

- The close-up check now uses compact parts. A 100 m rope set is framed whole.
- The sub job check uses the fit target at the union centre.
- The scroll check compares the line's place inside the card, because the U1 breadcrumb row adds 27 px above the workspace on the first selection.

The Back failure was the real D-414 defect, and it is fixed in the product.

### Screenshots

The [screens/](screens/) folder holds 45 screenshots:

- `before-*`: before the fix;
- `after-*`: after the fix;
- `p10-*`: the P10 walkthrough captures.

## Open points

- **D-413:** the Technical tab's "Component positions" links still drill down to the part. This is the builder's call, and the user can extend U2-C13 to them.
- **Existing layout:** at 1920 px with Mechanisms expanded, the canvas extends under the side panel. This was noted in Repair-U2i and is unchanged.
- **Not run:**
  - anything against the user's preview (5174/5180/5310) or `EqMaintenanceDisposable_Local`;
  - any check outside local SwiftShader Chrome.

## Cleanup

See [cleanup.log](cleanup.log).

- All task databases were dropped.
- `EqU2jCard` and `EqU2iByU2j` were stopped and deleted.
- No task ports or storage folders remain.
- The preview ports keep their original PIDs.
