# Admin rearrangement - Stage B report (navigation and usability fixes)

Date: 5 December 2026. Runner: Claude subagent eq-build-sonnet-high (claude-sonnet-5-5, high). Lane B (D-418). Run prompt: `docs/runs/Admin-rearrange-StageB.md`.
Decisions D-555..D-558, requirement U2-C70. Nothing was committed. Stage C (Org chart) was not started; U2 stays NOT APPROVED.

## What changed (web only)

No change to the API contract, schema, migrations, auth, import, approval or binding logic. Files under `src/eq-web/src/`:

- `admin/OtherPages.tsx`: new menu data (`ADMIN_NAV`) and `AdminLayout` (groups EQ setup / FAC setup / People & access, highlight by path with "also" prefixes, `AdvancedGroup` sub-group with local storage in try/catch, auto-open on its page); `SpecificationsRedirect` honours `?model=<id>`; `AuditPage` rewritten (infinite query on the server `nextCursor`, named loading, empty, error with Try again, failed next page keeps loaded rows, filter in `?action=` with Apply / Clear); Access matrix change history: loading label and error with Try again; Spare parts: one sentence naming the EQ settings form.
- `admin/EquipmentPages.tsx`: "Main-part positions" and "Model bindings" links in the equipment row (verified model only, `?equipment=<id>`); "All equipment" link on both editor pages.
- `admin/ModelPages.tsx`: page title Models and specifications; Specifications link per model; third tab renamed Specifications; QC / RTG model switcher (`ModelSwitcher`) on the Specifications tab; tab strip now uses the existing `subtabs` class (it used the Admin menu class `admin-subnav`, which has no tab style); card heading "Specifications (source parameters)"; type name in the model line.
- `admin/ComponentHierarchyPage.tsx`: sentence in the page head and the label "QC part workbook import:" before its button.
- `fac/FacAdminPages.tsx`: page titles "Manage FAC jobs" and "Advanced import and history".
- `styles/u1/app.css`, `styles/u1/v2.css`: Advanced sub-group (flattened below 900 px), `.model-switch`, `.model-tabs`, wrapping row actions.
- Tests: `repairU2c.test.tsx` (menu labels updated), new `admin/adminRearrange.test.tsx` (47 tests).
- Records: `docs/DECISIONS.md` (D-555..D-558, amends D-359 and D-375), `docs/IMPLEMENTATION_STATUS.md`, `docs/HANDOVER.md`.
- Run helper (git-ignored): `tmp/admin-stageB/stageB.mjs`, its `report.json` and the isolated web build `tmp/admin-stageB/webroot`.

Every `/admin/...` address stays or redirects exactly as before (no address changed), so the rule "equipment selection stays in the URL" needed no new redirect.

## Checks and results

| Check | Result |
|---|---|
| Web vitest (full) | 26 files, 341 / 341 passed (294 before; 47 new in `adminRearrange.test.tsx`). `repairU2c.test.tsx` 346-355 updated to the new ten labels. |
| New tests cover | menu groups and labels; entries open and highlight; Equipment highlight on positions / bindings; Advanced closed by default, open on click, remembered, auto-open on its page, works without storage; equipment row links (verified only) and the page they open; Models and specifications title, per-model link, switcher and QC default, `?model=`, tab strip; Audit loading / empty / error + retry / Load more with cursor / failed Load more / filter in address and read back; Access change-history error and loading; visible labels; each redirect (10) and each old address (12); unknown address; non-Admin denied. |
| `tsc --noEmit` | pass |
| `eslint .` | exit 0, no output |
| Web build (`vite build`, scratch output) | pass; `check-bundle` on that output: 5 files, 0 failures |
| .NET `dotnet test --solution` (default instance) | 482 total, 313 passed, 0 failed, 169 skipped: the default LocalDB refused ("LocalDB disposable database unavailable: SqlException"), so every SQL test skipped |
| .NET with task LocalDB `EqAdminStageB` and `EQ_REQUIRE_SQL=1` | 482 total, 481 passed, 0 failed, 1 skipped (`LiveIssuerTokenTests`, needs `EQ_P05_LIVE_TOKENS`), 9 min 57 s. A first attempt with a 590 s shell timeout was cut off at 480 passed / 0 failed and was repeated without a timeout to get this complete result. No C# file was changed in this stage. |

## Browser results (real host, disposable database on task LocalDB `EqAdminStageB`, synthetic users; script `tmp/admin-stageB/stageB.mjs`)

- Menu: headings EQ setup / FAC setup / People & access; ten links in the target order; Advanced closed by default (list hidden), opens on click (`localStorage eq-admin-advanced-open` = 1), remembered after reload, closes again (= 0).
- Each of the ten entries opens its page (h1 checked) and is the only highlighted entry.
- Equipment row: QC and RTG rows with a verified model show both links (ES rows without a model show neither). From QC01 "Main-part positions" opens `/admin/eq/positions?equipment=<QC01 id>` with 551 positions and Equipment highlighted; "Model bindings" opens `/admin/eq/scene-bindings?equipment=<QC01 id>` with the 3D model binding card.
- Models and specifications: `/admin/eq/parameters` lands on the QC (J526A) model's Specifications tab; switcher shows "QC CICT-J526A-STS" (current) and "RTG CICT-ZP12-1874-RTG-PROVISIONAL"; tabs Position templates / Applicability / Specifications; Models and specifications is the highlighted entry. Choosing RTG opens that model's Specifications (0 major parameters rows, which is the data).
- Audit history: loaded (100 rows, "100 entries shown; more are available"), Load more gave 200 rows with another page still available; filter `access.hierarchy` put `?action=access.hierarchy` in the address (5 rows); filter with no match showed the empty message and Clear filter; with the audit request blocked the error appeared after the app's normal retries with a Try again button, and after unblocking Try again loaded the table. Audit history highlighted.
- Access matrix change history, request blocked: a real error ("The server could not be reached. ... (network_error)") with Try again, not "No changes recorded".
- Saves persisted after reload: Equipment details name (QC01) "Stage B check name"; Spare parts EQ settings due-soon 90 to 45; FAC Lists and settings dashboard refresh 60 to 90. (Seeded demo database, deleted afterwards.)
- Old addresses: `/admin`, `/admin/eq`, `/admin/eq/bindings?equipment=<id>` (query kept), `/admin/eq/catalog`, `/admin/eq/parameters`, `/admin/fac`, `/admin/fac/lists`, `/admin/eq/cmms`, `/admin/eq/sync` redirect to the expected place; positions, scene-bindings, audit?action=, fac/import still open; an unknown Admin address is "Page not found".
- Roles: EQ Team and Management on a direct `/admin/...` link see "This tab is not available for your role", no Admin menu and no Admin top-bar link; `GET /admin/audit` as EQ Team is 403. The two console "403" lines in the run are these expected denials.
- 390 px: the Advanced toggle is hidden, its list is `display: contents`, Mechanism catalogue is visible as a normal item in the scrolling row; no horizontal page overflow (document width 390).
- Cleanup: disposable database dropped, temporary storage removed (harness summary `dropped: true`, `storageRemoved: true`); task LocalDB instance `EqAdminStageB` deleted after the .NET run.

## Captures (this folder; 1440 px unless named 390)

`menu-advanced-closed-1440`, `menu-advanced-open-1440`, `menu-advanced-closed-390`, `menu-scrolled-end-390` (menu row end: People & access, Access matrix, Audit history), `equipment-row-links-1440`, `equipment-row-links-390`, `positions-from-row-1440`, `models-list-1440`, `specifications-switcher-qc-1440`, `specifications-switcher-rtg-1440`, `specifications-switcher-qc-390`, `audit-loaded-1440`, `audit-loaded-390`, `audit-empty-1440`, `audit-empty-390`, `audit-error-1440`, `audit-error-390`, `access-change-history-error-1440`, `spare-parts-1440`. The menu-open and menu-closed 1440 shots are full-page (the register is long).

## Not verified / limits

- The 390 px Advanced "open" state is the same as closed by design (flattened); no separate capture.
- The Advanced open state at 1440 px after a reload was verified by value (aria-expanded and storage), not by a second screenshot.
- `tools/repair-u2c/probe-parity.mjs` (reads the menu labels against the U1 prototype) and `tools/p11/a11y-audit.mjs` were not run; the first will report a label difference by design.
- Not tested with a screen reader; keyboard use relies on native links and a button with `aria-expanded` / `aria-controls`.
- Equipment without a verified model have no way to the positions page except the equipment record (unchanged; the record holds the same panel).

## Known test gaps from Stage A that this stage does not close

1. The QC / RTG import confirmation guards: no test for `qc_workbook_changed` / `rtg_workbook_changed` / `..._workbook_missing_equipment`, nor a web test that "Confirm import" is disabled for missing assets.
2. Settings that feed Fleet and the Dashboard: no test that a changed EQ due-soon window changes a Fleet flag, or that a changed FAC setting changes the Dashboard answer (only save and read-back are tested; this run confirmed save and reload by hand).

## Open

- Stage C: Org chart and its menu entry; the Engineering hierarchy panel stays on the Access matrix page until the user decides.
- Nothing stopped for a non-web change.
