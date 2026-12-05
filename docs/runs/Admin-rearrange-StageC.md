# Admin rearrangement - Stage C (Org chart)

Runner: Claude builder subagent (Sonnet 5.5, high). Date: 5 December 2026. Lane B (D-418). Runs before the U2 repeat
walkthrough. U2 stays NOT APPROVED; do not change that status.

Read first: `docs/evidence/Admin-rearrange/stage-A/STAGE_A_REPORT.md` section 4 (Org chart feasibility),
`docs/evidence/Admin-rearrange/stage-B/STAGE_B_REPORT.md`, `src/eq-web/src/approvals/HierarchyPanel.tsx`,
`src/eq-web/src/admin/OtherPages.tsx`, and the server side of `/admin/access/hierarchy`
(`src/Cict.EqMaintenance.Api/Endpoints/ApprovalEndpoints.cs` near line 30, `ApprovalWork.cs` near lines 147-176).

## User decisions (5 December 2026)

- Source: the stored Engineering hierarchy that the existing `GET /admin/access/hierarchy` returns. No new table,
  endpoint, migration or Access matrix feature.
- Structure shown: Engineering > HOD > EQ Section Head and FAC Section Head > Users of each section. A position with
  nobody assigned is shown as Vacant.
- Audience: Admin only, both to view and to edit. The existing server policy on `/admin/access/hierarchy`
  (`EqFeatures.AdminAccess`) is the server-side control; confirm it covers both the read and the write and do not
  weaken it.
- The Engineering hierarchy panel moves from the Access matrix page to the new Org chart page. It is edited in one
  place only.

## Rules

- Web-only: change files under `src/eq-web/` and the project records only. If the stored data cannot express the
  structure above, or any API, schema, auth or approval change turns out to be needed, stop and report it; do not make
  it.
- `documents/`, `As-bulit drawing/` and `F:\CODEX\CICT-ENG_MAIN_PAGE` are read-only. No deployment, no shared or
  production SQL, no printed secrets, no contact with zmms.lk.
- Disposable local data only; a task-owned LocalDB instance is allowed if the default refuses (D-346), deleted
  afterwards.
- Do not commit. The orchestrator checks and commits.
- Reuse the app's existing typography, compact controls, focus styles and dialogs. No new design language, no chart
  library.

## Build

1. Menu: add Org chart as the first entry under People & access, before Access matrix and Audit history. Route
   `/admin/access/org-chart` (or the closest fit to the existing route pattern). It is highlighted when open.
2. The chart: a simple, readable tree built with HTML and CSS. Show each person's display name and assigned level.
   Show Vacant for HOD, EQ Section Head and FAC Section Head when unassigned, and "No users assigned" for an empty
   section. People with no level or section assigned are listed in a separate "Not assigned" group so nobody
   disappears. It must be usable by keyboard and screen reader (a nested list with proper labels is enough) and at
   390 px without page overflow.
3. Assignment: move the existing Engineering hierarchy editing to this page and reuse its workflow unchanged: the same
   `PUT /admin/access/hierarchy/{id}`, the version check, the required reason and the audit entry. A stale write shows
   the existing conflict message and reloads the current data. Do not change the rules about who may hold which level
   (Portal role ceilings stay as the server enforces them).
4. The Access matrix page no longer shows the hierarchy panel; it shows one short line linking to Org chart. Any
   existing link or text elsewhere that points users to the hierarchy on the Access page is updated.
5. Loading, empty, error and retry states for the chart, as done for Audit history in Stage B.

## Tests

- Web tests for: the menu entry and route; the tree with assigned, vacant and not-assigned cases; an assignment with a
  reason; a missing reason being refused; a stale write; the error and retry states; the Access matrix page linking to
  Org chart and no longer holding the panel; a non-Admin being denied on the direct link.
- Update the tests that pin the menu labels (`repairU2c.test.tsx`, `adminRearrange.test.tsx`) and any existing test of
  the hierarchy panel's location.
- Run the full web test suite, the type check, the lint and the web build. Run the API tests once to confirm they stay
  green.

## Browser checks (disposable data)

- As Admin: the chart shows; make one assignment with a reason, reload, confirm it stayed and an audit entry exists in
  Audit history; attempt a stale write (two sessions or a changed version) and confirm it is refused.
- As EQ Team, Management and a Section Head: no Org chart entry, the direct link is denied, and both
  `GET /admin/access/hierarchy` and `PUT /admin/access/hierarchy/{id}` return 403.
- Approvals still route to the right Section Head after the assignment (one check on the Approvals screen).
- Captures at 1440 px and 390 px: the chart with a vacancy, the assignment dialog, the conflict message, the Access
  matrix page with its link. Save under `docs/evidence/Admin-rearrange/stage-C/`.

## Records

- `docs/DECISIONS.md`: new entries from the next free D number for the Org chart decisions above; next free U2-C number.
- `docs/IMPLEMENTATION_STATUS.md`: one entry. `docs/HANDOVER.md`: correct the Admin description.
- `docs/evidence/Admin-rearrange/stage-C/STAGE_C_REPORT.md`: what changed (files), test and build results with counts,
  browser results, the captures, anything not verified, anything left open.

## Final message

The report path, a summary of at most 15 lines, the test and build counts, anything that failed or was not verified,
and any place where you stopped because a non-web change was needed.
