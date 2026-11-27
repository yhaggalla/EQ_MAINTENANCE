# Repair-U2k: U2-C14 Component positions keep the list

27 November 2026 (Asia/Colombo). This is local builder evidence only.

| Item | Detail |
| --- | --- |
| Run prompt | [Repair-U2k-component-positions-20261127.md](../../runs/Repair-U2k-component-positions-20261127.md) |
| Decisions | D-415 and D-416 in [DECISIONS.md](../../DECISIONS.md). U2-C14 supersedes D-413, which is marked superseded. |
| Baseline | `72c14de` |
| Runtime | Claude Code builder subagent `eq-build-opus-xhigh` (`claude-opus-5-5`, xhigh), started by the orchestrator. No fallback. |

The orchestrator saved this report from the builder's final hand-back, because the builder subagent was blocked from creating this file.

## What changed

### Component positions lines (U2-C14, D-415)

**Before (D-413):** clicking a Component positions link in a workbook group's Technical tab narrowed the card to that part. For example, QC01 "Trolley wheel" went from 8 lines to the part's own card, and the card jumped back to Spare part status.

**Now:** the lines use the U1 spare-line pattern: name, workbook row and chevron. With a 3D view, a click goes through the same `selectFromCard` route as a spare line (Repair-U2j, D-412).

- **Framing:** the part is selected and framed under the D-409 rules.
- **Card:** the card keeps:
  - the Technical tab;
  - the group list (`card=group:<id>`);
  - its search and scroll.
- **The clicked line:**
  - It opens in place and is marked with `aria-current` and the U1 pale gold.
  - One line is open at a time; clicking another line moves the selection.
  - Back and Forward follow the selection.
  - Clicking the open line folds it and keeps the selection.

**Shared code:** spare and component lines share one open-line hook (`useOpenLine`). The card handler `onSelectSpare` is renamed `onSelectPart`, because both kinds of line now use it. Nothing in the viewer changed.

**No 3D view:** without WebGL, a verified binding or a scene, a click only opens the line with the part's record. The URL and the list do not change.

**RTG and ES:** they have no component workbook, so they have no Component positions list.

**Unchanged:** the Mechanisms tree, a 3D pick or label, the breadcrumb, an area choice and links from other pages still narrow the card. This follows the user decision of 27 November 2026. Reset returns the card to the whole equipment and keeps the Technical tab.

### The part's technical data in the line (D-416)

The opened line shows the part's own Technical record, read-only. It uses the same part-scoped read and cache entry as the narrowed card, and it is fetched only while the line is open. The line shows:

- **Installed item.**
- **Specifications:** a folded disclosure with a count, for example "240 items".
- **Source documents:** a folded disclosure with a count, with View and Download kept.
- **Open in Jobs:** the part's exact history. Only EQ Jobs users who are not Management-only see it (D-357).

The specifications are folded because each QC01 part carries the same 240 model specifications as its group, and the tab already lists them below the lines.

### Files

- **Source:**
  - `src/eq-web/src/fleet/CurrentPanel.tsx`
  - `src/eq-web/src/fleet/EquipmentPage.tsx`
  - `src/eq-web/src/styles/app.css`
- **Tests:** `src/eq-web/src/qc/cardSelection.test.tsx`, with 3 new U2-C14 tests and 2 new `card=group:` resolution assertions.
- **Walkthroughs:**
  - `tools/repair-u2k/verify-components.mjs` (new).
  - `tools/p10/workbook-checks.mjs`: AM09-PART now asserts the U2-C14 behaviour.
- **Docs:**
  - DECISIONS
  - UX_SPEC s66 and the new s67
  - DATA_CONTRACT s18.1
  - API_CONTRACT
  - TEST_REPORT
  - HANDOVER
  - IMPLEMENTATION_STATUS
- **Not changed:** API, data, migrations, viewer, `documents/`, Portal.

## Checks

All checks ran on isolated outputs under `tmp/repair-u2k/` with the task LocalDB instance `EqU2kComp`. The regression runs used their own instances, `EqU2jByU2k` and `EqU2iByU2k`.

| Check | Result | Evidence |
| --- | --- | --- |
| `tools/validate.ps1 -IsolatedOutput tmp\repair-u2k`, `EQ_REQUIRE_SQL=1`, run through cmd redirection | **VALIDATION PASSED.** Backend: 414 tests, 413 passed, 1 optional live-issuer skip, 0 failed; build 0 warnings. Web: typecheck, lint, **211/211** tests, isolated build, bundle guard. | [validation.log](validation.log) |
| The 3 new U2-C14 unit tests against the `72c14de` source | All 3 fail; the 9 earlier tests in the file pass | [unit-without-fix.txt](unit-without-fix.txt) |
| `tools/repair-u2k/verify-components.mjs before` (HEAD build) | **4/4.** Drill-down reproduced at 1440 and 390 px: 8 lines become the part's own card, and the tab goes back to Spare part status. | [log](components-before.log), [json](before.json) |
| `tools/repair-u2k/verify-components.mjs after` | **40/40** | [log](components-after.log), [json](after.json) |
| P10 bound-QC viewer walkthrough | **74/74** | [log](p10-viewer-walkthrough.log), [json](p10-viewer-walkthrough.json) |
| Scene walkthrough | **42/42** | [log](verify-scenes.log), [json](scene-walkthrough.json) |
| Repair-U2j card walkthrough (regression) | **68/68** | [log](u2j-card-regression.log), [json](u2j-card-regression.json) |
| Repair-U2i viewer walkthrough (regression) | **97/97** on the repeat; the first run was 96/97 | [log](u2i-viewer-regression.log), [json](u2i-viewer-regression.json); first run [log](u2i-viewer-regression-run1.log) |

**First Repair-U2i run (96/97):** the job replacement-line framing check timed out once at 20 s. The URL already carried `mode=technical`, so the switch had happened. The failure did not reproduce on the repeat, and this run did not change that code path.

### What the 40 after-checks cover

The checks use QC01, workbook group "Trolley wheel" (8 positions), at 1440 and 390 px.

- **Framing and list:**
  - The part is framed close up.
  - The card keeps all 8 lines and the Technical tab.
  - The line opens and is marked.
  - The URL carries `part`, `focus=part`, `card=group:…` and `panel=technical`.
- **Part record in the line:** it matches the API part read.
  - Installed item.
  - 240 specifications.
  - Source documents (none linked in the demo seed).
  - The Jobs history link.
- **Specifications:** the folded specifications open in place.
- **Navigation:**
  - The breadcrumb follows the part.
  - Another line moves the selection.
  - Back and Forward restore the selections.
  - Reset returns to the whole equipment and keeps Technical.
- **Search, records-only part, tree and scroll:**
  - The search "Trolley wheel 02" stays after a click.
  - A records-only part shows No visual and the camera does not move.
  - A selection in the mechanism tree still narrows the card.
  - The scroll position (113 px) is kept.
- **RTG01:** it has no Component positions list.
- **Errors:** there are no console errors.
- **Without WebGL:** a click only opens the line, and the URL and the list do not change.

The demo seed links no source documents to QC01, so the View and Download actions inside a line were checked only by unit tests.

### Screenshots

20 screenshots are in [screens/](screens/):

- `before-*`
- `after-*`
- `p10-r04-*-component-line.png`

## Open points

- **Not run:**
  - nothing against the user's preview or `EqMaintenanceDisposable_Local`;
  - local SwiftShader and WebGL-disabled Chrome only.
- **Existing layout, unchanged:** at 1920 px with Mechanisms expanded, the canvas extends under the side panel.

## Cleanup

See [cleanup.log](cleanup.log).

- All task databases were dropped, including one leftover from an aborted first start, which was removed with the AdminCli `drop` guard.
- LocalDB instances `EqU2kComp`, `EqU2jByU2k` and `EqU2iByU2k` were stopped and deleted.
- No task ports or processes remain, and the preview ports kept their PIDs.
- `tmp/repair-u2k/` (gitignored) is kept for the independent check.
