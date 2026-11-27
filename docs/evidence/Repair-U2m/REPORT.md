# Repair-U2m — builder report

28 November 2026 (Colombo) · Codex CLI `gpt-6.2-sol / high` · Lane A (C25 was read-only). **U2 not approved.**

| Item | Local result | Main files |
| --- | --- | --- |
| U2-C16 | Technical values and source lines wrap inside the details card. | `src/eq-web/src/styles/u1/equipment-dashboard.css` |
| U2-C17 | Desktop model and details cards fill the space to the viewport bottom; phone keeps the stacked viewer and Details drawer. | `EquipmentPage.tsx`, `equipment-dashboard.css` |
| U2-C18 | Jobs and the history drawer share one 11-column revision table. Installation periods and Before are gone; the drawer table scrolls horizontally. | `SparePartsPart.tsx`, `equipment-dashboard.css` |
| U2-C19 | Jobs spare register and job replacement-line part names are plain text. Equipment-card picks retain their existing 3D behavior. | `SparePartsPart.tsx`, `JobDetailPage.tsx` |
| U2-C20 (D-429, D-431–D-435) | Jobs counts follow equipment/type/search; Overdue, Due soon and the rest are ordered within each equipment. Not recorded means no condition. Export carries the flag, except OK disables Export. The equipment card keeps display-only count chips and search. | `SparePartsPart.tsx`, `CurrentPanel.tsx`, `EquipmentPage.tsx`, `equipment-dashboard.css` |
| U2-C21 | Unselected overdue headers reuse the Fleet isolated 2.5-second pulse; the selected line keeps its marking. Reduced motion, `motion=off`, and Pause disable visible motion. | `eq-fleet.css`, `EquipmentPage.tsx` |
| U2-C22 | Open history follows spare selections and dismisses when the current part has no register record or the existing Jobs history endpoint returns no revisions, including with WebGL unavailable. | `EquipmentPage.tsx`, `CurrentPanel.tsx`, `SparePartsPart.tsx`, `cardSelection.test.tsx` |
| U2-C23 | The existing Admin feature gates the model legend disclosure; no authorization changes. | `QcView.tsx`, `EquipmentPage.tsx` |
| U2-C24 | Model grid shrinks to its assigned column; Three.js resizes only the canvas drawing buffer, not its CSS width. | `equipment-dashboard.css`, `viewerCore.ts`, `tools/p11/equipment-layout.mjs` |
| U2-C25 | QC01: 400 of 575 leaves are Excel-flagged. No missing or extra workbook items. | [Excel tally](excel-tally.md); no data, mapping, or source changes |

## Regression evidence

- Reproduced C24 against the previous isolated build: at 1440 px the assigned column ended at x=1048, but the canvas/stage ended at x=1216, past the details card's x=1062 start. The renderer was already observing and correctly sizing to its host; its inline canvas width fed the grid's intrinsic minimum, so resetting the camera did not correct the width. The regression failed at the first tree-pick geometry assertion.
- After the change, the canvas/stage ends at x=1047 after both the tree pick and Reset at 1440 px; both cards end at y=960 in the 1440×960 test. At 390 px the canvas ends at x=377 within the viewport. The Technical check also tests a deliberately unbroken source string at both widths.
- D-429 moves the flag assertions to the Jobs register (`jobs.test.tsx`, `tools/p11/equipment-layout.mjs`); `repairU2c.test.tsx`, `cardSelection.test.tsx` and `tools/repair-u2j/verify-card.mjs` retain card search/selection checks. No schema, API, reference-data, or authorization change.

## Initial checks (before the D-429 correction)

- Web unit suite: **221/221 passed** in 19 test files. Typecheck, ESLint and isolated production build passed; Vite emitted its chunk-size advisory. `git diff --check` and Node syntax checks of the two touched verification scripts passed.
- Authenticated Chrome: four groups passed — 400/575 live API match; tree pick and Reset at both widths with Technical wrapping; all five flag choices and counts, stable order and motion settings; both history surfaces, drawer follow/close, Jobs register plain text and Admin versus EQ Team legend gating. Eight screenshots: six at 1440 px and two at 390 px (layout only).
- Used the existing isolated backend build and a dedicated LocalDB instance. The harness dropped the disposable database and removed its storage; `EqU2mRepair` was stopped/deleted and all three task ports were clear. No backend rebuild or `tools/validate.ps1` run was needed because backend code and app data were unchanged.

## D-429 follow-up checks

- Web: **222/222 tests passed** in 19 files; typecheck, ESLint, isolated production build, `git diff --check` and both existing scripts' Node syntax checks passed. Vite retained its chunk-size advisory.
- Authenticated 1440 × 960 Chrome on the isolated build: all five Jobs choices and row order match the QC01 API results (All 10, Overdue 2, Due soon 1, OK 4, Not recorded 3). Search adjacency and search-scoped counts are covered by the Jobs unit test. One screenshot: [Jobs spare flags](screens/jobs-spare-flags-1440.png).
- The task's disposable database and storage were removed, LocalDB instance stopped/deleted and task ports cleared. User preview untouched. The screenshot was superseded by the review-fix run below.

## Review fixes (D-430–D-436)

- **1:** Reserved a Records summary track for RTG/ES; retained QC's full-height cards and D-427 canvas sizing. **2–3:** Jobs export respects the supported flags, disables OK, and keeps a single header and complete shown counts/badges per equipment. **4–5:** Restored display-only count chips and excluded selected rows from the overdue pulse. **6:** Not recorded means no condition; missing prediction alone is OK. Added positive and negative Admin legend unit cases.
- **Web:** 224/224 tests in 19 files; typecheck, lint, isolated build, both touched browser scripts' syntax checks and `git diff --check` passed. Vite retained its chunk-size advisory.
- **Isolated authenticated Chrome:** QC01, RTG01 and ES01 passed at 1440×960; QC canvas pick/Reset and Technical wrapping also passed at 390 px. Count chips, selection versus pulse and all five flag choices passed. All-equipment Overdue showed 2 rows in 1 matching demo group and its Export href carried `flag=overdue`. The unit fixture covers the two-equipment grouping and the disabled OK export. Refreshed [equipment card](screens/spare-status-1440.png) and [all-equipment Jobs with Overdue selected](screens/jobs-spare-flags-1440.png).
- Disposable database and storage dropped/removed; task LocalDB and ports cleared. No backend or data changes, preview changes, deployment or commit.

## Open questions

- None in the Excel reconciliation: the corrected workbook is the app's source. The original differs in 8 names and 18 hierarchy paths across 19 rows; those differences are enumerated in the tally, and none remain against the corrected copy.
- Focused re-check, independent review and the U2 repeat are still due. No commit, preview change, or deployment.
