# Admin rearrangement - Stage C report (Org chart)

Date: 5 December 2026. Runner: Claude subagent eq-build-sonnet-high (claude-sonnet-5-5, high, per agent definition). Lane B (D-418). Run prompt: `docs/runs/Admin-rearrange-StageC.md`.
Decisions D-559..D-563, requirement U2-C71. Nothing was committed. U2 stays NOT APPROVED.

## What changed (web only)

No change to the API contract, schema, migrations, auth, import, approval or Access matrix logic. Files:

- `src/eq-web/src/admin/OrgChartPage.tsx` (new): the Org chart page. Reads `GET /admin/access/hierarchy`; draws Engineering > HOD > EQ Section Head / FAC Section Head > users of each section as nested lists; Vacant, "No users assigned", **Not assigned** and **Inactive profiles** groups; "Find a profile" filter; Edit dialog reusing the old workflow (`PUT /admin/access/hierarchy/{id}` with section, level, version, required reason); saved message; on a 409 the chart reloads and the open form shows the stored assignment; named loading, empty, error + Try again, and refresh-failed notice. Exports `buildOrgChart` (pure grouping, tested).
- `src/eq-web/src/approvals/HierarchyPanel.tsx`: deleted (moved into the new page).
- `src/eq-web/src/admin/OtherPages.tsx`: menu entry **Org chart** first under People & access; `except` rule so Access matrix is not highlighted on the Org chart address; `AccessPage` no longer renders the panel and shows one line linking to Org chart.
- `src/eq-web/src/app/routes.tsx`: route `admin/access/org-chart` under the Admin gate.
- `src/eq-web/src/styles/u1/v2.css` (org chart tree styles), `styles/app.css` (old `.hierarchy-people` rules removed).
- Tests: new `admin/orgChart.test.tsx` (17 tests); `admin/adminRearrange.test.tsx` and `repairU2c.test.tsx` updated (menu labels, hierarchy stub shape, one more direct-address case).
- Records: `docs/DECISIONS.md` (D-559..D-563), `docs/IMPLEMENTATION_STATUS.md`, `docs/HANDOVER.md`.
- Run helpers (git-ignored): `tmp/admin-stageC/stageC.mjs`, `report.json`, the isolated web build `tmp/admin-stageC/webroot`, the .NET logs and artifacts.

## Server-side control (read, not changed)

`ApprovalEndpoints.cs`: `var admin = api.MapGroup("/admin/access/hierarchy").RequireAuthorization(EqPolicies.Feature(EqFeatures.AdminAccess));` and both `MapGet("")` and `MapPut("/{id:guid}")` hang off that group, so the one policy covers the read and the write. `ApprovalWork.AssignAsync` is unchanged (section, level, version check, inactive and Management-only refusals, Portal role ceilings, one HOD / one Section Head per section, required reason, audit `access.hierarchy.assign` with before and after). The browser run confirms 403 on both calls for EQ Team, Management and an EQ Section Head.

## Checks and results

| Check | Result |
|---|---|
| Web vitest (full) | 27 files, 359 / 359 passed (341 before; 17 new in `orgChart.test.tsx`, 1 new direct-address case in `adminRearrange.test.tsx`) |
| New tests cover | menu entry first under People & access, route, highlight (Access matrix not highlighted on it), open from the menu and from the Access matrix link; tree with assigned, Vacant HOD, Vacant Section Head, "No users assigned", Not assigned and Inactive groups, every profile exactly once, `buildOrgChart`, search; assignment with reason (exact PUT call), missing / blank reason sends nothing, stale write (409 message, reload, fresh version used on the next save), taken-slot refusal; loading, empty, error + Try again; Access matrix page links to Org chart and holds no panel and makes no hierarchy request; EQ Team and Management denied on the direct link with no hierarchy request |
| `tsc --noEmit` | pass (no output) |
| `eslint .` | exit 0, no output |
| Web build (`vite build`, scratch output `tmp/admin-stageC/webroot`) | pass; `check-bundle` on that output: 5 files, 0 failures. (The chunk-size warning is the existing one.) |
| .NET `dotnet test --solution` | .NET `dotnet test --solution` with task LocalDB `EqAdminStageC` and `EQ_REQUIRE_SQL=1` (isolated `--artifacts-path`): 482 total, 481 passed, 0 failed, 1 skipped (`LiveIssuerTokenTests`, opt-in live tokens) |

## Browser results (real host, disposable database on task LocalDB `EqAdminStageC`, synthetic users; script `tmp/admin-stageC/stageC.mjs`, output `tmp/admin-stageC/report.json`)

- Chart as Admin: menu ends Org chart / Access matrix / Audit history, Org chart is the only highlighted entry, h1 Org chart. With no assignments HOD, EQ Section Head and FAC Section Head show Vacant, each section "No users assigned", and all five synthetic profiles are in Not assigned (No section / User).
- Assignment: Save assignment is disabled at the start and after choosing section and level without a reason; with a reason it enables. Assigning `eqfac` as EQ Section Head with a reason: "Assignment saved for eqfac." appeared, the chart showed eqfac under EQ Section Head, and after a full reload it stayed (API: section EQ, level sectionHead, version 1). Audit history filtered by `access.hierarchy.assign` shows the entry with the reason, and `GET /admin/audit` returns before `{section null, level user, version 0}` and after `{EQ, sectionHead, version 1}`.
- Stale write: the dialog was opened for `fac` (page held version 0), a second session changed `fac` to FAC Section Head (status 200, version 1), then the stale save was refused with "This assignment changed. Reload and review. (version_conflict)"; the dialog stayed open, the chart behind it reloaded (fac under FAC Section Head) and the form showed FAC / Section Head; the stored assignment was unchanged by the refused write.
- Access matrix page: one line "The Engineering hierarchy (...) is edited in the Org chart." with a working link; no "Find a profile", no panel; Access matrix is the highlighted entry there.
- Approvals still route: `eq` (EQ Team) asked to return QC01 to Ready for OPS (request pending); `eqfac`, now EQ Section Head, saw it in Approvals; `fac`, now FAC Section Head, saw "No requests for your decision" (the EQ item is not shown to the FAC head).
- Roles: `eq` (EQ Team), `mgmt` (Management) and `eqfac` (EQ Section Head) each: direct `/admin/access/org-chart` shows "This tab is not available for your role", no Admin menu, no Org chart link, no Admin top-bar link, no tree; `GET /admin/access/hierarchy` 403 and `PUT /admin/access/hierarchy/{id}` 403. The refused PUT changed nothing. The four console error lines in the run are the expected 409 and three 403 responses.
- 390 px: document width 390 on the Org chart, on its open dialog and on the Access matrix page (no horizontal overflow). 1440 px: width 1440.
- Cleanup: disposable database dropped, temporary storage removed (harness summary `dropped: true`, `storageRemoved: true`); task LocalDB instance `EqAdminStageC` deleted after the .NET run.

## Captures (this folder)

1440 px: `org-chart-vacant-1440` (all positions vacant, everyone in Not assigned), `assignment-dialog-1440`, `org-chart-assigned-1440` (EQ Section Head assigned, HOD and FAC Section Head vacant), `conflict-1440` (stale write message in the dialog), `access-matrix-link-1440`. 390 px: `org-chart-390`, `assignment-dialog-390`, `access-matrix-link-390`.

## Not verified / limits

- The 390 px capture of the conflict message and of an empty-section chart was not taken (checked at 1440 px and by tests).
- Not tested with a screen reader; keyboard use relies on native buttons, a named nested list per section and the existing modal dialog.
- A HOD assignment, a Management-only refusal, a Portal-role-ceiling refusal and a Section Head slot already taken were not exercised in the browser (server rules unchanged and covered by the existing `ApprovalTests`; the taken-slot message path is covered by a web test with a stubbed refusal).
- `tools/repair-u2f/verify-approvals.mjs` and `tools/repair-u2g/review-probes.mjs` still look for the panel on `/admin/access` (historical, not run); they need the new address if reused.
- Inactive profiles are shown in their own group, which is a builder choice (D-560).
- The browser run used the isolated host build in `tmp/admin-review-20261205/build` (no C# file changed since); the .NET run built its own isolated artifacts because a host process of the repository's normal `bin` folder (not started by this run) locked those files in the first attempt.

## Open

- Nothing stopped for a non-web change.
