# Handover

## Repair-U2ah (Long rail life 180 months on every QC; U2-C85) · 7 December 2026

**Runtime:** client "Claude Code subagent eq-build-sonnet-high", model claude-sonnet-5-5, effort high "(per agent definition)".

**Outcome:** Complete locally (Lane B), committed on main, not pushed. Run prompt [docs/runs/Repair-U2ah-long-rail-life-20261207.md](runs/Repair-U2ah-long-rail-life-20261207.md); decisions D-588, D-589; evidence `docs/evidence/Repair-U2ah/` (checks.txt, probe.json; REPORT.md is the run's final message, to be saved by the orchestrator because the harness refuses report files from a subagent). U2 NOT APPROVED.

**What changed:** the QC list the app embeds is now `assets/reference/qc-selected-part-list-history-20261207.xlsx` (SHA-256 `bd1452a1d15457320022420e6ab88eb6196f4a1857c6529d2ad1f8c97daeade4`), a copy of `outputs/QC Selected Part List - All QCs 07_12_2026 - long rail 180.xlsx`. Only the 28 Long rail left / right rows (QC01-QC14) differ from 06_12: life 180, next replacement fitted date + 180 months (2028-02-01 QC01-12, 2034-02-01 QC13-14). The RTG list is unchanged (06_12). Rebuild with `python -I tools/repair-u2ah/make_07_12_qc_list.py`, check with `python -I tools/repair-u2ah/verify_07_12_qc_list.py`.

**For the user's preview:** restart the host with the new build (no migration), then as Admin: Component hierarchy > Preview QC workbook > Confirm (28 rows refreshed). For the management demo: `tools/demo/refresh.ps1`, commit in the demo worktree, push `demo`, Run workflow.

**Open:** `tools/p11/qc-register-reconcile.mjs` and `tools/repair-u2z/workbook-coverage.mjs` were repointed to the 07_12 list but not run (their LocalDB instance guards reject a task-owned instance). The Excel file was read back with openpyxl and the app's OpenXML reader only, not opened in Excel. `outputs/` files stay untracked like the earlier lists; the committed copy is the one in `assets/reference/`.

## Management demo (Demo-U2; U2-C81) · 6 December 2026

**Runtime:** client "Claude Code subagent eq-build-opus-high", model claude-opus-5-5, effort high "(per agent definition)".

**Outcome:** Complete locally (Lane B), nothing pushed, no workflow run. Run prompt [docs/runs/Demo-U2-static-pages-demo-20261206.md](runs/Demo-U2-static-pages-demo-20261206.md); decisions D-578..D-583; screens and checks in `docs/evidence/Demo-U2/` (REPORT.md from the run's final message). U2 NOT APPROVED.

**What it is:** the current U2 web app, built in prototype mode, reading a recorded snapshot of the real API (no backend, no login, nothing saved), for presenting to management on GitHub Pages like U1. The built site and data live on the orphan branch **`demo`** (local commit 23ca4dc; worktree `tmp/demo-worktree`, git-ignored); the code lives on `main` (`src/eq-web/prototype/demo/`, `tools/demo/`). Data as of 6 December 2026; people's names are role names, no photos, drawings or manuals. View as Admin (default) / Management / EQ team / FAC team from the banner.

**Refresh (on main):** `.\tools\demo\refresh.ps1 -DemoWorktree tmp\demo-worktree` (own LocalDB instance `EqDemoRefresh`, created and deleted; isolated build in `tmp\demo-u2\build`; record; parity of the browser filters; demo build; copy into the worktree). Check with `node tools/demo/serve.mjs tmp/demo-u2/site 5470 /EQ_MAINTENANCE/`, then commit in the worktree (`git -C tmp/demo-worktree add -A`, `git -C tmp/demo-worktree commit -m "Demo data as of <date>"`). If the worktree is gone: `git worktree add tmp/demo-worktree demo`.

**Push and publish (user):** `git push origin main` and `git push origin demo`; on GitHub: Settings > Pages > Source = **GitHub Actions**; Settings > Environments > `github-pages` must allow deployments from `main`; Actions > "Publish EQ Maintenance demo" > Run workflow on `main`. The site is https://yhaggalla.github.io/EQ_MAINTENANCE/ (demo) and .../EQ_MAINTENANCE/u1/ (U1 prototype, unchanged content).

**Open:** `refresh.ps1` was parsed but not run end to end in this session (its steps were run one by one); the first user refresh is its first full run. A focused independent review is recommended (public-facing data, privacy rules, workflow). The recorded database has no drawings imported, so Source documents show "No source documents linked." in the demo.

## Repair-U2af (placeholder due dates and frequencies in the QC and RTG lists; U2-C76) · 6 December 2026

**Runtime:** client "Claude Code subagent eq-build-sonnet-high", model claude-sonnet-5-5, effort high "(per agent definition)".

**Outcome:** Complete locally; checked and committed on main by the orchestrator (own re-count of both lists, RepairU2af tests 4/4, web 368/368), not pushed. Lane B. Run prompt [docs/runs/Repair-U2af-placeholder-due-dates.md](runs/Repair-U2af-placeholder-due-dates.md); evidence `docs/evidence/Repair-U2af/` (probe.json, checks.txt, spare-parts-filled-row-1440.png; REPORT.md saved by the orchestrator from the builder's report text, with its own check section). Decisions D-568..D-571. U2 NOT APPROVED.

**List references (updated):** the app embeds `assets/reference/qc-selected-part-list-history-20261206.xlsx` (SHA-256 `8b4125fb...bd8`) and `assets/reference/rtg-selected-part-list-final-20261206.xlsx` (`4e254299...16`), copies of `outputs/QC Selected Part List - All QCs 06_12_2026 - placeholder due dates.xlsx` and `outputs/RTG Selected Part List - All RTGs 06_12_2026 - placeholder due dates.xlsx`. They are the 03_12 lists plus placeholder due dates: QC 2,059 and RTG 2,256 rows that had no Next Due Replacement got a random date from 1 Apr to 30 Jun 2027, an Average Lifetime from their start date to that date, and the remark `Need to update previous records`. The placeholders are not engineering data; find them by the remark text, the QC "How derived" text and the "Changes 06_12" sheet. Regenerate with `python -I tools/repair-u2af/make_06_12_lists.py`, check with `verify_06_12_lists.py`. The 03_12 files remain in `assets/reference/` (unembedded) and `outputs/`; older entries below that name the 03_12 files describe the earlier state.

**For the user's preview:** rebuild and restart the host (no migration), then as Admin: Component hierarchy > Preview QC workbook > Confirm (2,059 rows refreshed), then the RTG workbook (2,256). Parts the app already changed keep their own values.

**Open:** QC13 / QC14 "Anti-creeper hydraulic unit" (4 rows) have no start date, so their lifetime is empty; with QC07 "Catenary sheave 07" (kept lifetime 168) these 5 parts have no History event and show Not recorded in the app, so their placeholder date applies only once a condition is recorded. The reconcile and coverage tools (`tools/p11/*-register-reconcile.mjs`, `tools/repair-u2z/workbook-coverage.mjs`) were repointed but not run. The real previous records still have to be entered; when they are, they win over the placeholders. The Repair-U2ag session's code comments cite D-566 / D-567, which U2-C74 / U2-C75 already use.

## Repair-U2ag (Due filter on FAC Jobs and EQ Jobs > Spare parts condition; U2-C77) · 6 December 2026

**Runtime:** client "Claude Code subagent eq-build-sonnet-high", model claude-sonnet-5-5, effort high "(per agent definition)".

**Outcome:** Complete, committed on main (Lane B). Run prompt [docs/runs/Repair-U2ag-due-date-filter-20261206.md](runs/Repair-U2ag-due-date-filter-20261206.md); report [evidence/Repair-U2ag/REPORT.md](evidence/Repair-U2ag/REPORT.md). Decisions D-572..D-574.

**What changed:** a **Due** filter (Any, Next 1 / 3 / 6 / 12 months, Between two dates) with an **Include overdue** checkbox (off by default, additive, disabled while Due is Any) on FAC Jobs and on EQ Jobs > Spare parts condition. Query contract `due`, `dueFrom`, `dueTo`, `dueOverdue=1` on `GET /fac/jobs`, `GET /spare-parts` and both Excel exports (docs/API_CONTRACT.md). Windows start at the server business date. Server: `Infrastructure/Work/DueFilter.cs` (new), `FacQuery`, `SparePartRegister`, `ExportService`, `FacEndpoints`, `WorkEndpoints`. Web: `jobs/DueFilter.tsx` (new), `FacJobsPage`, `SparePartsPart`, `styles/u1/jobs.css`.

**Open:** none blocking. The focused .NET test uses a seven-row register; the SQL predicate was not timed on the full QC/RTG registers (12,318 rows; it only adds a `WHERE` on the already computed prediction). Optional focused review. The LocalDB instance `EqU2agDue` (created for this run) can be deleted with `sqllocaldb stop EqU2agDue` and `sqllocaldb delete EqU2agDue`. U2 NOT APPROVED.

## Admin rearrangement Stage C (Org chart; U2-C71) · 5 December 2026

**Runtime:** client "Claude Code subagent eq-build-sonnet-high", model claude-sonnet-5-5, effort high "(per agent definition)".

**Outcome:** Complete locally, not committed (the orchestrator checks and commits). Lane B, web-only. Run prompt [docs/runs/Admin-rearrange-StageC.md](runs/Admin-rearrange-StageC.md); report [evidence/Admin-rearrange/stage-C/STAGE_C_REPORT.md](evidence/Admin-rearrange/stage-C/STAGE_C_REPORT.md). Decisions D-559..D-563.

**Admin description (corrected):** Admin > People & access now holds **Org chart** (`/admin/access/org-chart`), **Access matrix** (`/admin/access`) and **Audit history**. The Engineering hierarchy (HOD, EQ and FAC Section Heads, users of each section, Vacant positions, Not assigned and Inactive groups) is viewed and edited only in Org chart, Admin only (server policy `admin.access` on `GET` and `PUT /admin/access/hierarchy`); the Access matrix page shows one line linking to it. Files: `src/eq-web/src/admin/OrgChartPage.tsx` (new, replaces `approvals/HierarchyPanel.tsx`), `admin/OtherPages.tsx`, `app/routes.tsx`, `styles/u1/v2.css`, `styles/app.css`.

**Open:** `tools/repair-u2f/verify-approvals.mjs` and `tools/repair-u2g/review-probes.mjs` still look for the hierarchy panel on `/admin/access` (historical tools, not rerun); they need `/admin/access/org-chart` if reused. A person with a leadership level but no section cannot be created by the app; if one exists in stored data the chart lists them under Not assigned. Inactive profiles are shown in their own group (builder choice, D-560). The HOD's stored section is not shown in the chart (the assignment form still requires a section). U2 NOT APPROVED.

## Admin rearrangement Stage B (menu, Models and specifications, Audit history; U2-C70) · 5 December 2026

**Runtime:** client "Claude Code subagent eq-build-sonnet-high", model claude-sonnet-5-5, effort high "(per agent definition)".

**Outcome:** Complete locally, not committed (the orchestrator checks and commits). Lane B, web-only. Run prompt [docs/runs/Admin-rearrange-StageB.md](runs/Admin-rearrange-StageB.md); report [evidence/Admin-rearrange/stage-B/STAGE_B_REPORT.md](evidence/Admin-rearrange/stage-B/STAGE_B_REPORT.md). Decisions D-555..D-558.

**Open:** Stage C (Org chart) was done afterwards, see the next section; the Engineering hierarchy panel moved from the Access matrix page to Org chart. `tools/repair-u2c/probe-parity.mjs:98` compares Admin menu labels with the U1 prototype and will report a difference by design. Known test gaps not closed here: QC/RTG import confirmation guards, and settings changing Fleet or Dashboard output. U2 NOT APPROVED.

## Repair-U2ae2 (focused review fixes L1-L4 of Repair-U2ae: rail head, rope runs, tests, records; U2-C64, U2-C65) · 5 December 2026

**Outcome:** complete; committed on main by the orchestrator (FIXES saved as `docs/evidence/Repair-U2ae/FIXES-U2ae2.md`, REPORT.md corrected); D-546..D-550; Lane B (scene geometry and repository tests). Committed as `264f4b8`; focused re-check (Fable 5.2 medium) PASS, no findings: `docs/evidence/Repair-U2ae/recheck-20261205-U2ae2.md`. Instruction: the orchestrator's Repair-U2ae2 message after the focused review PASS with Low L1-L4 (`docs/evidence/Repair-U2ae/review-20261205.md`). FIXES text for `docs/evidence/Repair-U2ae/FIXES-U2ae2.md` and the REPORT.md corrections are in the builder's final message (subagents cannot write evidence markdown). **U2 NOT APPROVED.**

**Runtime:** client "Claude Code subagent eq-build-opus-xhigh", model claude-opus-5-5, effort xhigh "(per agent definition)".

**Scene:** still **version 4** (not registered yet), draft revision 23 -> **24**; keys unchanged (553 nodes; 0 added, 0 removed, 0 identity changes; 191 bounds changes). asset sha256 `03814b0e...`.

**Changes:** model source `assets/models/source/cict-j526a-sts/` (`params.json` revision 24: rail head 630, cab floor from the rail, `ropeHoldDownIdlerDia`, `hoistRopeDrumRunLaneZ`; `build.mjs` cab on the rail, hold-down idlers, rope routing, rope openings in the house walls / floor, girder-tail end frame, tail cross beam, tail platform bearers, apex deck and boom Z3 member; `backreach.mjs` TLS anchor support over a rope slot; `fitted-components.mjs` proximity switches; README), `tools/model-generator/generate.mjs` (rail-head note, cab landmark checks), regenerated `artifacts/models/cict-j526a-sts-scene/4/` (v1-v3 untouched); new test `tests/Cict.EqMaintenance.Api.IntegrationTests/RepairU2ae/QcSceneV4MoveTests.cs`; `tools/p11/equipment-layout.mjs` and `tools/p11/qc-register-reconcile.mjs` accept `EqU2ae*` task instances; `tools/repair-u2ae/capture-v4.mjs` (`u2ae2-*` shots). No migration, no app or web source change.

**Checks (task LocalDB `EqU2ae2B`, deleted at the end; scratch `tmp/u2ae2/`):** see `docs/evidence/Repair-U2ae/checks-u2ae2.txt`. Model: validation 26/26, floating parts 0, checksums 19/19, 302 draw calls / 101,572 triangles, model diff r23 -> r24 0 / 0 / 191 / 0, builder travel sweeps 0 / 0 / 0 / 0, the reviewer's `mysweep.mjs` only designed contacts (same categories as revision 23), the reviewer's `ropes.mjs` 0 rope crossings of structure (revision 23: 12 pairs), `check_bindings.mjs` 11 / 0. App: full .NET suite (`EQ_REQUIRE_SQL=1`, main tree, `--artifacts-path tmp/u2ae2/build`) 482 tests, 481 passed, 1 opt-in skip, 0 failed (run before the decision numbers in the source comments were renumbered; the regenerated scene.glb is byte-identical, the manifest differs only in those numbers); QC01-QC14 on v4 each 341 workbook parts with a node (`u2ae2-qc-binding-v4.json`); web vitest `src/qc` 65/65, `src/admin` 7/7, typecheck and lint exit 0; layout probe `tools/p11/equipment-layout.mjs` exit 0, 27 PASS, and with `EQ_U2AA_SCREEN_DIR` exit 0, 28 PASS incl. "QC01 on scene version 4" in the running app (built SPA + API, Chrome); the optional `EQ_U2W_SCREEN_DIR` branch still fails at its first step as recorded since Repair-U2aa (99 flagged QC01 parts, 76 tags fit the home view), not caused by this repair.

**User action (preview; replaces the Repair-U2ae steps; the preview DB keeps its current QC01 binding until switched):**
1. Restart the preview from the new build (no migration).
2. In the Terminal panel, Admin CLI `register-scene-version` then `promote-scene-assets`, both with `--dir artifacts/models/cict-j526a-sts-scene/4` and the authorised disposable preview target (as for v3 in Repair-U2aa). Expect status validated, 0 errors.
3. Admin > Equipment > QC01 > 3D model binding: "Validate against cict-j526a-sts-scene v4 (rev 24)". Expect "all active positions accounted for", 0 unaccounted, 0 errors, about 1 carried mapping, 30 list parts shown on an existing model part, 0 workbook parts without own model part. Then "Activate binding". Other QCs the same way when wanted.
4. QC01: the trolley rides 75 higher, on the rail head; the rope runs pass under the girder and boom members on hold-down idlers; the cab floor is at 47.845, the level of the third elevator landing (J526A5100).

**Open:** inside the machinery house the landside trolley-rope drum run still passes the hoist reducer, a hoist brake disc and hoist drum b (simplified drum layout, not structure); the rear catenary trolley display pose (4.5, D-512) stays seaside of its +2.2 limit (the user's pose); the 30 aliases, four reclassifications and the 77 estimated / 10 approximate positions are for the user's walkthrough; D-499 user-added parts unchanged. CLAUDE.md / AGENTS.md status line (ends at D-537) is for the orchestrator. Next: a focused re-check of Repair-U2ae2, then the commit, the user's move of QC01 to v4 and the U2 repeat. **U2 NOT APPROVED.**

## Repair-U2ae (QC scene v4: a model part for every QC list part, trolley travel clearance; U2-C64, U2-C65) · 4-5 December 2026

**Outcome:** Step 2 complete, committed as `6a8f4f8`; focused review PASS with Low L1-L4 (`docs/evidence/Repair-U2ae/review-20261205.md`), fixed in Repair-U2ae2 (above); D-538..D-545; Lane B (new scene version, binding defaults, demo seed). Run prompt `docs/runs/Repair-U2ae-qc-model-missing-parts-20261204.md` (step 1 survey `docs/evidence/Repair-U2ae/SURVEY.md`; step 2 after the user's "Accept all"). Report text for `docs/evidence/Repair-U2ae/REPORT.md` is in the builder's final message (subagents cannot write evidence markdown). **U2 NOT APPROVED.**

**Runtime:** client "Claude Code subagent eq-build-opus-xhigh", model claude-opus-5-5, effort xhigh "(per agent definition)".

**Changes:** model source `assets/models/source/cict-j526a-sts/` (`params.json` version 4 / revision 23, Option A runway and travel parameters; `build.mjs` runway, travel, boom tip, back-reach fixes, carve-outs and `drawListParts`; new `list-components.mjs` (130 rows); `cabin.mjs` joystick / panel parts; `fitted-components.mjs` buffer limit switches, collision / lever switches, jib crane, obstruction light; `backreach.mjs`; README), `tools/model-generator/generate.mjs` (landmarks, checksums) and `lib/scene-builder.mjs` (`list` domain); new `artifacts/models/cict-j526a-sts-scene/4/` (v1-v3 untouched); new `assets/reference/qc-model-part-aliases.json` (30 aliases, embedded); app `ReadModels/QcModelPartAliases.cs` (new), `Admin/SceneBindingAdmin.cs` (alias default, report / audit `aliasMappings`, `aliasSkipped`, `aliasSkippedCount`), `Imports/DemoSeeder.Scenes.cs` + `DemoSeeder.cs` (QC v1-v4 registered; new demo QC bindings made on v3 and moved to v4 after the workbook import), Infrastructure csproj; web `admin/EquipmentPages.tsx` + `types.ts` (alias count on the binding "Latest:" line); tests `RepairU2ae/QcSceneV4BindingTests.cs` and `RepairU2ae/QcDemoBindings.cs` (new; test setup that restores the superseded v3 bindings), `RepairU2ad/SceneRebindCarryOverTests.cs` (starts from the restored v3 binding; synthetic version 5), `RepairU2f/LegacyDemoSeedTests.cs` (QC03-QC14 on v4), `RepairU2y/WorkbookRefreshTests.cs` and `RepairU2z/WorkbookRestoreTests.cs` (legacy-state setups start from the restored v3 bindings); tools `tools/repair-u2ae/` (`capture-v4.mjs`, `sweep-travel.mjs`), `tools/p11/equipment-layout.mjs` (expects v4; run in Repair-U2ae2). No migration.

**Checks (task LocalDB `EqU2aeB`, deleted at the end; scratch `tmp/u2ae/`):** see `docs/evidence/Repair-U2ae/checks.txt`. Model: validation 26/26, floating parts 0, 300 draw calls / 100,372 triangles, model diff v3 -> v4 130 added / 0 removed / 190 changed / 4 identity changes, mesh diff saved, travel sweeps 0 / 0 / 0 / 0 clashes (v3 44 / 44 / 29 / 13), `check_bindings.mjs` 11 / 0. App: QC01-QC14 on the task LocalDB each 341 workbook parts with a node (130 list.*, 30 alias, 181 other), 0 without (`qc-binding-v4.json`); full .NET suite 481 (478 passed, 1 opt-in skip, 2 legacy-state tests fixed in test setup and re-run 20/20; the focused review re-ran the whole suite at `6a8f4f8`: 480 passed, 1 opt-in skip, 0 failed); web vitest `qc/` 65/65 and `admin/` 7/7 (serial), typecheck and lint of the changed files exit 0.

**User action (superseded by Repair-U2ae2: validate against v4 (rev 24); the preview DB keeps its current QC01 binding until switched):**
1. Restart the preview from the new build (no migration).
2. In the Terminal panel, Admin CLI `register-scene-version` then `promote-scene-assets`, both with `--dir artifacts/models/cict-j526a-sts-scene/4` and the authorised disposable preview target (as for v3 in Repair-U2aa). Expect status validated, 0 errors.
3. Admin > Equipment > QC01 > 3D model binding: "Validate against cict-j526a-sts-scene v4 (rev 24)" (revision 23 was regenerated as 24 in Repair-U2ae2). Expect "all active positions accounted for", 0 unaccounted, 0 errors, about 1 carried mapping, 30 list parts shown on an existing model part, 0 workbook parts without own model part (if QC01 has user-added parts without a workbook row, D-499, they show as unaccounted as before). Then "Activate binding". Other QCs the same way when wanted.
4. QC01 Technical mode: the list parts are drawn at their units and select their register rows; their Overdue / Due soon tags follow the existing tag rules (D-446). The side view at the boom hinge shows the trolley and both catenary trolleys running between the girder boxes under the portal beams. (The builder checked bindings on the task LocalDB and the model in captures, not the running app.)

**Open:** the rear catenary trolley display pose (4.5, D-512) stays seaside of its +2.2 outreach limit (the user's pose); `trolleyMainSheaveCentreAboveRail` kept; the trolley-rope passing run crossing the portal beams is fixed in Repair-U2ae2 (D-547); the 30 aliases and four reclassifications (D-543) and the estimated list-part positions are for the user to check in the walkthrough; D-499 user-added parts unchanged (open since Repair-U2ad). `tools/p11/equipment-layout.mjs` expects v4 and was run in Repair-U2ae2. The focused independent review is done (PASS, L1-L4 fixed in Repair-U2ae2). **U2 NOT APPROVED.**

## Repair-U2ad / U2ad2 (Admin scene re-binding carries over reviewed decisions) · 4 December 2026

**Outcome:** Complete and committed (D-537); Lane B; runs `docs/runs/Repair-U2ad-scene-rebind-carryover-20261204.md`, `Review-U2ad-focused-20261204.md`, `Repair-U2ad2-review-fixes-20261204.md`, `Review-U2ad-recheck-20261204.md`; evidence `docs/evidence/Repair-U2ad/REPORT.md`. Builder Claude subagent eq-build-opus-high (claude-opus-5-5, high); reviewer eq-review-opus-high (focused NEEDS FIXES, re-check PASS; its Low edge fixed inline by the orchestrator, compile check only).

**Changes:** `Admin/SceneBindingAdmin.cs` (`ValidateAsync` defaults for an empty request, `WorkbookNoVisualNote`, additive report / audit fields), `eq-web/src/admin/types.ts` + `EquipmentPages.tsx` ("Latest:" line counts), test `RepairU2ad/SceneRebindCarryOverTests.cs`.

**User action:** in the preview, Admin > Equipment > QC01 > 3D model binding > "Validate against cict-j526a-sts-scene v3 (rev 22)" again (restart the preview from the new build first), then "Activate binding"; expect 0 unaccounted and about 160 "workbook parts without own model part". "1 carried mappings skipped" (position no longer active) is harmless if the D-503 swap entry for the deactivated old short rail is still in the binding. Then check the SAGT-side logo, the labels and the catenary.

**Open:** user decision whether user-added register parts (D-499, no workbook row, no scene key) should also default to noVisual (today they block a UI rebind). The "(no visual)" change lines are only in the stored report JSON (the web never showed `changed`).

## Repair-U2ac2 (focused review fixes A1-A5 of Repair-U2ac; U2-C63) · 4 December 2026

**Outcome:** Complete (D-532..D-536), committed as `5cd4041`; focused re-check PASS ([recheck](evidence/Repair-U2ac/recheck-20261204-U2ac2.md), affected areas only); coordinator task message (Repair-U2ac2), Lane B (API contract, approvals). Report text for `evidence/Repair-U2ac/FIXES-U2ac2.md` is in the builder's final message (subagents cannot write evidence markdown). User decisions of 4 December 2026 ("Yes, keep it", both points) recorded in D-535; A3 and A4 orchestrator defaults (D-533, D-534). Decision numbers D-532..D-536 were the next free ones at write time.

**Runtime:** client "Claude Code subagent eq-build-opus-high", model claude-opus-5-5, effort high "(per agent definition)".

**Changes:** `Work/InstallationEngine.cs` (`DateFloor(On, Hard, Latest)` with `Approvable(date)`; `FloorAsync` = later of the hard floor and the workbook item date via `WorkbookItemOnAsync`; `CommissionedOnAsync`, `BeforeCommissioning` 422; reason required when back-dating is allowed), `Work/SparePartRegister.cs` (`InspectBackdatedAsync`: band check and Commissioned on refusal), `Work/ApprovalWork.cs` (`CanDecideAsync`), `Work/WorkRequests.cs` (`reason` on `CompleteJob` / `JobProgress`), `Work/JobWork.Complete.cs` / `JobWork.cs` (`backdate` flag and reason), `Work/JobWork.Views.cs` (`dateFloor` on GET installations), `Api/Endpoints/WorkEndpoints.cs` (complete / progress use the leader rule); web `jobs/backdate.ts` (new), `jobs/types.ts`, `jobs/SparePartsPart.tsx`, `jobs/JobDialogs.tsx`; tests `RepairU2ac/BackdatedFloorU2ac2Tests.cs` (new, 3 facts), `RepairU2ac/BackdatedReplacementTests.cs`, `RepairU2ab/WorkbookVoidAndOrderTests.cs` (fitted-1 on an Original is now 422 `replacement_before_commissioning`), web `jobs/backdatedCompletion.test.tsx` (new), `jobs/spareCondition.test.tsx`; probe `tools/repair-u2ac/probe-u2ac2.mjs`; records DECISIONS, IMPLEMENTATION_STATUS, HANDOVER, API_CONTRACT, DATA_CONTRACT, UX_SPEC section 78. No migration.

**Checks:** build 0 warnings / 0 errors; RepairU2ac tests 6/6 (3 new); .NET full 479 run twice (run 1: 1 intended assertion change in RepairU2ab, updated; run 2 under load: 476 passed, 1 skip, 2 environmental failures - startup "disposed object" and a 9-min SQL timeout in LegacyDemoSeedTests - both pass alone, 5/5) incl. EF no pending model changes; web vitest 288/288 serial, typecheck, lint and build exit 0; coverage fresh 0 problems (history QC 5,302 / RTG 8,781, 0 missing; void restore QC05 / RTG05; repeat unchanged); probe P1 / P3 as expected (P1 2024-12-09 now 422 / 202, also after an Admin direct entry and an Admin job completion; P3 2013-01-02 422 `replacement_before_commissioning` for every role). Task LocalDB `EqU2acU2a` (deleted); checks from a temporary worktree (removed). Evidence `docs/evidence/Repair-U2ac/checks-u2ac2.txt`, `probe-u2ac2.json`, `coverage-fresh-u2ac2.json`.

**Open:** none blocking. Choice on A1: a date before the latest app event keeps the absolute refusal (409, `approvalAvailable: false`). A3 applies only to back-dated dates (before `latestRecordedOn`), not to ordinary dates on parts without a floor. The completion note is not used as the back-dating reason (new optional `reason`). User preview: restart from the new build (no migration). Next: focused re-check of Repair-U2ac2 by the same reviewer, then the U2 repeat. **U2 NOT APPROVED.**

## Repair-U2ac (U2-C63: back-dated register replacement through approval; user revision of D-515) · 4 December 2026

**Outcome:** Complete (D-528..D-531), committed as `9e051c0`; focused review NEEDS FIXES A1-A5 ([review](evidence/Repair-U2ac/review-20261204.md)), fixed in Repair-U2ac2 (section above); run prompt `docs/runs/Repair-U2ac-backdated-replacement-approval-20261204.md`; Lane B (API contract, approvals). Report text for `evidence/Repair-U2ac/REPORT.md` is in the builder's final message (subagents cannot write evidence markdown). User decisions of 4 December 2026 recorded verbatim in DECISIONS (D-515 revised; D-514, D-517, D-520 "ok").

**Runtime:** client "Claude Code subagent eq-build-opus-high", model claude-opus-5-5, effort high "(per agent definition)".

**Changes:** `Work/InstallationEngine.cs` (`FloorAsync` / `DateFloor`; `ApplyAsync(allowBackdated, reason)`, audit `installation.backdated`, `approvalAvailable` on the 409), `Work/SparePartRegister.cs` (`InspectBackdatedAsync`, reason in the history row, `allowBackdated` on Record replacement / Add), `Work/WorkRequests.cs` (`reason` on `RecordReplacement` / `AddSparePart`), `Work/ApprovalWork.cs` (one pending per part for the new operations, inbox view), `Work/JobWork*.cs` + `Endpoints/WorkEndpoints.cs` (Admin completion / progress and corrections accept back-dated lines), `Endpoints/ApprovalCommands.cs` (inspect, reason check with `latestRecordedOn`, replay on approval), web `jobs/SparePartsPart.tsx`, `approvals/ApprovalsPage.tsx`, tests `RepairU2ac/BackdatedReplacementTests.cs` (new), `RepairU2ab/WorkbookVoidAndOrderTests.cs`, `RepairU2f/LegacyDemoSeedTests.cs`, `jobs/spareCondition.test.tsx`; tools `tools/repair-u2ac/probe.mjs` (new), `tools/repair-u2z/workbook-coverage.mjs` (accepts EqU2ac*); docs `DECISIONS.md`, `API_CONTRACT.md`, `DATA_CONTRACT.md`, `UX_SPEC.md` (section 77). No migration.

**Checks (task LocalDB `EqU2acU1`, deleted at the end; outputs `tmp/u2ac/`):** build 0 warnings / 0 errors; new RepairU2ac tests 3/3; .NET full 476 (475 passed, 1 opt-in skip, 0 failed, EQ_REQUIRE_SQL=1) incl. EF no pending model changes; web vitest 283/283 serial, typecheck, lint and build exit 0; coverage fresh 0 problems (history QC 5,302 / RTG 8,781, 0 missing; void restore QC05 / RTG05; repeat unchanged); API probe (request 422 / 202 / row unchanged / 409 second / 403 own / approve applied; reject unchanged; Admin direct 422 then 200 self-authorised; same date immediate). Evidence `docs/evidence/Repair-U2ac/checks.txt`, `probe.json`, `coverage-fresh.json`.

**Open:** Builder note on D-528: HOD and EQ Section Head also record a back-dated replacement directly (D-387 rule of every critical change); the run prompt named only Admin. Job-completion approvals are not added (D-529, orchestrator default): a non-Admin completion with a back-dated line is refused and pointed to Record replacement. A back-dated replacement on a part **with** app installation events stays refused for everyone (event order). Behaviour to confirm with the user: an approved back-dated replacement becomes the current item although the workbook lists a later replacement (probe: QC03 Trolley sheave 3, workbook 2025-03-19, approved 2024-02-13 -> current replaced 2024-02-13, prediction from that date; the history lists the workbook event above it) - this is "as if recorded on that date" as instructed. User preview: restart from the new build (no migration). Next: focused independent review of Repair-U2ac, then the U2 repeat. **U2 NOT APPROVED.**

## Repair-U2y step 3b (step 3 review S1, S2, N-a) · 4 December 2026

**Outcome:** Complete (D-526, D-527, a sentence added to D-521); focused Claude re-check PASS ([re-check](evidence/Repair-U2y/review-claude-step3b-20261204.md), Info I-1..I-3 only); committed; coordinator task message, Lane B. Report text for `evidence/Repair-U2y/FIXES-STEP3b.md` is in the builder's final message.

**Runtime:** client "Claude Code subagent eq-build-opus-high", model claude-opus-5-5, effort high "(per agent definition)".

**Changes:** `Imports/QcPartImporter.cs` (`CountRightCard` also counts recorded, unticked parts that the import shows again through a new predicted date, incl. the asset's parts without a workbook row when Commissioned on changes; `UnticksEndedByDate`), `Work/SparePartRegister.cs` (`RightCardShown`), web `admin/ComponentHierarchyPage.tsx` + `admin.test.tsx` (note), test `RepairU2y/ImportHoldTests.cs` (new fact: QC11 retirement waits, QC12 / RTG06 asset-request holds, QC13 / QC14 unticks ended by date and a control untick), docs `DECISIONS.md`, `API_CONTRACT.md`, `DATA_CONTRACT.md`, `UX_SPEC.md` (section 76). No migration.

**Checks (task LocalDB `EqU2y3bU1`, deleted at the end; outputs `tmp/u2y3b/`):** build 0 / 0; ImportHoldTests 9/9; .NET full 473 (472 passed, 1 opt-in skip, 0 failed, EQ_REQUIRE_SQL=1); admin vitest 7/7, typecheck and lint exit 0; coverage fresh 0 problems (history 0 missing, repeat unchanged). Evidence `docs/evidence/Repair-U2y/step3b-checks.txt`, `step3b-coverage-fresh.json`.

**Open:** Retire / Reactivate requests are never left pending by the app (Admins decide directly) and `ApprovalCommands.ApplyAsync` cannot replay them on approval (`approval_requester_access_changed`, by code reading); the hold stays defensive, the test inserts such a request and rejects it. Whether such requests should be replayable is a question for the user, outside this step. Next: re-check by the step 3 reviewer, then the U2 repeat. **U2 NOT APPROVED.**

## Repair-U2y step 3 (step 2 review fixes L1-L3, N1, RTG Commissioned on, N2 note; U2-C58, U2-C59) · 4 December 2026

**Outcome:** Complete (D-521..D-525); focused Claude review PASS ([review](evidence/Repair-U2y/review-claude-step3-20261204.md); Low S1 two hold branches untested, S2 right-card note misses unticks ended by a moved date); committed. Run prompt `docs/runs/Repair-U2y3-review-fixes-20261204.md`; Lane B; user decisions of 4 December 2026 ("Yes, fix all") on the focused step 2 review ([review](evidence/Repair-U2y/review-claude-step2-20261204.md)). Report text for `evidence/Repair-U2y/FIXES-STEP3.md` is in the builder's final message (subagents cannot write evidence markdown).

**Runtime:** client "Claude Code subagent eq-build-opus-high", model claude-opus-5-5, effort high "(per agent definition)".

**Changes:** `Imports/QcPartImporter.cs` (hold before Restore / RTG relink / refresh, fallback-match hold, retirement hold, commissioning hold with `heldNotes`, `newHistoryEvents` only for events really added plus `heldHistoryEvents`, RTG rule `RtgCommissionedOn`, `commissioning` / `commissionedOnBefore`, `newlyShown` / `unticksEnded`); `Work/SparePartRegister.cs` (`PredictionUsesCommissioning`); `Imports/DemoSeeder.Eq.cs` (RTG01 base date from the rule); web `admin/ComponentHierarchyPage.tsx` and `admin.test.tsx` (before -> after, waiting list, right-card note, "n to add · m wait for held parts"); new test `RepairU2y/ImportHoldTests.cs`, `RepairU2y/WorkbookRefreshTests.cs` marker assertion limited to QC; tools `repair-u2z/workbook-coverage.mjs` (upgraded flow: pending QC / RTG request, Admin preview -> confirm, approve, commissioning-rule check), `repair-u2z/qc-reconcile.mjs`, `p11/qc-register-reconcile.mjs`, `p11/rtg-register-reconcile.mjs` (instance guards, repeat checks); docs `DECISIONS.md`, `DATA_CONTRACT.md`, `API_CONTRACT.md`, `UX_SPEC.md` (section 75). No migration.

**Checks (task LocalDB `EqU2y3U1`, deleted at the end; outputs `tmp/u2y3/`):** build 0 warnings / 0 errors; .NET full run 472 (471 passed, 1 opt-in skip, 0 failed, EQ_REQUIRE_SQL=1) incl. EF no pending model changes and ImportHoldTests (pending change-next-replacement and amend on QC07 parts predicted from Commissioned on, renamed QC08 parts, a stale QC09 row link, a Not recorded untick on QC10: all five requests approve after the import, the next import applies what waited, repeat unchanged); vitest 280/280 serial, typecheck and lint clean; coverage fresh 0 problems (history QC 5,302 / RTG 8,781, 0 missing; 60 dates on the rule; repeat unchanged); coverage upgraded 0 problems (QC01 / RTG01 pending requests: commissioning `held` at confirm, approved 200 afterwards; confirm = preview for QC and RTG; user data kept; void restore; repeat unchanged); QC 14 x 341 and RTG 46 x 164 reconcile PASS. Evidence `docs/evidence/Repair-U2y/step3-*` (`checks.txt`, `coverage-fresh.json`, `coverage-upgraded.json`, `missing-*.csv` (header only), `admin-preview-rtg-1440.png`).

**Open:** D-507's one-time set without an Admin-edit check stays (user rule): in the upgraded rehearsal (the 887ed10 preview state) QC01 2018-04-23, QC02 2019-08-04 and RTG01 2016-02-04 become 2013-02-01 at the next import, now visible in the dialog first. Holding the step for a pending Retire / Reactivate request of the asset is a builder addition under the same rule (D-521). "Relink waits" means the workbook row has no register part until the request is decided. A held part's workbook History events are added by the first import after the decision. User: restart the preview from the new build (no migration); the next QC / RTG import applies the RTG dates. Next: focused independent review of step 3 (`eq-review-opus-high`), then the U2 repeat. **U2 NOT APPROVED.**

## Repair-U2ab2 (re-check N1: a void returns the state before the voided entry; U2-C62) · 4 December 2026

**Outcome:** Complete (D-520), committed as `71966be`; second re-check PASS ([re-check 2](evidence/U2-full-review/recheck2-20261204-U2ab2.md)). Orchestrator instruction (task message); Lane B. Fixes N1 (Medium) of the Repair-U2ab re-check ([re-check](evidence/U2-full-review/recheck-20261204-U2ab.md), probes C and D in `recheck.json`): the D-514 restore discarded an earlier Edit current data and a manual next date. Rule (orchestrator default the user can revise): a void returns the register row to its state just before the voided entry: (a) a surviving `registerAmend` made before it is restored from the latest one's after-snapshot (date as corrected date, brand, model, serial, item; app remark kept), and the part stays app-owned; (b) a manual next replacement date in force just before the voided entry is restored; (c) otherwise the workbook's current values (D-514). Register void and Admin job-correction void. Report text for `evidence/Repair-U2ab/FIXES-U2ab2.md` is in the builder's final message.

**Runtime:** client "Claude Code subagent eq-build-opus-high", model claude-opus-5-5, effort high "(per agent definition)".

**Changes:** `src/Cict.EqMaintenance.Infrastructure/Work/InstallationEngine.cs` (`RestoreWorkbookAsync`: voided entry = earliest event of the latest void; latest surviving `registerAmend` before it; manual date from its before snapshot; audit `restoredFrom`); test `RepairU2ab/WorkbookVoidAndOrderTests.cs` (amend -> replacement -> register void, amend -> job -> correction void on RTG, manual date -> replacement -> void, then QC / RTG imports unchanged); new `tools/repair-u2ab/probe-n1.mjs`; docs `DECISIONS.md`, `DATA_CONTRACT.md`, `API_CONTRACT.md`, `UX_SPEC.md` (section 74 note), Repair-U2ab recorded as committed (`1bdc2fb`). No migration, no web change.

**Checks (task LocalDB `EqU2abU2`, deleted at the end; isolated outputs `tmp/u2ab2/`):** build 0 warnings / 0 errors; .NET full run 464 (463 passed, 1 opt-in skip, 0 failed, EQ_REQUIRE_SQL=1) incl. the extended RepairU2ab test and EF no pending model changes (RepairU2z); coverage fresh 0 problems (void restore QC05 / RTG05, history QC 5,302 / RTG 8,781 with 0 missing, repeat import unchanged); re-check probes C and D rerun (`docs/evidence/Repair-U2ab/probe-n1.json`): C returns the amended state (2025-03-26, UserBrand, next 2027-12-22 by life; 0 differences from the amended state), D returns the manual date (2027-06-30, manual; 0 differences), the QC import afterwards unchanged (QC05 refreshed 0) and the rows unchanged. Web not touched (no web checks rerun). Evidence `docs/evidence/Repair-U2ab/` (`probe-n1.json`, `probe-n1.log`, `coverage-fresh-u2ab2.json`, `checks-u2ab2.txt`).

**Open:** a remark entered with Edit remarks while the voided installation was current stays after the void (D-506, as the re-check noted). An Edit current data tied to the voided installation is part of the voided record and is not restored. Parts without a workbook row keep the event-derived behaviour. Still with the user: the F1-F4 and D-520 orchestrator defaults, step 2 L1-L3, RTG Commissioned on. User: restart the preview from the new build (no migration). Next: re-check by the same reviewer, then the U2 repeat. **U2 NOT APPROVED.**

## Repair-U2ab (full pre-U2 review fixes F1-F6; U2-C62) · 4 December 2026

**Outcome:** Complete (D-514..D-519), committed as `1bdc2fb`; re-check by the same reviewer NEEDS FIXES (N1 Medium, [re-check](evidence/U2-full-review/recheck-20261204-U2ab.md)), fixed in Repair-U2ab2 (D-520) above. Run prompt `docs/runs/Repair-U2ab-full-review-fixes-20261204.md`; Lane B. Fixes the full independent pre-U2 review of 4 Dec 2026 ([review](evidence/U2-full-review/review-20261204.md), NEEDS FIXES). The reviewer's open questions were answered by orchestrator defaults that the user can revise: F1 restore workbook values on void; F2 refuse back-dated replacements / Record Original against the workbook history for every role (back-dated corrections through Edit current data, D-479..D-485); F3 no list behaviour change, Fleet Overdue as a SQL count; F4 full register in one export file. Report text for `evidence/Repair-U2ab/REPORT.md` is in the builder's final message (subagents cannot write evidence markdown).

**Runtime:** client "Claude Code subagent eq-build-opus-high", model claude-opus-5-5, effort high "(per agent definition)".

**Changes:** F1 `Work/InstallationEngine.cs` (`RestoreWorkbookAsync`, called from `RecomputeAsync` for job corrections), `Work/SparePartRegister.cs` (`VoidLatestAsync` restores), `Imports/QcPartImporter.cs` (`WorkbookCurrent`, shared `WorkbookValues`, void history counts as workbook-owned); F2 `InstallationEngine.ApplyAsync` (`out_of_order_installation` against the workbook replaced / fitted date with `latestRecordedOn`, Baseline refused with `condition_already_recorded`), `src/eq-web/src/jobs/SparePartsPart.tsx` (`min` and message on Replaced on); F3 `SparePartRegister` (`ClassifyAsync` shared by `ListAsync` and new `OverdueCountsAsync`), `ReadModels/FleetRead.cs`; F4 `Exports/ExportService.cs` (`SpareMaxRows` 25,000, checked from the SQL count before rows are built); F5 Down guards in migrations `20261123101518_TechnicalDataRecordedValues`, `20261125170219_EngineeringApprovals`, `20261201183956_MajorComponentRegister`, `20261202082403_EnsureRtgWorkbookImportKind` (Up unchanged); F6 `API_CONTRACT.md` (codes), `DATA_CONTRACT.md`, `UX_SPEC.md` (section 74), Repair-U2aa "committed as `1b8a494`" in IMPLEMENTATION_STATUS and HANDOVER. Tests: new `RepairU2ab/WorkbookVoidAndOrderTests.cs`; `RepairU2f/LegacyDemoSeedTests.cs` (its back-dated RTG replacement is now refused and recorded on the latest date instead); web `spareCondition.test.tsx` (+1). Tools: `tools/repair-u2z/workbook-coverage.mjs` (EqU2ab guard, void-restore check on QC05 / RTG05 before the repeat import), new `tools/repair-u2ab/probe.mjs` (review probes, timings, Down guards). No migration added (EF no pending model changes).

**Checks (task LocalDB `EqU2abU1`, deleted at the end; isolated outputs `tmp/u2ab/`):** build 0 warnings / 0 errors; .NET full run 464 (463 passed, 1 opt-in skip, 0 failed, EQ_REQUIRE_SQL=1; the first full run had 1 failure, `LegacyDemoSeedTests` recording a back-dated RTG replacement that D-515 now refuses: test updated, class 5/5 and the full rerun pass); EF no pending model changes; new `RepairU2ab` test 1/1; web 279/279 in 24 files (serial), typecheck, lint, build, bundle check 0 failures; coverage fresh 0 problems and upgraded (legacy 7f65067 fixtures, then historical AdminCli 9e2fadd -> 3122c18 -> 3eeb4e2 -> 887ed10, then the current import) 0 problems, void restore QC05 / RTG05 restored in both, history QC 5,302 / RTG 8,781 with 0 missing / duplicate / extra, repeat import unchanged; review probes rerun (`probe.json`): QC05 2020-01-01 replacement 409 `out_of_order_installation` (latest 2020-10-27), a 2026-11-20 record then Admin void restores the workbook row exactly, Admin QC import unchanged and the row stays; QC03 2024-02-13 replacement 409 (latest 2025-03-19), row unchanged, Record Original on Trolley sheave 4 409 `condition_already_recorded`, same date 2025-03-19 allowed. Timing: `GET /fleet` p50 101 ms (before 427), `?type=QC` 44 ms, `/spare-parts?type=QC` 6.9 MB 375 ms, `?type=RTG` 10.4 MB 461 ms, unfiltered export 12,318 rows 974 KB p50 1.5 s. Down guards: each refuses on a seeded task database (rolled-back transaction). P11 REPORT section 3 has an appended dated note. Evidence `docs/evidence/Repair-U2ab/` (probe.json, coverage-{fresh,upgraded}.json, missing CSVs, checks.txt).

**Open:** the four orchestrator defaults (F1-F4) stand until the user revises them. A part voided before this repair whose row also has an earlier `registerAmend` stays app-owned in the import (as D-506) and keeps its blank row; void-only history is refreshed by the next import. The second guard in `EnsureRtgWorkbookImportKind` (fitted date / manual page) is only reached when no RTG import exists and was not exercised separately. `GET /fleet` (101 ms) is above the P11 9.2 ms profile but well under the 300 ms screen. Unchanged and still with the user: step 2 open items L1-L3 and RTG Commissioned on. User: restart the preview from the new build (no migration); try Jobs > Spare parts > a workbook part > Record replacement (date floor) and, as Admin, Void latest entry (the row returns to the workbook values). Next: orchestrator commit, focused or full independent re-check of Repair-U2ab, then the U2 repeat. **U2 NOT APPROVED.**

## Repair-U2aa (3D label word, rear catenary trolley; U2-C60, U2-C61) · 4 December 2026

**Outcome:** Complete (D-511..D-513), committed as `1b8a494`. Run prompt `docs/runs/Repair-U2aa-3d-label-catenary-20261204.md`; Lane B (model change). Report text for `evidence/Repair-U2aa/REPORT.md` is in the builder's final message (subagents cannot write evidence markdown).

**Runtime:** client "Claude Code subagent eq-build-opus-high", model claude-opus-5-5, effort high "(per agent definition)".

**Changes:** U2-C60: `src/eq-web/src/qc/viewerCore.ts` (no "Technical" badge on hidden-part labels), `QcView.tsx` (legend), `styles/u1/equipment-dashboard.css` (flagged hidden labels dashed), `spareTint.test.ts` (+1 test, assertions). U2-C61: `assets/models/source/cict-j526a-sts/params.json` (`catenaryLandsideX` 1300 -> 4500 mm, estimated, user instruction 4 Dec 2026; version 3, revision 22), README; new `artifacts/models/cict-j526a-sts-scene/3/` (v1 / v2 untouched); `DemoSeeder.Scenes.cs` (registers / promotes QC v1-v3, new demo QC bindings v3, earlier QC bindings kept); `RepairU2f/LegacyDemoSeedTests.cs` (QC01 prebound v1, QC02 prebound v2, others v3); tools `tools/u1/model_diff.mjs` (`--base-file`), `tools/repair-u2aa/` (clash, geometry-near, mesh-diff, capture-catenary), `tools/p11/equipment-layout.mjs` (EqU2aaU guard, U2aa label check, U2w branch expects v3), `tools/p11/qc-register-reconcile.mjs` (guard); docs `DECISIONS.md`, `UX_SPEC.md` (section 73, section 71 wording). No migration.

**Checks (task LocalDB `EqU2aaU1`, deleted at the end; isolated outputs `tmp/u2aa/`):** model validation 26/26, floating parts 0, model diff v2 -> v3 0 added / 0 removed / 11 bounds changed / 0 identity changes, mesh diff only the rear catenary set and the catenary rope set, no new clash; build 0 warnings / 0 errors; .NET 463 (462 passed, 1 opt-in skip, 0 failed, EQ_REQUIRE_SQL=1); web 278/278 in 24 files (serial), typecheck, lint, build; equipment layout PASS (U2aa label check included). Evidence `docs/evidence/Repair-U2aa/checks.txt`, screens in `docs/evidence/Repair-U2aa/screens/`.

**Open:** pre-existing and unchanged: every girder rope run (hoist, trolley, catenary) and the trolley rails pass through the waterside upper portal beam box (the beam is one box across the girder level); left for a separate model item if the user wants it. The optional `EQ_U2W_SCREEN_DIR` branch of `equipment-layout.mjs` (Repair-U2w evidence) no longer passes with the 03_12 data (QC01 has 99 flagged parts, not all of which can be placed); not run, not caused by this repair. User: restart the preview from the new build; switching the preview's QC01 to scene version 3 is a separate step (Admin CLI `register-scene-version` and `promote-scene-assets --dir artifacts/models/cict-j526a-sts-scene/3`, then Admin validate / activate), as in Repair-U2w. Next: the full independent review, then the U2 repeat. **U2 NOT APPROVED.**

## Repair-U2y step 2 (03_12 lists in the app, refresh on re-import, QC commissioning, Repair-U2z R1/R2; U2-C58, U2-C59) · 4 December 2026

**Outcome:** Complete (D-504..D-510), committed as `4546fce`. Run prompt `docs/runs/Repair-U2y2-app-import-20261204.md`; Lane B. The app now embeds the 3 December lists (QC 14 x 341 with History, 5,302 events; RTG 46 x 164, 8,781 events). A QC or RTG import re-applies the workbook to every matched part (facts, history events, and the current register row while nothing was recorded on the part in the app), idempotently, without touching user or job data (field precedence in D-506). QC Commissioned on is set once by the QC import (QC01-QC12 2013-02-01, QC13-QC14 2019-02-01; marker audit `equipment.commission`; no migration). The Admin preview shows per crane **Refresh** and, for QC, **3D remap** (R1), notes for held parts and commissioning changes. The D-503 mesh swap never takes a mesh whose owner stays in use (R2), with tests for every skip branch. Report text for `evidence/Repair-U2y/STEP2-REPORT.md` is in the builder's final message (subagents cannot write evidence markdown).

**Runtime:** client "Claude Code subagent eq-build-opus-xhigh", model claude-opus-5-5, effort xhigh "(per agent definition)".

**Changes:** `src/Cict.EqMaintenance.Infrastructure/Imports/QcPartImporter.cs`, `PartWorkbook.cs`, `DemoSeeder.Eq.cs`, `Cict.EqMaintenance.Infrastructure.csproj`; `assets/reference/qc-selected-part-list-history-20261203.xlsx` and `rtg-selected-part-list-final-20261203.xlsx` added (byte-identical to the 03_12 outputs), the 01_12 QC and 02_12 QC / RTG reference files deleted (unused); `src/eq-web/src/admin/ComponentHierarchyPage.tsx`, `admin.test.tsx`; tests `RepairU2y/WorkbookRefreshTests.cs` (new), `RepairU2z/WorkbookRestoreTests.cs`, `RepairU2f/LegacyDemoSeedTests.cs`; tools `tools/p11/{qc,rtg}-register-reconcile.mjs`, `tools/p11/equipment-layout.mjs`, `tools/repair-u2z/{qc-reconcile,workbook-coverage}.mjs`; docs `DATA_CONTRACT.md`, `API_CONTRACT.md`, `UX_SPEC.md` (section 72), `DECISIONS.md`; evidence `docs/evidence/Repair-U2y/step2-*` (coverage fresh / upgraded JSON, missing CSVs, check_03, checks, RTG preview screenshot). Step 1 item: QC Summary row 23 now says "design or measured life"; QC 03_12 output regenerated, `check_03.py` exit 0, SHA-256 c6c94b73...9815.

**Checks (task LocalDB `EqU2y2U1`, deleted at the end; isolated outputs `tmp/u2y2/`):** build 0 warnings / 0 errors (also after deleting the older reference files); .NET full run 463 (462 passed, 1 opt-in skip, 0 failed, EQ_REQUIRE_SQL=1) incl. RepairU2y 18/18 and RepairU2z / RepairU2f updated; EF no pending model changes; web 277/277 in 24 files (serial), typecheck, lint; coverage fresh 0 problems and upgraded (historical AdminCli 9e2fadd -> 3122c18 -> 3eeb4e2 -> 887ed10, then the current import) 0 problems, history QC 5,302 / RTG 8,781 stored with 0 missing / duplicate / extra, 10 user records (condition, replacement, manual next date, correction, app remark on QC03 and RTG05) kept, repeat unchanged; QC reconcile 14 x 341 PASS, repeat unchanged (0 refreshed, 0 remapped); RTG reconcile 46 x 164 PASS; equipment layout PASS (2 expectations moved to the 03_12 history). Evidence `docs/evidence/Repair-U2y/step2-checks.txt`.

**Open:** RTG Commissioned on unchanged (no rule given). The QC history table labels its date column "Replaced date"; the new Original rows show the fitted (commissioning) date there (RTG says "Fitted date"), and their reason shows the list's source reference "docs/DECISIONS.md!D-487"; relabel if the user wants (Lane A). A part with a pending approval request is not refreshed until the request is decided (reported as held). Upgraded databases that still hold the legacy demo's register-recorded Original on QC01 Boom Wire Rope keep its life prediction, which follows the new Commissioned on (2021-11-01, overdue, on the replay). An Admin binding validation by exact keys alone would still move the left short rail back until the next QC import (D-503). Focused Claude review PASS ([review](evidence/Repair-U2y/review-claude-step2-20261204.md); Low L1 Commissioned on preview shows only the new date, L2 held approvals can still go stale via commissioning/Restore, L3 held events counted; N2 D-472 unticks end when Not-recorded parts get a condition). Next: the user's answers on L1-L3 / RTG commissioning, then the full independent review and the U2 repeat. User: restart the preview from the new build, Admin > Component hierarchy > Preview QC workbook > Confirm, then RTG. **U2 NOT APPROVED.**

## Repair-U2z2 (review fixes + left short-rail mesh, U2-C59) · 4 December 2026

**Outcome:** Complete (D-499..D-503); focused Claude re-check PASS ([re-check](evidence/Repair-U2z/review-claude-20261204-recheck.md); Low R1 preview remap count and R2 active-owner guard go into Repair-U2y step 2); committed with Repair-U2z. Focused Claude review of Repair-U2z was NEEDS FIXES; fixed M1 (RTG imports retired user-added major components: the retirement now covers only stale workbook links and legacy positions without a sub-assembly, on QC and RTG), L1 (row link also needs the row's sub-assembly, looked up without creating groups), L2 (`position.restore` audit with before/after per restored part; a `designation` history row and register revision when the flag returns, excluded from the import's preservation test), L3 (integration test: stale link with an active owner and another identity, swapped same-name rows, user-added RTG07/QC01 components, audits, designation history, left-mesh binding on fresh and upgraded states; web test for the Restore column incl. a missing `restored`), N2 (coverage tool comment and reverse-check label). User decision applied: QC "Short rail - left side" binds to the mesh `trolley.rail.short-rail.left` on every QC (D-503): the QC import swaps that mesh's binding entry with the row's hinge-joint entry in one statement (adminMapping, note, `scene.binding.remap` audit; never takes a mesh from another workbook part; same sub mechanism required; idempotent), or moves the row's entry onto the mesh if it is unbound. The hinge joint keeps the retired legacy position (geometry / area only). N1 (matched rows do not refresh spec/life/due/brand) is left to Repair-U2y step 2 as instructed. No migration (EF no pending model changes).

**Runtime:** client "Claude Code subagent eq-build-opus-high", model claude-opus-5-5, effort high "(per agent definition)".

**Changes:** `src/Cict.EqMaintenance.Infrastructure/Imports/QcPartImporter.cs`, test `tests/Cict.EqMaintenance.Api.IntegrationTests/RepairU2z/WorkbookRestoreTests.cs`, web test `src/eq-web/src/admin/admin.test.tsx`, tools `tools/repair-u2z/workbook-coverage.mjs` (N2 wording, 3D left-mesh check), `tools/repair-u2z/qc-reconcile.mjs` and `tools/p11/qc-register-reconcile.mjs` (EqU2z2U guard); evidence `docs/evidence/Repair-U2z/missing-parts.csv`, `coverage-{fresh,upgraded,drift}.json` regenerated. `docs/evidence/Repair-U2z/FIXES-U2z2.md` is in the builder's final report (subagents cannot write it).

**Checks (task LocalDB `EqU2z2U1`, deleted at the end; isolated outputs `tmp/u2z2/`):** build 0 warnings / 0 errors; .NET full run 445 (444 passed, 1 opt-in skip, 0 failed, EQ_REQUIRE_SQL=1) incl. RepairU2z 2/2; coverage of 12,318 rows plus the 14 QC left-mesh checks: fresh 0, upgraded (historical AdminCli 9e2fadd -> 3122c18 -> 3eeb4e2 -> current) 0, drift 4 before (QC01 left rail missing + its mesh, RTG07 renamed tyre + its row) / 0 after, repeat preview 0, undesignate via Admin API 400; QC reconcile 14 x 341 PASS, repeat unchanged; web 275/275 (serial), typecheck, lint.

**Open:** an Admin binding re-validation by exact keys alone would put the left short rail back on the hinge-joint mesh until the next QC import (documented in D-503). Next: Repair-U2y step 2 (N1, R1, R2), Claude builder. User: restart the preview and run Admin > Component hierarchy > Preview / Confirm for QC (and RTG). **U2 NOT APPROVED.**

## Repair-U2z (QC01 short rails missing, U2-C59) · 3 December 2026

**Outcome:** Complete locally (D-496..D-498), not committed. Root cause: `PartWorkbookImporter` (`QcPartImporter.cs`) treated a stored `ComponentWorkbookRow` as proof and skipped all position facts on later imports, so a workbook part that was retired, undesignated or renamed after its first import stayed out of Jobs, tree and right card while every import said "unchanged"; a duplicate row link made the import throw. Fix: a row link needs the row's component identity; matched workbook parts are restored in place (active, major, workbook name; ID/condition/history/installations/bindings kept); stale links retire; per-crane `restored` count (Admin preview **Restore** column). No migration.

**Runtime:** client "Claude Code subagent eq-build-opus-high", model claude-opus-5-5, effort high "(per agent definition)".

**Changes:** `src/Cict.EqMaintenance.Infrastructure/Imports/QcPartImporter.cs`, `src/eq-web/src/admin/ComponentHierarchyPage.tsx`, test `tests/Cict.EqMaintenance.Api.IntegrationTests/RepairU2z/WorkbookRestoreTests.cs`, tools `tools/repair-u2z/workbook-coverage.mjs`, `tools/repair-u2z/qc-reconcile.mjs`, `tools/p11/qc-register-reconcile.mjs` (Jobs search check, EqU2z guard), `tools/p11/equipment-layout.mjs` (guard); evidence `docs/evidence/Repair-U2z/missing-parts.csv`, `coverage-{fresh,upgraded,drift}.json`.

**Checks (task LocalDB `EqU2zU1`, deleted at the end; isolated outputs `tmp/u2z/`):** build 0 warnings/errors; .NET 444 (443 passed, 1 opt-in skip, 0 failed), then RepairU2z 2/2 (restore test + EF no pending model changes); the restore test fails on the old importer (duplicate key 69). Coverage of 12,318 workbook rows: fresh 0 problems, replayed preview history (historical AdminCli 7f65067 -> 9e2fadd -> 3122c18 -> 3eeb4e2 -> current) 0, Admin-drift rehearsal 3 before / 0 after import. QC reconcile with search: 14 x 341 PASS, repeat import unchanged. Web 274/274 (serial; parallel run had 3 unrelated 3D timeouts that pass on rerun), typecheck, lint.

**Open:** the preview database was not read (boundary), and the replayed history did not reproduce the loss, so the exact preview state is inferred (an Admin deactivate/undesignate/rename reproduces it exactly). If Restore shows 0 for QC01 and the rails are still missing, run the read-only query in the builder report and share it. `docs/evidence/Repair-U2z/REPORT.md` could not be written by the subagent (harness rule): save it from the builder's final report. The left short-rail mesh question was answered by the user and done in Repair-U2z2 (D-503). Next: focused independent review of Repair-U2z, then Repair-U2y step 2. **U2 NOT APPROVED.**

## 3 December 2026 session: Repair-U2w, U2x, U2x2, U2-C56, U2-C57

**Outcome:** all complete and committed on main (not pushed): `db70121` Repair-U2w (U2-C51..C53, D-473..D-475), `6111ec5` Repair-U2x + U2-C56 (D-476..D-478), `40ae8b0` Repair-U2x2 review fixes (D-479..D-485), `18a48b5` U2-C57 (D-486). Focused Claude review (`eq-review-opus-high`): Part 1 PASS, Part 2 PASS, U2x2 re-check PASS. [Review prompt](runs/Review-U2w-U2x-focused-20261203.md).

**Runtime:** builders Codex CLI `gpt-6.2-sol` / high via `tmp/run-u2f.ps1` (U2w, U2x, U2x2); U2-C56 and U2-C57 inline (Lane A).

**Checks:** .NET 442 passed / 1 opt-in skip (U2x2 builder); reviewer targeted runs 62/62 and full 438/439. Web 274/274, typecheck, lint, build. Model v2 validation 26/26, model diff one decal added, 18/18 checksums. No screenshot for U2-C56 / U2-C57 (preview behind the Portal sign-in).

**For the user's preview:** restart the API so migration `20261203074046_SparePartConditionSchedule` applies. Life precedence changed: a per-equipment life override now beats the workbook life, so a part where an Admin had set an override changes its prediction. Existing QC bindings stay on model v1; switch with `register-scene-version` / `promote-scene-assets` and Admin binding validation (Repair-U2w REPORT step 2).

**Open:** `documents/QC Major Components Update 20_11_2026.xlsx` is modified in the working tree since 2 December and was left out of every commit (protected source; ask the user). Next per plan: one full independent review of all changes since the last full review, then the U2 repeat. U2 NOT APPROVED.

## Repair-U2v (spare part right-card visibility, U2-C50) · 2 December 2026

**Outcome:** Complete locally (D-472), not committed. Jobs > Spare parts condition gets a Card tick per part, a Hidden tag and a Right card filter with SQL counts. The equipment page's Spare part status list follows the tick. Read rule after the focused-review fixes: with no choice the default applies (Not recorded hidden, others shown). An untick ends for good when the first condition is recorded, when the part becomes Overdue or Due soon (unless an Admin unticked it during that flag), or when its predicted date changes. Also fixed: the Down guard (L2) and a no-op for requests equal to the default (L3). The migration was edited in place; it had only been applied to the task databases. A flagged part is hidden only by an Admin (403 `visibility_admin_only`). Each change is audited as `sparepart.visibility`.

**Runtime:** client "Claude Code subagent eq-build-opus-high", model `claude-opus-5-5`, effort high "(per agent definition)"; Codex was at its usage limit. [Run prompt](runs/Repair-U2v-spare-visibility-20261202.md).

**Changes:** domain `SparePartVisibility`, EF config and migration `20261202170726_SparePartRightCardVisibility` (idempotent), `SparePartRegister` (rule, list filter, `VisibilityAsync`), `WorkEndpoints` (PUT route, `visibility` query), `WorkRequests`, `FleetRead` (`shownInRightCard`); web `jobs/SparePartsPart.tsx`, `jobs/types.ts`, `fleet/CurrentPanel.tsx`, `styles/u1/jobs.css`; tests `RepairU2v/SpareVisibilityTests.cs`, `src/eq-web/src/repairU2v.test.tsx`; tools `p11/equipment-layout.mjs` (visibility step, canvas resize wait) and `p11/qc-register-reconcile.mjs` (instance guard accepts `EqU2pV*`); docs API_CONTRACT, DATA_CONTRACT, UX_SPEC, DECISIONS. The evidence screenshot is `evidence/Repair-U2v/screens/jobs-card-visibility-1440.png`.

**Checks:** task LocalDB `EqU2pV1`, then `EqU2pV2` for the fixes (both deleted at the end), with isolated outputs under `tmp/u2v/`. The build passed with 0 warnings, and EF reported no pending changes. .NET ran 436 tests after the fixes (435 passed, 1 live-issuer skip, 0 failed); RepairU2v passed 20/20. Web passed Vitest 261/261, typecheck, lint, build and the bundle guard. Layout: 27/27.

**Open for the orchestrator and the user:** `docs/evidence/Repair-U2v/REPORT.md` could not be written by the subagent (harness rule). Save it from the builder's final report. By default 313 of QC01's 341 parts are Not recorded, so the right card lists only the recorded and flagged parts until users tick more; this is the user's decided default. Recommend a re-check by the focused reviewer, then commit. Restart the user's preview API so the migration applies.

## Repair-U2l (U2 model loading spinner, U2-C15) · 27 November 2026

**Outcome:** Complete locally (D-417). While the 3D view loads (viewer code, scene/binding read, manifest and model download/parse) the model area shows a small centred spinner with "Loading 3D model…" (`role=status`, `aria-live`; still for reduced motion and `motion=off`), first in a pending area of the viewer's stage size, then over the viewer stage until ready. The stretched Fleet type illustration ("Loading the QC view") and the bottom "Loading the crane model…" notice are gone. "3D unavailable" and "No verified model association" use the compact cube icon for QC and RTG with unchanged texts and actions; ES keeps its stage-1 type icon; Fleet cards and the header keep their illustrations. The unused `TypeThumbnail` helper is removed. No API, data, viewer core, `documents/` or Portal change.

**Runtime:** client "Claude Code subagent eq-build-opus-high", model `claude-opus-5-5`, effort high (per agent definition); recommended profile for the pack's Repair: Claude Code `claude-opus-5-5` / high (Codex `gpt-6.1-sol` / high); paused and resumed by the orchestrator after a session restart; no fallback or escalation. [Run prompt](runs/Repair-U2l-loading-spinner-20261127.md) · Report: `evidence/Repair-U2l/REPORT.md` (the builder subagent could not create it; its text is in the builder's final report for the orchestrator to save). Requirement IDs: U2-C15, U2-C07, U1-C29.

**Changes:** `src/eq-web/src/fleet/common.tsx`, `src/eq-web/src/qc/QcView.tsx`, `src/eq-web/src/fleet/EquipmentPage.tsx`, `src/eq-web/src/styles/app.css`; tests `src/eq-web/src/qc/modelLoading.test.tsx` (new, 9 tests); walkthrough `tools/repair-u2l/verify-loading.mjs` (new); docs DECISIONS (D-417), UX_SPEC s68, API_CONTRACT, TEST_REPORT, this file, IMPLEMENTATION_STATUS.

**Checks:** isolated validation with required SQL (task LocalDB `EqU2lLoad`): backend 414 (413 passed, 1 optional live-issuer skip, 0 failed), web 220/220, typecheck, lint, build, bundle guard; 8 of the 9 new unit tests fail against the `0b75307` source; loading walkthrough before 8/8 (illustration reproduced) and after 41/41 (QC01 and RTG01 at 1440/390 px with delayed scene, manifest and model; unavailable states; motion; no console errors); P10 bound-QC viewer 74/74; scene walkthrough 42/42. Local SwiftShader Chrome only. Evidence in `docs/evidence/Repair-U2l/`.

**Open for the orchestrator and the user:** save `REPORT.md` from the builder's final report; update the `CLAUDE.md` / `AGENTS.md` status line (proposed text in the builder's final report). The user's preview ports 5174/5180/5310 were no longer listening after the session restart during this run (this run never used them); refresh the preview. **Next:** orchestrator preview refresh, the focused independent Claude check (Repair-U2g..U2l), then the U2 repeat. **U2 NOT APPROVED.** P12 has not started; deployed G1 stays P12/R05 under D-269. No commit, push or deployment by the builder.

## Repair-U2k (U2 Component positions keep the list, U2-C14) · 27 November 2026

**Outcome:** Complete locally (D-415–D-416; U2-C14 supersedes D-413). In a workbook group's Technical tab, the Component positions are lines in the U1 spare-line pattern. With a 3D view a line click goes through the Repair-U2j `selectFromCard` route: it frames the part as D-409, keeps the Technical tab, the group list (`card=group:<id>`), search and scroll, and opens and marks the line in place; Back/Forward move the selection and the open, marked line together (one shared open-line hook for spare and component lines). The opened line shows the part's own technical record read-only from the existing part-scoped read: Installed item, then Specifications and Source documents as folded disclosures with their counts that open in place (View / Download kept), and Open in Jobs for the part's exact history for EQ Jobs users who are not Management-only. Without WebGL or a binding a click only opens the line. The tree, 3D picks and labels, breadcrumb, area choice and links from other pages still narrow; Reset returns to the whole equipment. RTG/ES have no component workbook. No API, data, viewer, `documents/` or Portal change.

**Runtime:** client "Claude Code subagent eq-build-opus-xhigh", model `claude-opus-5-5`, effort xhigh (per agent definition); recommended profile for the pack's Repair: Claude Code `claude-opus-5-5` / high (Codex `gpt-6.1-sol` / high); no fallback or escalation. [Run prompt](runs/Repair-U2k-component-positions-20261127.md) · Report: `evidence/Repair-U2k/REPORT.md` (the builder subagent could not create it; its text is in the builder's final report for the orchestrator to save). Requirement IDs: U2-C14, U2-C13, D-409, D-410, D-412, D-413, U1-C78, U1-C80, AM08/AM09.

**Changes:** `src/eq-web/src/fleet/CurrentPanel.tsx`, `src/eq-web/src/fleet/EquipmentPage.tsx`, `src/eq-web/src/styles/app.css`; tests `src/eq-web/src/qc/cardSelection.test.tsx` (3 new U2-C14 tests); walkthroughs `tools/repair-u2k/verify-components.mjs` (new), `tools/p10/workbook-checks.mjs` (AM09-PART); docs DECISIONS (D-415, D-416; D-413 marked superseded), UX_SPEC s66/s67, DATA_CONTRACT s18.1, API_CONTRACT, TEST_REPORT, this file, IMPLEMENTATION_STATUS.

**Checks:** isolated validation with required SQL (task LocalDB `EqU2kComp`): backend 414 (413 passed, 1 optional live-issuer skip, 0 failed), web 211/211, typecheck, lint, build, bundle guard; the 3 new unit tests fail against the `72c14de` source; component walkthrough before 4/4 (D-413 drill-down reproduced) and after 40/40 (QC01 at 1440/390 px plus WebGL-disabled Chrome); P10 bound-QC viewer 74/74; scene walkthrough 42/42; Repair-U2j card 68/68 and Repair-U2i viewer 97/97 (a first run was 96/97: its job replacement-line framing check timed out once after 20 s, with the view already switched to Technical; it did not reproduce on the repeat; both runs kept) as regressions. Local SwiftShader / WebGL-disabled Chrome only. Evidence in `docs/evidence/Repair-U2k/`.

**Open for the orchestrator and the user:** save `REPORT.md` from the builder's final report; update the `CLAUDE.md` / `AGENTS.md` status line (proposed text in the builder's final report); refresh the user's preview. The demo seed links no source documents to QC01 parts, so View / Download inside an opened line is covered by unit tests only. **Next:** orchestrator preview refresh, the focused independent Claude check (now covering Repair-U2g..U2k), then the U2 repeat. **U2 NOT APPROVED.** P12 has not started; deployed G1 stays P12/R05 under D-269. No commit, push or deployment by the builder.

## Repair-U2j (U2 card selection keeps the list, U2-C13) · 27 November 2026

**Outcome:** Complete locally (D-412–D-414). With a 3D view, a click on a spare line or on a project/special-job card in the equipment page's right card frames its part (or the job's submechanism or main mechanism) exactly as D-409, while the card keeps its tab, list scope (whole equipment or the earlier tree/3D selection), search, spare flag and job status filters, and scroll; the clicked line opens in place and is marked (`aria-current`, U1 selected-tree pale gold with a gold edge). Back/Forward move the selection and the open, marked line together; saved links keep the list through the client-only `card` parameter. The tree, 3D picks and labels, breadcrumb, area choice and Technical component links (D-413) still narrow; Reset clears the selection, folds the lines and returns the card to the whole equipment. ES, no binding and no WebGL: a card click only opens its line. D-414: the viewer's automatic Technical switch (or isolation exit) replaces the history entry of the selection, removing a Back trap present since D-409. No API, data, `documents/` or Portal change.

**Runtime:** client "Claude Code subagent eq-build-opus-xhigh", model `claude-opus-5-5`, effort xhigh (per agent definition); recommended profile for the pack's Repair: Claude Code `claude-opus-5-5` / high (Codex `gpt-6.1-sol` / high); no fallback or escalation. [Run prompt](runs/Repair-U2j-card-selection-20261127.md) · [Report](evidence/Repair-U2j/REPORT.md). Requirement IDs: U2-C13, D-409, D-410, U1-C78, AM08/AM09.

**Changes:** `src/eq-web/src/fleet/EquipmentPage.tsx`, `src/eq-web/src/fleet/CurrentPanel.tsx`, `src/eq-web/src/qc/QcView.tsx`, `src/eq-web/src/styles/app.css`; tests `src/eq-web/src/qc/cardSelection.test.tsx` (new), `src/eq-web/src/qc/rtgView.test.tsx`; walkthroughs `tools/repair-u2j/verify-card.mjs` (new), `tools/p10/workbook-checks.mjs`; docs DECISIONS, UX_SPEC s66, DATA_CONTRACT s18.1, API_CONTRACT, TEST_REPORT, this file, IMPLEMENTATION_STATUS.

**Checks:** isolated validation with required SQL (task LocalDB `EqU2jCard`): backend 414 (413 passed, 1 optional live-issuer skip, 0 failed), web 208/208, typecheck, lint, build, bundle guard; card walkthrough before 16/16 (defect reproduced) and after 68/68 (QC01/RTG01, 1440/390 px; first after run 58/68 kept as evidence); P10 bound-QC viewer 74/74; scene walkthrough 42/42; Repair-U2i viewer 97/97 as regression. Local SwiftShader Chrome only. Evidence in `docs/evidence/Repair-U2j/` (the builder subagent could not create `REPORT.md` there; its text is in the builder's final report for the orchestrator to save).

**Open for the orchestrator and the user:** update the `CLAUDE.md` / `AGENTS.md` status line (proposed text in the builder's final report; the builder does not edit them); refresh the user's preview; D-413 (Technical component links still drill down) is a builder choice the user can change. **Next:** short independent Claude check of Repair-U2j, then the U2 repeat. **U2 NOT APPROVED.** P12 has not started; deployed G1 stays P12/R05 under D-269. No commit, push or deployment by the builder.

## Repair-U2i (U2 viewer adjustments U2-C09..C12) · 26-27 November 2026

**Outcome:** Complete locally (D-408–D-411). U2-C09: the J526A "M House (Machinery House)" label sits on the machinery-house enclosure in Overall and Technical; the check of every other label also moved the RTG "04 Gantry" label from mid-span onto the front stair-side bogie (display-only anchors; no manifest, GLB, checksum or binding change). U2-C10: with a 3D view, a spare line, a spare-register link or a job replacement-line link selects the part and frames it exactly like the mechanism tree ("At unit" items frame their unit; No visual keeps the camera and now keeps its notice); internal parts open Technical. U2-C11: Reset after a label, pick, spare, tree selection or isolation clears the selection and returns to the whole equipment, keeping tab, Overall/Technical and RTG Flat/3D. U2-C12: the RTG stands on an illustrative yard at tyre contact level in 3D and Flat; QC quay/sea and `rtg-workbench/` unchanged.

**Runtime:** started as Codex CLI exec `gpt-6.2-sol` / xhigh, stopped at the Codex usage limit with uncommitted work ([handover](evidence/Repair-U2i/handover-20261126-2347.md)); completed by client "Claude Code subagent eq-build-opus-xhigh", model `claude-opus-5-5`, effort xhigh (per agent definition), which reviewed and corrected the Codex edits and ran all checks. [Run prompt](runs/Repair-U2i-viewer-20261126.md).

**Checks:** isolated validation with required SQL: backend 414 (413 passed, 1 optional live-issuer skip, 0 failed), web 199/199, typecheck, lint, build, bundle guard; viewer walkthrough before 13/13 (reproduced) and after 97/97 (QC01/RTG01, 1440/390 px); P10 bound-QC viewer 74/74; scene walkthrough 42/42. Evidence in `docs/evidence/Repair-U2i/` (the builder could not create `REPORT.md` there; its text is in the builder's final report for the orchestrator to save).

**Open for the orchestrator:** `documents/SOW_V2.md` carries a Codex paragraph without a documents authorisation for U2-C09..C12 (revert recommended; the Claude session cannot write `documents/`); update the `CLAUDE.md` / `AGENTS.md` status line; refresh the user's preview. **Next:** focused independent Claude check of Repair-U2i, then the U2 repeat. **U2 NOT APPROVED.** P12 has not started; deployed G1 stays P12/R05 under D-269. No commit, push or deployment by the builder.

## Repair-U2h (legacy demo seed upgrade) · 26 November 2026

**Outcome:** Complete locally (D-406–D-407). A verified model association no longer skips instantiation for a legacy QC/RTG lacking confirmed scene positions. Existing confirmed IDs and opening status history are preserved. Scene registration/promotion and the demo replay now commit together or roll back together, including cleanup of newly written protected files on refusal.

**Runtime:** Codex CLI exec (terminal tab), `gpt-6.2-sol` / `high`. Full isolated validation with required SQL passed. Historical-upgrade tests passed 3/3; upgraded scene and demo walkthroughs passed 44/44 and 25/25; Admin and viewer walkthroughs passed 23/23 and 72/72. See [Repair-U2h evidence](evidence/Repair-U2h/REPORT.md).

**Next:** The orchestrator reseeds the untouched preview, then runs the focused independent Claude re-check and U2 repeat. **U2 NOT APPROVED.** P12 has not started; deployed G1 stays in P12/R05 under D-269.

## Repair-U2g (Repair-U2f review findings) · 26 November 2026

**Outcome:** Complete locally with builder evidence for F1–F7 and Q1–Q5 (D-401–D-405). EQ due-date clears/extensions, FAC due-date extensions and recurring-to-one-time conversion are gated; first technical values are immediate and leadership assignment checks the matching Portal role. The demo history upgrade is idempotent. ES alone retains the stage-1 Fleet label; the two Word copies and prompt-pack hashes are reconciled.

**Runtime:** Codex CLI exec (terminal tab), `gpt-6.2-sol` / `xhigh`. [Run prompt](runs/Repair-U2g-review-fixes-20261126.md) · [Builder report](evidence/Repair-U2g/REPORT.md).

**Checks:** 410 backend passed (strict SQL, one optional live-issuer skip), 190 web passed, 167 walkthrough assertions passed, approval review probes 49/49 and 46/46, demo/browser 31/31 and upgrade 6/6. U2 **NOT APPROVED**; next is the focused independent Claude re-check, then the U2 repeat. P12 and deployed G1 remain gated (D-269). No commit, push, or deployment from the builder.

## Repair-U2f-3 (U2-C07 QC and draft RTG 3D for all units) · 25-26 November 2026

**Outcome** Complete locally with builder evidence. The U1-approved J526A scene binds to QC01-QC14 and the draft RTG workbench scene (revision 2.8, 300 parts) to RTG01-RTG46 through the existing Admin workflows in `seed-demo`; the RTG renders in the same viewer and route with Flat/3D, Overall/Technical, isolation, its own technical sheet and a "Draft model" tag. ES keeps "3D view not available in stage 1". U2 remains **NOT APPROVED**; P12 has not started. Next: independent Claude review of Repair-U2f (U2f-1 to U2f-3), then the U2 repeat.

- **Actual runtime** Started as Codex CLI exec `gpt-6.2-sol` / xhigh; stopped by the Codex usage limit at 23:33 on 25 November with no check recorded as final. On the user's decision ("Claude finishes now") the run was completed by the Claude Code subagent "eq-build-opus-xhigh", model `claude-opus-5-5`, effort xhigh (per agent definition), from the uncommitted tree. The prepared Codex resume prompt was not used. [Run prompt](runs/Repair-U2f-3-qc-rtg-3d-20261125.md) · [Takeover note](evidence/Repair-U2f/3/handover-20261125-2345.md)
- **Changes** RTG asset copy `artifacts/models/cict-zp12-1874-rtg-provisional/1` (byte-identical to `rtg-workbench/model/1`, which is unchanged); `RtgModelReference.cs`, `SceneRegistrar.cs` (checksum register, draft RTG family, RTG profile, QC height guards kept), `SceneEquipmentTypes`, `SceneBindingAdmin.cs`, `SceneAssets.cs`, `FleetRead.cs` (eligibility, `sceneNotValidated`), `DemoSeeder.Scenes.cs` and AdminCli `seed-demo`; viewer `QcView.tsx`, `viewerCore.ts` (Flat orthographic camera, family-specific home), `EquipmentPage.tsx`, `FleetPage.tsx`, `sceneIndex.ts`; family-neutral `tools/model-generator/validate.mjs`; tests `RepairU2f/RtgSceneTests.cs`, `qc/rtgView.test.tsx`; walkthrough `tools/repair-u2f/verify-scenes.mjs` and adjusted P09/P10/P11 harness/demo drivers; contracts (API, DATA B1/s10.9, ARCHITECTURE s7, UX_SPEC, LOCAL_DEVELOPMENT, SOW V2) and the authorised prompt-pack lines. Decisions D-396 to D-400.
- **Checks** Strict isolated validation (`EQ_REQUIRE_SQL=1`, task LocalDB `EqU2f3Repair`): 409 backend tests, 408 passed, 1 optional live-issuer skip, 0 failed; web 190/190 (17 files), typecheck, lint, isolated build, bundle guard. Model validation: J526A validated with the same 26 checks and results as `90d47ce`; RTG validated, 29 checks. Scene walkthrough 42/42 (binding counts 14 QC + 46 RTG, protected access, RTG load/select/Flat/isolate/technical sheet/Draft tag/phone, QC and RTG fallbacks 401/403/404/checksum/schema/context loss/no WebGL, previous-demo upgrade, hardware-GPU spot check). P10 bound-QC viewer 72/72; P09 dashboards 54/54; fresh `seed-demo` replay and U1 comparison 25/25; accessibility 20/20. RTG performance spot check (local Intel UHD 630): RTG01 load 1.9 s, 64 fps ten-second orbit, 341 draw calls, 134,740 triangles. Evidence in `evidence/Repair-U2f/3/`; the run report text is in the builder's final report to the orchestrator.
- **Open** `documents/` is not writable in this session: `documents/prompt-pack/PACK_MANIFEST.json` still lists the earlier bytes/sha256 of `APPROVED_REQUIREMENTS.md` (now 37833 bytes, `c15e53cc…c2c9bf`) and `EQ_MAINTENANCE_IMPLEMENTATION_PROMPT_PACK.md` (now 81630 bytes, `24123b31…8907e9`); the Codex edit also changed the stage-1 exclusion "full RTG/ES 3D authoring" to "ES 3D authoring", which should be restored (the app integrates the drafted RTG model; it does not author RTG geometry; recompute the checksum afterwards). CLAUDE.md and AGENTS.md status lines were not edited by the subagent (proposed text in the run report). The RTG model stays provisional geometry (rtg-workbench source audit); the office-PC FPS budget (OPS03) is still unmeasured.
- **Boundaries** Task databases dropped; task LocalDB instance `EqU2f3Repair` stopped and deleted; ports released. No commit, push, deployment, live IIS, shared SQL or user-preview change. P12 and deployed G1 remain pending.

## Repair-U2f-2 (U2-C06 Engineering hierarchy and approvals) · 25 November 2026

**Outcome** Complete locally with builder evidence. Engineering assignments, scoped approvals and the seeded examples are in place. Original Portal roles, token, CictEng.Auth and G1 are unchanged. U2 remains **NOT APPROVED**. Next is Repair-U2f-3 for U2-C07.

- **Actual runtime** Codex CLI exec in the orchestrator's terminal tab, `gpt-6.2-sol` / `xhigh`. [Exact run prompt](runs/Repair-U2f-2-hierarchy-approvals-20261125.md)
- **Changes** Local hierarchy and approval ledger migration `20261125170219_EngineeringApprovals`, critical EQ/FAC command gates, Admin > Access and Approvals UI, demo hierarchy and approval examples, and contracts. Decisions D-393 to D-395.
- **Checks** Strict isolated validation: 406 backend passes, one optional live-issuer skip and 186 web passes. Five affected walkthroughs 167/167; isolated desktop and phone approval walkthrough 20/20; demo replay 24/24. [Report and artifacts](evidence/Repair-U2f/2/REPORT.md)
- **Boundaries** Task LocalDB and ports cleared. No commit, push, deployment or user preview changes. P12 and deployed G1 remain pending.

## Repair-U2f-1 (U2-C05 asset codes and U2-C08 demo data) · 25 November 2026

**Outcome** Complete locally with builder evidence. The 67-asset register and repeatable U1 work replay are available through AdminCli. U2 remains **NOT APPROVED**. Next is Repair-U2f-2 for U2-C06. [Report](evidence/Repair-U2f/1/REPORT.md)

- **Actual runtime** Codex CLI exec in the orchestrator's terminal tab, `gpt-6.2-sol` / high. [Exact run prompt](runs/Repair-U2f-1-codes-demo-data-20261125.md)
- **Changes** `FixtureSeeder.cs`, `DemoSeeder*.cs`, AdminCli, `assets/demo/u1-records.json`, Fleet and equipment display, compatibility projections, tests and walkthrough fixtures. Decisions D-390 to D-392. [Local demo setup](LOCAL_DEVELOPMENT.md#local-u1-demo-data-u2-c05-and-u2-c08)
- **Checks** Strict isolated validation passed with 404 backend passes including 277 SQL, one optional live-issuer skip, and 186 web passes. Six affected walkthroughs passed 244/244. Seeded Chrome check passed 23/23 with 28 app and U1 screenshots. The prior-fixture rehearsal preserved all five equipment and status event IDs. [Evidence](evidence/Repair-U2f/1/REPORT.md)
- **Boundaries** Task LocalDB, protected stores and port listeners were cleared. Changes remain uncommitted for the orchestrator. P12 and deployed G1 remain pending.

## Repair-U2e (U2 parity review repeat N1: Escape and the unsaved-changes guard) - 24 November 2026

**Outcome:** repair completed locally, builder evidence only. **N1 fixed: every Escape on a dirty Add special job / Edit job form alternates guard / form, the form never closes past the guard and the buttons keep working; real-input check 22/22; acceptance matrix 89 PASS / 6 BLOCKED / 2 NOT RUN / 0 FAIL. N2 accepted (unchanged). U2 remains NOT APPROVED; nothing committed; P12 not started.** [REPORT](evidence/Repair-U2e/REPORT.md) · [acceptance matrix](evidence/Repair-U2e/acceptance-matrix.md) · [real-input result](evidence/Repair-U2e/real-input-escape.json) · [exact prompt](runs/Repair-U2e-n1-escape-20261124-2327.md)

- **Recommended profile:** Claude Code `claude-opus-5-5` / high (pack Repair default; Codex `gpt-6.1-sol` / high). **Actual runtime:** Claude Code CLI `claude-opus-5-5` / **high** (stated by the user for this session), one terminal session started by the orchestrator; no subagent, fallback or escalation.
- **Requirement IDs:** U2-C04 (U1-approved feature parity), UX_SPEC s130 (dirty forms ask before closing), F7 / user decision of 24 November 2026, OPS02 (automated part, regression); decisions D-382..D-384.
- **Changes:** `src/eq-web/src/ui/u1.tsx` (shared `Dialog`: Escape on keydown, native cancel/close safety net), `src/eq-web/src/jobs/JobDialogs.tsx` (`DiscardDialog` portalled to `document.body`); new test `src/eq-web/src/repairU2e.test.tsx`; new tool `tools/repair-u2e/probe-escape.mjs`.
- **Checks (actual, isolated build `tmp/repair-u2e/out/validate`, task LocalDB `EqU2eRepair`):** isolated validation PASSED (build 0/0; Domain 68/68, Application 35/35, SharedAuth 14 + 1 optional live-issuer skip, Architecture 10/10, API/SQL 276/276 with `EQ_REQUIRE_SQL=1`; web typecheck, lint, 186/186, build, bundle guard); real-input check 22/22 (the unfixed HEAD SPA: 11 FAIL); P07 27/27; P09 54/54; accessibility 20/20. Soak/perf not run (not needed per the run prompt).
- **Open:** none new; N2 accepted; earlier items as in the Repair-U2c REPORT (OPS03 wall-display PC, sample population, three.js workaround recheck).
- **User preview:** not touched. Refresh steps in the REPORT; not executed.
- **Branch/commit:** `main` at `168b130` plus uncommitted Repair-U2e changes (the orchestrator commits). **Next:** short focused re-check of N1, then the U2 repeat. U2 NOT APPROVED; P12 not started.

## Repair-U2d (Q1 edge case of the source-conflict rule) - 24 November 2026

**Outcome:** repair completed locally, builder evidence only. **Equal value and unit with two different non-blank conditions are now a source conflict (D-380, narrowing D-369); reference data unchanged (3 conflicts, the three one-blank cases agree); acceptance matrix 89 PASS / 6 BLOCKED / 2 NOT RUN / 0 FAIL. U2 remains NOT APPROVED; nothing committed; P12 not started.** [REPORT](evidence/Repair-U2d/REPORT.md) · [acceptance matrix](evidence/Repair-U2d/acceptance-matrix.md) · [exact prompt](runs/Repair-U2d-q1-edge-20261124-2207.md).

- **Recommended profile:** Claude Code `claude-opus-5-5` / high (pack Repair default; Codex `gpt-6.1-sol` / high). **Actual:** Claude Code CLI `claude-opus-5-5` / **high** (stated by the user for this session), one terminal session started by the orchestrator; no subagent, fallback or escalation.
- **Requirement IDs:** SRC05/ADM06 (conflict rule, observations kept), D-217 (conflicts are an Admin decision), U2-C02 (EQ Jobs > Technical data), ACC01/ACC03 (no permission change); decisions D-380, D-381.
- **Changes:** `src/Cict.EqMaintenance.Domain/Parameters/ParameterEntities.cs` (`SourceConflictRule.DistinctValues` counts distinct non-blank conditions per value and unit; new `ConditionKey`); comments in `Infrastructure/Admin/ParameterAdmin.cs`, `Infrastructure/Work/TechnicalDataWork.cs`, `Infrastructure/ReadModels/FleetRead.cs`, `src/eq-web/src/jobs/TechnicalPart.tsx`; tests `tests/Cict.EqMaintenance.Domain.Tests/SourceConflictRuleTests.cs` (both blank, same condition, different conditions = conflict; the Repair-U2c "different condition text agree" case reversed per the decision) and `tests/Cict.EqMaintenance.Api.IntegrationTests/RepairU2/TechnicalDataTests.cs` (reference-data counts; six synthetic edge cases across Jobs, Admin, crane panel, 409 refusal and Admin decision); docs DECISIONS (D-380, D-381; D-369 marked narrowed), API_CONTRACT s4.13a, DATA_CONTRACT s3.8, UX_SPEC s64, Repair-U2c REPORT (Q1 row and open question 5), this file, IMPLEMENTATION_STATUS, CLAUDE.md, AGENTS.md, `docs/evidence/Repair-U2d/`. No migration, endpoint, response shape or permission change.
- **Checks (actual, isolated build `tmp/repair-u2d/out/validate`, task LocalDB `EqU2dRepair`):** isolated validation PASSED (build 0/0; Domain 68/68, Application 35/35, SharedAuth 14 + 1 optional live-issuer skip, Architecture 10/10, API/SQL 276/276 with `EQ_REQUIRE_SQL=1`; web typecheck, lint, 182/182, build, bundle guard); P07 EQ work walkthrough 27/27; P06 Admin walkthrough 23/23 (B14/B15 gantry-speed conflict and resolution). Reference counts: 12 multi-observation parameters, 9 agree, 3 conflicts, no two-different-condition case. No soak (not required).
- **Open:** none new; earlier items as in the Repair-U2c REPORT (OPS03 wall-display PC, sample population, three.js workaround recheck).
- **User preview:** not touched. Refresh steps in the REPORT; not executed.
- **Branch/commit:** `main` at `b715324` plus uncommitted Repair-U2d changes (the orchestrator commits). **Next:** repeat of the independent read-only parity review, then the U2 repeat. U2 NOT APPROVED; P12 not started.

## Repair-U2c (U2 parity review F1-F7, Q1, Q2) - 24 November 2026

**Outcome:** repair completed locally, builder evidence only. **F1-F3 fixed, F4-F7 ported to the U1 prototype, Q1 conflict rule changed (D-369, supersedes D-363), Q2 spare-part counts as in U1; acceptance matrix 89 PASS / 6 BLOCKED / 2 NOT RUN / 0 FAIL. U2 remains NOT APPROVED; nothing committed; P12 not started.** [REPORT](evidence/Repair-U2c/REPORT.md) · [acceptance matrix](evidence/Repair-U2c/acceptance-matrix.md) · [progress log](evidence/Repair-U2c/PROGRESS.md) · [exact prompt](runs/Repair-U2c-20261124-0650.md).

- **Recommended profile:** Claude Code `claude-opus-5-5` / high (pack Repair default; Codex `gpt-6.1-sol` / high). **Actual:** Claude Code CLI `claude-opus-5-5` / **xhigh** (stated by the user for this session), one terminal session started by the orchestrator; no subagent, fallback or escalation. The session was stopped at about 08:27 when the host application restarted (final validation had passed) and was resumed at 15:13 on the user's instruction: the interrupted run's empty disposable database and empty storage folder were removed and the final run was repeated from the start into a fresh output folder.
- **Requirement IDs:** U2-C04 (U1-approved feature parity), UX_SPEC s18/s62, FDB03/FDB04/FDB05 regression, OPS02 (automated part), AM09, SRC05/ADM06 (conflict rule), ACC01/ACC03 (no permission change); decisions D-369..D-379.
- **Changes:** web `fac/FacDashboardPage.tsx` (roving lanes/ticker, per-component hover, rAF ticker), `styles/compat.css`, `styles/app.css`, `fleet/EquipmentPage.tsx` (drawer Escape/focus, RTG/ES placeholder and records card, spare counts in the head), `fleet/CurrentPanel.tsx` (spare-line names, counts, job-card target), `fleet/types.ts`, `jobs/JobDialogs.tsx` (target wording, validation, guard, "(no verified model)"), `jobs/TechnicalPart.tsx` (Admin Resolve), `admin/EquipmentPages.tsx`, `admin/OtherPages.tsx`, `admin/common.tsx`, `admin/types.ts`, `fac/FacAdminPages.tsx`, `app/routes.tsx`; backend `Domain/Parameters/ParameterEntities.cs` (`SourceConflictRule`), `ParameterAdmin.cs`, `TechnicalDataWork.cs`, `FleetRead.cs`, `FleetAdmin.Equipment.cs` (`openJobs`); tests (new `src/repairU2c.test.tsx`, `SourceConflictRuleTests.cs`, integration test; 4 web assertions follow the markup); tools (P09 D8e-D8g and seed, P10 F5 wording, a11y K8/K9, matrix mapping, Repair-U2b B5, new `tools/repair-u2c/`); docs DECISIONS, API_CONTRACT, DATA_CONTRACT, UX_SPEC s64, this file, IMPLEMENTATION_STATUS, CLAUDE.md, AGENTS.md. No migration, endpoint or permission change.
- **Checks (actual, final build `tmp/repair-u2c/out/final3`):** isolated validation PASSED (build 0/0; Domain 66, Application 35, SharedAuth 14 + 1 optional live-issuer skip, Architecture 10, API/SQL 274 with `EQ_REQUIRE_SQL=1`; web 182/182, typecheck, lint, build, bundle guard); P09 dashboards 54/54 (incl. new D8e-D8g); P07 27/27; P06 23/23; P08B 33/33; P10 72/72; roles 10/10; accessibility 20/20 (incl. K8/K9); perf 18/18 (N2 7.80 < 8.55 MB); behaviour probe 6/6; TV probe 60 fps median, 0 frames > 50 ms, no per-frame paint; FAC TV soak 1,920 s **10/10** (T4 median 56.7 fps, minimum window 52.2, 1 long frame of 4,560; heap 7.43 -> 7.79 MB warm; 6/6 live updates); before/after parity probe reproduces every finding on the baseline SPA and shows it fixed (lane Tab stops 19/56/42 -> 1/1/1, Tab presses to the proof controls 122 -> 4, ticker Pause x 0 -> held, drawer Escape fixed, records card, Resolve..., U1 Admin nav/register, 3-item error summary); app vs prototype screenshots of the 15 changed screens/states.
- **Open:** Admin audit log kept behind a link on the Access page, register filters and code link kept, inline association without automatic draft positions, Q1 reading for two different non-blank conditions, Static view keeping every row tabbable, wall-display PC (OPS03/Q3); see REPORT open questions.
- **User preview:** not touched (not running). Refresh steps in the REPORT; not executed.
- **Branch/commit:** `main` at `9c1ce13` plus uncommitted Repair-U2c changes (the orchestrator commits). **Next:** repeat of the independent read-only parity review, then the U2 repeat. U2 NOT APPROVED; P12 not started.

## Repair-U2b (FAC Dashboard TV smoothness, perf N2) - 24 November 2026

**Outcome:** repair completed locally, builder evidence only. **FDB05 and VIS10 fixed; acceptance matrix 89 PASS / 6 BLOCKED / 2 NOT RUN / 0 FAIL. U2 remains NOT APPROVED; nothing committed; P12 not started.** [REPORT](evidence/Repair-U2b/REPORT.md) · [acceptance matrix](evidence/Repair-U2b/acceptance-matrix.md) · [progress log](evidence/Repair-U2b/PROGRESS.md) · [exact prompt](runs/Repair-U2b-tv-smoothness-20261124-0226.md).

- **Recommended profile:** Claude Code `claude-opus-5-5` / high (pack Repair default; Codex `gpt-6.1-sol` / high). **Actual:** Claude Code CLI `claude-opus-5-5` / **xhigh** (user choice, stated by the user for this session), one session started by the orchestrator in a terminal tab; no subagent, fallback or escalation.
- **Requirement IDs:** FDB05 (S27, soak T4), VIS10 (S02/S17, perf N2); behaviours of U1-C24/C38/C44 (D-188), AM03, OPS01, FDB01-FDB06 regression; decisions D-365..D-368.
- **Changes:** `src/eq-web/src/fac/FacDashboardPage.tsx` (transform-track `MovingLane` and pure helpers), `src/eq-web/src/styles/compat.css` (loop copy hidden when a lane fits), `src/eq-web/src/qc/viewerCore.ts` (release three.js's shared DFG LUT listeners on dispose), new tests `src/eq-web/src/fac/laneMotion.test.ts` and `src/eq-web/src/qc/sharedTextures.test.ts`; tooling `tools/p09/dashboard-walkthrough.mjs` (visible lane offset, D8b-D8d), `tools/p11/tv-soak.mjs` (T5 lane sample only), `tools/p03/cdp.mjs` (close robustness), `tools/p11/acceptance-matrix.mjs` (fallback chain), new `tools/repair-u2b/` probes; docs `DECISIONS.md`, `UX_SPEC.md` s63, `IMPLEMENTATION_STATUS.md`, this file, `CLAUDE.md`, `AGENTS.md`, `docs/evidence/Repair-U2b/`. No backend, API, schema, permission or migration change.
- **Checks (actual, final build):** isolated validation PASSED (backend 390 passed + 1 optional live-issuer skip with `EQ_REQUIRE_SQL=1`; web 167/167 incl. 10 new; typecheck, lint, build, bundle guard); FAC TV soak 1,920 s **10/10** (T4 median 57.1 fps, min window 52.1, 2 long frames of 4,519; heap 7.42 -> 7.80 MB warm; 6/6 live updates); P09 dashboards 51/51 (incl. new D8b-D8d); behaviour probe 6/6 (baseline 3/6); perf **18/18** (N2 7.77 < 8.47 MB); accessibility 18/18; P10 viewer 72/72; TV probe before/after: median 45.6 -> 57.0 fps, long frames 19 -> 0; app vs prototype FAC Dashboard screenshots normal and TV. Cause evidence: per-frame repaint and slow GPU presents of the `scrollTop` lanes (FDB05); three.js shared `DFG_LUT` dispose listeners retaining each disposed viewer (VIS10).
- **Open:** wall-display PC measurement (OPS03 hardware, P12); two isolated soak frames (456/369 ms; T4 passes); FAC lane keyboard model differs from the prototype's roving Tab stop (pre-existing, for the parity reviewer); three.js workaround to recheck on upgrade; N2 basis kept unchanged; Repair-U2 open questions 1-3 and 6. At 03:48 Claude Code stopped the queued final-run script for low system memory (other applications); it was not restarted, its running children and last step completed, two DB drops were finished by hand and the optional N2 re-measurement was stopped (partial log kept).
- **User preview:** not touched (not running during this run). Refresh steps in the REPORT; not executed.
- **Branch/commit:** `main` at `fda093c` plus uncommitted Repair-U2b changes (the orchestrator commits). **Next:** independent read-only parity review, then the U2 repeat. U2 NOT APPROVED; P12 not started.

## Repair-U2 (U2 change requests round 1) - 23 November 2026

**Outcome:** repair completed locally, builder evidence only. **U2 remains NOT APPROVED; nothing committed; P12 not started.** Next: an independent read-only parity review, then the user repeats U2 (orchestrator commits first). [REPORT](evidence/Repair-U2/REPORT.md) · [parity audit](evidence/Repair-U2/parity-audit.md) · [acceptance matrix](evidence/Repair-U2/acceptance-matrix.md) · [progress log](evidence/Repair-U2/PROGRESS.md).

- **Recommended profile:** Claude Code `claude-opus-5-5` / high (pack). **Actual:** Claude Code CLI `claude-opus-5-5` / **xhigh** (user choice) for sessions 1-2 (usage limit), then a runtime switch to separate Codex CLI `gpt-6.2-sol` / xhigh (paused at the user's request at 16:53), then this final Claude Code CLI continuation `claude-opus-5-5` / xhigh (session restarted twice by the client; resources cleaned each time).
- **Requirement IDs:** U2-C01..U2-C04; U1-C01..C90 and the 21 November 2026 Technical data addition (D-245); decisions D-352..D-364.
- **Changes:** U1 stylesheets/assets/markup across `src/eq-web/src` (shell, fleet, qc, jobs incl. new `JobsFrame`, `JobDialogs`, `TechnicalPart`, fac, admin, `ui/`, `styles/u1`, `styles/compat.css`); Technical data backend (`ParameterEntities.cs`, `TechnicalDataWork.cs`, `WorkEndpoints.cs`, `Program.cs`, migration `20261123101518_TechnicalDataRecordedValues`, `TechnicalDataTests.cs`); tests and drivers updated to the approved markup (D-364); isolated build/test tooling (`tools/repair-u2/`, `EQ_ARTIFACTS`/`EQ_WEBROOT`, D-352); docs (DECISIONS, API_CONTRACT, DATA_CONTRACT, UX_SPEC s62, IMPLEMENTATION_STATUS, CLAUDE.md, AGENTS.md).
- **Checks (actual, final build):** isolated validation PASSED (backend 390 passed + 1 optional live-issuer skip with `EQ_REQUIRE_SQL=1`; web 157/157; typecheck, lint, build, bundle guard); U2-C03 browser reproduction PASS for all five roles; walkthroughs all PASS after driver updates (admin 23, eq-work 27, manual-status 30, files-history 28, fac 33, dashboards 48, qc-viewer 72, fac-repairs 8, guard-repairs 6, history-race 8); accessibility 18/18 (A7 fixed); roles 10/10; perf 17/18 (N2 borderline); TV soak 9/10 (T4 smoothness regression, median 47.6 fps vs 60). Acceptance matrix 87 PASS / 6 BLOCKED / 2 NOT RUN / 2 FAIL (VIS10, FDB05). Two product defects found by the reruns were fixed (per-tab panel search; phone/tablet Details drawer).
- **Open:** original U2-C03 cause (not reproducible), Technical data conflict rule (D-363), perf N2 (VIS10), FAC TV smoothness (FDB05, soak T4), workbook-group framing observation; see REPORT open questions.
- **User preview:** not touched and not running during the final continuation. Refresh steps (stop runner, `npm run build:host`, `portal-local.ps1 start -WithEq` which applies the new migration, re-enable EQ under Portal Admin > Applications) are in the REPORT; not executed.
- **Branch/commit:** `main` at `f99602f` plus uncommitted Repair-U2 changes.

## P11 Acceptance, accessibility and measured performance - 23 November 2026

**Outcome:** COMPLETE locally, builder verification only. Required local behaviour works. 97 permanent cases evidenced: **89 PASS (local case), 6 BLOCKED, 2 NOT RUN, 0 FAIL** ([TEST_REPORT](TEST_REPORT.md), [acceptance matrix](evidence/P11/acceptance-matrix.md), [REPORT](evidence/P11/REPORT.md)). No independent review, target-environment, production or user acceptance. All changes **uncommitted** on `main`, base `cfb8918` (the orchestrator commits). **Next: U2 user checkpoint** (the user walks through the minimum demonstration script in ACCEPTANCE_CHECKLIST.md and records approval in DECISIONS.md section 4), then P12. P12 not started.

**Runtime:** Claude Code CLI, model **`claude-opus-5-5`, effort high** (as stated by the user in the session's first message), started by the orchestrator in a terminal tab; exact prompt `docs/runs/P11-20261123-1016.md`. Pack recommendation for P11: Codex `gpt-6.1-sol` high / Claude Code `claude-opus-5-5` high (matches). No fallback, escalation or subagent.

**Requirements:** ACCEPTANCE_CHECKLIST all 97 cases (SRC, AUTH, ADM, JOB, HIS, VIS, FILE, OPS, ACC, AM, SP, FAC, FDB); S02/S04/S16/S17 measurements; OPS02-OPS05 local parts. Decisions **D-346..D-351**. No schema or backend application change.

**Changes:** web `jobs/common.tsx` (`usePanelFocus`), `jobs/StatusPart.tsx`, `jobs/SparePartsPart.tsx` (panel focus, D-347) + regression test in `jobs/jobs.test.tsx`; test-only `SqlTestServer.cs` and the two SQL fixtures (D-346); optional `EQ_LOCALDB_INSTANCE` in the seven P06-P10 walkthrough drivers; new `tools/p11/` (harness, a11y-audit, perf-profile, tv-soak, roles-sweep, run-suite, release-scan, acceptance-matrix, compose-test-report, cleanup-check); records. Exact list: `docs/evidence/P11/changed-files.txt`.

### Checks run and results

| Check | Result |
| --- | --- |
| `EQ_REQUIRE_SQL=1 tools/validate.ps1` baseline / final | PASS / PASS: 388 passed, 1 skipped (optional live-issuer test) of 389; SQL suites real (strict mode); web 151 -> **152**; typecheck, lint, host build, bundle guard |
| Authenticated browser suite (11 drivers) | **291/291** final: admin 23 (re-run), eq-work 27, manual-status 30 (real host restart), files-history 28, FAC 33, dashboards 47, qc-viewer 71 (re-run), FAC repairs 8, guards 6, two-QC history race 8, role sweep 10 |
| Accessibility audit | 17/18 on 42 page/viewport combinations (positive control proved detection); fix D-347; known finding D-350 (nested tree controls) |
| Performance/profile | 18/18: 62 equipment / 1,860 jobs / 120 replacements; interactive reads p95 <= 88 ms; viewer 80,650 tri / 180 calls, 4.0 MiB GLB, 0.87-1.31 s, 60 FPS, 0 idle frames, flat over 40 navigations; missing/corrupt model handled; same-origin only |
| FAC TV soak | **1,920 s** actual, 9/10: heap 6.31 -> 6.67 MB warm (10.4 KB/min), 60 fps, 0 long frames, 31 refreshes (25 x 304), 6/6 live updates shown; Z1 = 5 expected 401 lines before session refreshes (classified) |
| Release publish scan | 8/10; P12 findings: `appsettings.Example.json` in output, `FixtureSeeder` in Infrastructure.dll (D-351) |
| Model rebuild / taxonomy | 26/26, GLB + landmarks byte-identical; taxonomy PASS |

**Open issues (impact):** (1) actual Portal/live consumers and deployed G1 (AUTH01/05/07, OPS04 part) - P12/R05, shared EQ stays disabled; (2) release package and rollback rehearsal (OPS05/06) - P12/R05; (3) office desktop and wall-display PC measurements (OPS03, FDB05 device part); (4) screen-reader/manual WCAG review (OPS02); (5) nested tree controls D-350 - Repair/P13 if wanted before release; (6) P12 packaging D-351; (7) tooling: P10 workbook helper should wait for the Excel checkbox; one native Node crash in the admin driver under concurrency. Full prioritized list: REPORT section 10.

**Environment note (D-346):** the user's `MSSQLLocalDB` was serving their running local Portal/EQ environment (5174/5310) and was unreachable from this session, so SQL ran on a task-owned LocalDB instance `EqP11Probe` (deleted at the end). The user's environment, port 5312, the Portal repository and protected sources were not touched.

**Cleanup:** no disposable database, listener, store or probe profile remains; `EqP11Probe` deleted; user host 5310 still healthy. [cleanup.json](evidence/P11/cleanup.json). No commit, push, deployment, IIS change, package publication or shared/production SQL.

## R04 independent repeat PASS - 23 November 2026

Fresh separate Codex CLI reviewed `main` at `4abd4cf` and returned **VERDICT: PASS**. All four prior findings were independently closed; no new actionable findings. Actual runtime `gpt-6.1-sol` / `high`, explicitly requested by the user in place of pack R04 `gpt-6-astra` / `xhigh`; parent verified CLI turn-context metadata. [Exact prompt](runs/R04-61sol-20261123-093839.md) · [Full report](evidence/R04/review-20261123-61sol-high.md) · [Runtime](evidence/R04/repeat-20261123-61sol-093839/runtime-profile.json).

Fresh checks passed: 388 backend tests with one optional live-issuer skip, 151 web tests plus typecheck/lint/build/bundle, and 281/281 local authenticated browser assertions. Admin 23/23, EQ work 27/27, manual status 30/30, protected files/history 28/28, FAC 33/33, dashboards 47/47, QC viewer/workbook 71/71, FAC repair probes 8/8, binding/date probes 6/6 and two-QC/delayed history 8/8. All 97 permanent acceptance IDs are mapped: 88 local PASS, 7 blocked wider/manual portions and 2 release cases not run. Actual Portal/live consumers, screen-reader/manual accessibility, office-PC performance and long soak/release checks remain explicitly limited. [Evidence and driver archive](evidence/R04/repeat-20261123-61sol-093839/).

Source remained unchanged during review. Cleanup found no disposable LocalDB databases, task stores, browser profiles, listeners or test hosts; prototype port 5312 was unbound before and after. Parent records this review and commits only review evidence, prompt and status records. **Next: P11. This run does not start it.** U2 follows P11; deployment G1 remains P12/R05 under D-269 and shared EQ stays disabled pending it.


## Repair-R04 completed locally - 23 November 2026

All four R04 findings have builder verification. FAC corrections enforce the recorded daily or weekly period and retain prior values. Both running-hours completion paths use the latest work date and require a later due date. Scene activation rechecks its verified family under the equipment lock. The QC page restores the approved workbook tree and scoped search in all three current-state tabs. The group view links to equipment history and the part view links to its exact position history. [Report](evidence/Repair-R04/REPORT.md) · [Acceptance matrix](evidence/Repair-R04/acceptance-matrix.md)

The separate Codex CLI run on 22 November stopped at a usage limit. The 23 November continuation finished the same repair. Both runner profiles were `gpt-6.2-sol` with `xhigh` effort, the user’s 6.2 substitution and inherited R04 repair effort. [Original prompt](runs/Repair-R04-cli-20261122-230730.md) · [Continuation](runs/Repair-R04-resume-20261123-085552.md)

The full backend run passed 387 tests with one optional live-token skip. The final affected FAC SQL suite passed 24/24 after preserving explicit dates on interval corrections. Full web validation passed with 151 tests. The local authenticated FAC/guard probes passed 8/8 and 6/6. All 51 existing viewer checks passed, and the focused workbook run passed 23/23 with desktop and phone screenshots. [Evidence](evidence/Repair-R04/)

Decisions D-342–D-345 apply on branch `main`, base `13a97ea`, with the working tree left uncommitted. **Next is the independent read-only R04 repeat, after parent verification.** P11 requires a PASS from that repeat. U1 approval and local R03 PASS remain recorded, and deployed G1 stays at P12/R05 under D-269.

## R04 independent workflow, data and access review - 22 November 2026

**Outcome** is NEEDS FIXES against `cebf1f7`. The independent CLI reviewed P06-P10 and found two High FAC date-integrity defects and two Medium QC binding/workflow defects. The full report includes reproduction evidence, source locations and acceptance coverage. [Review report](evidence/R04/review-20261122-2239-62sol.md).

**Runtime** was Codex CLI `gpt-6-astra` with xhigh effort until its usage limit, continued on the user-requested `gpt-6.2-sol` with xhigh effort. Exact prompts are `docs/runs/R04-cli-20261122-220316.md` and `docs/runs/R04-resume-62sol-20261122-222430.md`. The earlier stopped Claude prompt is preserved.

Independent validation passed with 380 backend tests, one optional live-token skip, and 149 web tests. Authenticated walkthroughs passed Admin 23/23, EQ work 27/27, manual status 30/30, protected files/history 28/28, FAC 33/33, Fleet/Dashboard 47/47 and QC viewer 51/51. Targeted probes reproduced the four defects. Two-QC replacement identity and delayed-history probes passed after corrections to the scratch driver. Local software evidence and verification limits are stated in the report.

The final tracked application diff was empty. Reviewer cleanup verified zero matching disposable databases and no review processes/listeners. The parent removed the interrupted P08 store and browser profile after exact-path, creation-time and zero-process verification. [Parent cleanup record](evidence/R04/interrupted-resource-cleanup.json).

**Next** is Repair-R04 followed by a fresh independent R04 repeat. P11 remains gated on R04 PASS. Shared deployment G1 stays P12/R05 under D-269.

## P10 Production QC viewer and current-state drill-down - 22 November 2026

**Outcome:** COMPLETE locally, builder verification only. No independent review (R04 pending), no target-environment or production acceptance, no engineering certification. All changes remain **uncommitted** on branch `main`, base `3551b3b` (the orchestrator commits). Next prompt: **R04** (Workflow, data and file-access review; read-only). Do not self-pass R04.

**Runtime:** Claude Code CLI, model `claude-opus-5-5`, effort high, in a fresh session started by the orchestrator (exact prompt `docs/runs/P10-20261122-2009.md`). Pack recommendation for P10: Codex `gpt-6-astra` high / Claude Code `claude-opus-5-5` high (matches). No fallback or escalation.

**Requirements:** S04-S07 (QC 3D part), S14 (protected model files), S16 (fallback), S17 (model asset/counters); VIS03-VIS08, VIS10, HIS01 (scene path), HIS05, HIS06, FILE01/FILE05 (model files) at builder level; AM08 partial; OPS03 inputs only. Decisions D-333..D-341. No schema change.

**What was built:** AdminCli `promote-scene-assets` (registered GLB + manifest into protected storage only with the registration checksums; content-addressed; repeat no-op). API s4.11: `GET /equipment/{id}/scene` (binding entries node key -> this equipment's position/sub instance, VIS07 reasons, issues incl. newer version) and `GET /scene-model-versions/{id}/asset|manifest` (eq.fleet.view, sha256 ETag, private no-cache, 304, re-hash before serving, `file_unavailable`). Web: typed port of the reviewed P03 viewer (`src/eq-web/src/qc/viewerCore.ts`), pure identity mapping (`sceneIndex.ts`), lazy `QcView` in the equipment page: Overall/Technical, Area isolation, one URL selection for tree/pick/labels/breadcrumbs, union-bounds focus, label modes, Open work overlay, legend, container (area) card, qualified geometry line, Add special job with the selected target (group stays group), WebGL-unavailable/context-loss/asset-error fallbacks with Retry, reduced motion, abort on switch, full disposal. Model bytes through the API client (`getBytes`, Portal refresh). Walkthrough-found fixes: CSP `connect-src 'self' blob:` for the embedded decals (D-336); OrbitControls document listener leak per viewer (D-341).

**Files:** `src/Cict.EqMaintenance.Infrastructure/Files/SceneAssets.cs` (new), `Infrastructure/ReadModels/FleetRead.cs` (reason text), `Api/Endpoints/DashboardEndpoints.cs`, `Api/Program.cs`, `Api/Http/Middleware.cs` (CSP), `AdminCli/Program.cs`; web `src/qc/` (new: `viewerCore.ts`, `sceneIndex.ts`, `QcView.tsx`, `qc.test.tsx`), `fleet/EquipmentPage.tsx`, `jobs/SpecialJobsPart.tsx`, `api/client.ts`, `api/client.test.ts`, `api/dataSource.ts`, `styles/app.css`; tests `tests/Cict.EqMaintenance.Api.IntegrationTests/P10/SceneViewerTests.cs` (new); tool `tools/p10/viewer-walkthrough.mjs` (new); docs `ARCHITECTURE.md` (CSP), `API_CONTRACT.md`, `DATA_CONTRACT.md`, `LOCAL_DEVELOPMENT.md` (P10 notes), `DECISIONS.md`, `IMPLEMENTATION_STATUS.md`, this file, `CLAUDE.md`, `AGENTS.md`. Full list: `docs/evidence/P10/changed-files.txt`.

### Checks run and results

| Check | Result |
| --- | --- |
| `dotnet build Cict.EqMaintenance.sln` (warnings as errors) | PASS, 0 warnings |
| `dotnet test --solution Cict.EqMaintenance.sln --no-build` | 381 total, 380 passed, 1 skipped (existing live-issuer test without supplied tokens); P10 SQL 5/5 |
| `dotnet ef migrations has-pending-model-changes` | No changes since the last migration |
| Web typecheck / lint / vitest / build:host / check:bundle | PASS / PASS / 149 passed (13 new) / PASS (main 618.6 kB, viewer chunk 673.6 kB) / 0 failures |
| Authenticated browser walkthrough (real host, disposable LocalDB, SwiftShader + WebGL-disabled + hardware GPU) | 51/51 PASS (`docs/evidence/P10/browser/result.json`, 19 screenshots, narrative in REPORT) |
| `tools/validate.ps1` | not run as a script; each step run individually above |

**Counters (development laptop, not the office PC):** usable model 1.46 s (SwiftShader) / 1.71 s (Intel UHD 630); Overall 180-181 draw calls / 80.7k triangles, Technical 245 / 96.3k; ten-second orbit 10 fps SwiftShader, 60 fps hardware; 60 in-app navigations: 1 live viewer and canvas each time, 61 created / 60 disposed, page listeners flat, heap released on leaving the route.

**Records:** [REPORT](evidence/P10/REPORT.md), [acceptance matrix](evidence/P10/acceptance-matrix.md), `dotnet-build.log`, `dotnet-test.log`, `ef-pending.log`, `web-checks.log`, `walkthrough.log`, `browser/`.

**Open issues (impact):** (1) the prototype's QC workbook grouping and "Excel items only" checkbox are not in the real tree; labels use the persisted main > sub > position tree (AM08 partial, needs a data decision); (2) full-screen viewer toggle not ported; (3) the read-only diagnostics probe ships in the bundle (D-340; strip decision for R04/P11); (4) heap rises 35-78 KB per navigation while staying on the equipment route, released on leaving (P11 heap-snapshot soak); (5) browser checksum check needs a secure context; the server re-hash always applies; (6) phone layout shows the 360 px viewer above the records (P11 decision); (7) no screen-reader or office-PC run; (8) fixtures are not bound automatically: run `promote-scene-assets` and the Admin binding locally (LOCAL_DEVELOPMENT). No deployment, package publishing, shared/production SQL, Portal or neighbouring-app change, CMMS contact or external request.

**Cleanup:** no `EqMaintenanceDisposable_*` database remains; task ports 5416/5417/9376-9378 free; temporary stores removed; prototype server 5312 untouched.

## P09 Real-data Fleet, equipment detail and FAC Dashboard - 22 November 2026

**Outcome:** COMPLETE locally, builder verification only. No independent review (R04 pending), no target-environment or production acceptance. All changes remain **uncommitted** on branch `main`, base `9038dbf`. Next prompt: **P10** (QC viewer and drill-down), after parent verification/commit. Do not self-pass R04.

**Runtime:** main work in a separate Codex CLI, runner-declared `gpt-6.1-sol`, effort high (exact prompt `docs/runs/P09-cli-20261122-153954.md`; it stopped at about 16:07 Colombo without records). Completed by Claude Code CLI, model `claude-opus-5-5`, effort high (exact prompt `docs/runs/P09-complete-20261122-1845.md`). Pack recommendation for P09: Codex gpt-6.1-sol high / Claude Code claude-sonnet-5-5 medium. No fallback or escalation.

**Requirements:** S02, S03, S07/S08 (current state vs scoped history), S16, S20 (no CMMS/daily UI), S27; AM03, AM05, AM10, AM11, OPS01, HIS05, HIS06, VIS07, VIS10 (Fleet), FDB01-FDB06 at builder level. Decisions D-325..D-332. No schema change.

**Files:** API `Endpoints/DashboardEndpoints.cs` (new), `Endpoints.cs`, `WorkEndpoints.cs` (304 passthrough), `Program.cs`; Infrastructure `ReadModels/FleetRead.cs`, `ReadModels/FacDashboardRead.cs` (new); web `fleet/` (FleetPage, EquipmentPage, common, types, readViews.test), `fac/FacDashboardPage.tsx`, `fac/dashboardTypes.ts` (new), `api/client.ts` (bounded dashboard conditional cache), `app/routes.tsx`, `fac/FacJobDetailPage.tsx` (dashboard read-only route), `jobs/SparePartsPart.tsx`, `jobs/StatusPart.tsx` (URL filters), `styles/app.css`; tests `IntegrationTests/P09/`; tool `tools/p09/dashboard-walkthrough.mjs`; contract notes in `docs/API_CONTRACT.md`. Full list: `docs/evidence/P09/changed-files.txt`.

**Completion-run fixes:** Fleet TV mode (U1-C28) was missing and is added (D-330); a filter change replaced the page with a loading state, hiding the toolbar (D-331); ticker labels/new-entry highlight and FAC TV Escape (D-329). `GET /fleet` has no ETag (D-332, measure in P11).

**Verification:** `dotnet build` 0 warnings/errors; `dotnet test --solution` 376 total / 375 passed / 1 existing live-issuer skip; P09 SQL integration 15/15; web typecheck/lint/136 vitest/build:host/bundle guard PASS; authenticated browser walkthrough 47/47 against the real host and a disposable LocalDB with the supplied FAC list. `tools/validate.ps1` was refused by the permission system, so each of its steps was run individually. Final script with the 30-minute FAC TV soak: 48/48 (heap 6.40 -> 6.77 MB, listeners and DOM nodes unchanged).

**Records:** [REPORT](evidence/P09/REPORT.md), [acceptance](evidence/P09/acceptance-matrix.md), `final-*.log`, `browser/result.json` + screenshots, Codex logs and archived attempt-2 failure files.

**Limits:** QC viewer/scene picking and detail renderer count are P10 (fixtures carry no active scene binding, so every QC shows the honest fallback). Status-change glow and hover/focus pause are code-reviewed only; no screen-reader run; Vite chunk-size / Three CJS warnings remain. Cleanup: all `EqMaintenanceDisposable_*` databases of this phase dropped (including the Codex run's leftover), temp stores removed, task ports free, 5312 untouched.

## P08B FAC persistence and workflows - 22 November 2026

**Outcome:** COMPLETE locally, builder verification only. No independent review verdict or target/production acceptance. All changes remain **uncommitted** on branch `main`, base `372464b8d5ab1f370d54826328a163530f6e67ef`. Preserve the interrupted run's existing source and both exact prompts. Next prompt: **P09**, after parent verification/commit; P09/P10 were not started. U1 D-245/local R03 repeat PASS govern the gate; deployed G1 remains P12/R05 (D-269).

**Runtime:** interrupted Claude Code CLI, runner-declared claude-opus-5-5/high (usage limit at 14:29 Colombo, transcript and exact prompt identified in REPORT); completed in the separate Codex CLI runner-declared gpt-6.1-sol/high, matching the pack's P08B recommendation. Precise runtime model/effort cannot be independently introspected; no fallback/escalation was requested. Completion prompt `docs/runs/P08B-complete-cli-20261122-150319.md`; original prompt `docs/runs/P08B-20261122-1339.md`. UI/UX skill applied for phone/accessibility QA.

**Requirements:** S23-S26/S28/S29 implemented and locally verified; S13/S19 concurrency/authorization/audit enforced. D-312..D-324. Schema: `20261122085135_FacJobsCyclesAndPhotos` (13 FAC tables/sequence; no EQ relationships). Admin preview/confirmation uses the supplied 114-job JSON and checksums; safe repeat/conflict resolutions retain Admin changes/history; first progress permanently locks rerun. FAC Jobs supplies My work, URL filters/search, board/list/paging, phone progress/camera/photos, day/week actions, hold/release, one-time jobs, timeline/previous cycles, own-last same-day undo and Admin correction with kept values. Optional master rights use Access while Admin pages stay restricted. Protected image processing on Windows; filtered typed .xlsx exports for FAC and all retained EQ work lists.

**Verification:** final `dotnet build` 0 warnings/errors; full `dotnet test --solution ... --no-build` 361 total / 360 passed / 1 existing live-issuer skip, including 25 real SQL P08B cases; web typecheck/lint/122 tests/build:host/bundle guard pass; EF model has no pending changes. `tools/validate.ps1` passed all steps on the preceding snapshot. Final authenticated walkthrough **33/33**, real host and marked disposable LocalDB with test issuer stand-in, HttpOnly shared cookie, CSRF and Origin; phone five completion photos plus job picture, import/repeat/conflicts, completion/undo/hold/one-time, correction, filters/exports and role denials. Cleanup confirms no matching disposable database, run store or owned listener remains; workbook hash and protected directories unchanged.

**Records:** [REPORT](evidence/P08B/REPORT.md), [acceptance](evidence/P08B/acceptance-matrix.md), exact changed-file list `docs/evidence/P08B/changed-files.txt`, candidate file hashes `candidate.json`, final build/tests/web logs, `browser/result.json` and screenshots, `cleanup.json`. Earlier browser harness failures/settings-test expectation are retained and explained in REPORT.

**Limits:** Windows-only photo processor (non-Windows 503); physical phone camera untested; one live-issuer compatibility test skipped without its supplied tokens; Vite chunk-size/Three CJS warnings remain. FAC Dashboard working API/motion is P09; no FDB completion claimed. Shared deployment/IIS/storage ACLs/production import and deployed G1 remain P12/R05. Independent R04 has not run. No deployment, package publishing, shared/production SQL writes, CMMS contact or neighbouring-app changes.

## P08 Protected evidence, drawing import and scoped history - 22 November 2026

**Runtime record:** Claude Code CLI, model `claude-opus-5-5`, effort high, in a fresh session started by the orchestrator (exact prompt `docs/runs/P08-20261122-1242.md`). Recommended profile for P08: Codex `gpt-6.1-sol` high / Claude Code `claude-opus-5-5` high (matches). No fallback or escalation.

**Outcome:** complete locally; builder checks only (no independent review). Verification reached: source review, automated integration tests through the real host pipeline against disposable LocalDB databases, a full AdminCli import of the supplied reference set into a temporary protected store, and a local authenticated browser walkthrough (shared HttpOnly cookie, CSRF, Origin) against the unchanged host and a disposable database. Not reached: independent review (R04), target environment, production. Nothing committed, pushed, published or deployed.

**Requirement IDs:** S14 (protected drawings/photos), S07/S08 (scoped history in EQ Jobs), S09/S11 (evidence write vs read-only), S12/S13 (exact-position history, corrections kept), S17; FILE01-FILE05, HIS01-HIS04, HIS05 (guard), JOB03, AUTH03; API s4.6, s4.9; DATA s3.9, s9, s12. Decisions D-302..D-311.

### What was built

- **Schema:** migration `20261122072925_ProtectedDocumentsAndEvidence` (Document, DocumentLink, JobAttachment; import batch kind `drawings`); reviewed SQL `docs/evidence/P08/migration/`.
- **Protected storage layer** (`src/Cict.EqMaintenance.Infrastructure/Files/`): upload rules (name, extension, declared type, signature), hashing size-limited stream, `ProtectedFiles` (reusable for FAC photos in P08B), `EvidenceWork`, `DocumentRead`; `FileSystemFileStore` deletes its temp file on a failed write.
- **Import:** AdminCli `import-drawings --source "Drawings and manuals" --storage-root <abs>` over `assets/reference/document-import.json` (generated by `tools/p08/build_document_import.py`): 38 register drawings, 4 rasters, 5 manuals; checksums verified; Thumbs.db/`~$*` never imported; unlisted reported; links to family, scene nodes, templates, parameter observations; unresolved citations reported.
- **API:** evidence upload/list/remove, document metadata/content (range, ETag, `private, no-store`, CSP), model and equipment drawing lists, `GET /equipment/{id}/history`. See API_CONTRACT "P08 implementation notes".
- **UI:** Work evidence in the job record, Scoped history page `/eq/jobs/special/history` (linked from Projects / Special and the job record; `historyLink()` for P10), protected file page `/eq/files/:id` with loading/denied/not-found/unavailable/signed-out states, drawings on the history page.
- **Storage/import instructions:** `docs/LOCAL_DEVELOPMENT.md` "Protected storage, drawing import and evidence (P08)".

### Checks run and results

| Check | Result |
| --- | --- |
| `dotnet build Cict.EqMaintenance.sln` (warnings as errors) | PASS, 0 warnings |
| `dotnet ef migrations has-pending-model-changes` | No changes since the last migration |
| `dotnet test --solution Cict.EqMaintenance.sln --no-build` | 317 total, 316 passed, 1 skipped (live-token) (`docs/evidence/P08/dotnet-test.log`); P08 13/13 (EvidenceFileTests 5, DrawingImportTests 2, DrawingLinkTests 1, HistoryTests 5) |
| Web typecheck / lint / vitest / build:host / check:bundle | PASS / PASS / 118/118 (7 new in `jobs/evidence.test.tsx`) / PASS / 0 failures (`web-checks.log`) |
| `tools/validate.ps1` | not run as a script; every step run individually above |
| `node tools/p08/evidence-walkthrough.mjs docs/evidence/P08/browser` | 28/28 (`browser/result.json`, 10 screenshots, both import reports). Earlier runs: 1) aborted at the 21 MiB probe (reset before the 413; fixed, D-307); 2) same after a partial fix (early Content-Length guard did not drain; aligned with the request limit); 3) 27/28, B9 assertion expected an in-app state but the app correctly redirected to the Portal `/login` with the deep link as `returnUrl` (stand-in Portal has no login page); assertion corrected |
| Full import (inside the walkthrough) | 47 created, 3 Thumbs.db excluded, 6 unlisted reported, 0 missing/mismatch; links family 47, scene node 431, template 386, observation 311; 361 unresolved citation labels reported; repeat: 47 unchanged, 0 new links; supplied folder hashes unchanged |
| Cleanup | 0 `EqMaintenanceDisposable_%` databases; temporary storage roots deleted; no listeners on 5386/5387/9346; 5312 untouched; no secret patterns in P08 evidence |

Acceptance matrix: `docs/evidence/P08/acceptance-matrix.md`. Report: `docs/evidence/P08/REPORT.md`.

### Changed files (EQ, uncommitted)

Modified: `CLAUDE.md` (status line), `docs/{API_CONTRACT.md, DATA_CONTRACT.md, DECISIONS.md, HANDOVER.md, IMPLEMENTATION_STATUS.md, LOCAL_DEVELOPMENT.md}`, `src/Cict.EqMaintenance.AdminCli/Program.cs`, `src/Cict.EqMaintenance.Api/{Program.cs, Endpoints/Endpoints.cs, Endpoints/WorkEndpoints.cs, Options/EqOptions.cs}`, `src/Cict.EqMaintenance.Domain/Audit/ReferenceImportBatch.cs`, `src/Cict.EqMaintenance.Infrastructure/{Persistence/EqDbContext.cs, Persistence/EqDbContext.Domain.cs, Persistence/Migrations/EqDbContextModelSnapshot.cs, Storage/FileSystemFileStore.cs, Work/JobWork.cs, Work/JobWork.Views.cs}`, `src/eq-web/src/{api/client.ts, api/dataSource.ts, api/types.ts, app/paths.ts, app/routes.tsx, jobs/JobDetailPage.tsx, jobs/SpecialJobsPart.tsx, jobs/types.ts, styles/app.css}`, `tests/Cict.EqMaintenance.Api.IntegrationTests/P07/P07Infrastructure.cs` (fixture unsealed for reuse).
New: `assets/reference/document-import.json`; `src/Cict.EqMaintenance.Domain/Files/FileEntities.cs`; `src/Cict.EqMaintenance.Infrastructure/{Files/FileRules.cs, Files/EvidenceWork.cs, Files/DocumentRead.cs, Imports/DrawingImporter.cs, Persistence/EqDbContext.Files.cs, Persistence/Migrations/20261122072925_ProtectedDocumentsAndEvidence(.Designer).cs, Work/HistoryQuery.cs}`; `src/Cict.EqMaintenance.Api/Endpoints/FileEndpoints.cs`; `src/eq-web/src/{files/FileViews.tsx, jobs/EvidencePart.tsx, jobs/HistoryPart.tsx, jobs/evidence.test.tsx}`; `tests/Cict.EqMaintenance.Api.IntegrationTests/P08/{P08Infrastructure, EvidenceFileTests, DrawingImportTests, HistoryTests}.cs`; `tools/p08/{build_document_import.py, evidence-walkthrough.mjs}`; `docs/evidence/P08/*`. The exact prompt `docs/runs/P08-20261122-1242.md` was written by the orchestrator. The built SPA in `src/Cict.EqMaintenance.Api/wwwroot` is ignored by git. `documents/` and `Drawings and manuals/` were only read.

### Open issues and impact

1. 361 citation labels have no supplied document (manual section labels, sheet numbers inside a set such as J526A220500, user answers, the U1 workbook); reported, not linked (D-305). Low.
2. HIS05 is covered by the response echo plus a UI unit test, not a delayed-response browser run; HIS06, scene/tree selection and crane-view "Open in Jobs" are P10. Low for P08.
3. `import-drawings` is disposable-only; production import, storage ACLs, backup/retention of the protected store are P12 decisions. Medium for release, none for P08B.
4. Bodies larger than the evidence limit + 2 MiB are cut off by the request limit (no drained 413); the UI refuses such files before sending. Low.
5. Carried: OPENJSON compatibility level (P12); deployed G1 (P12/R05, D-269); prototype check drift (D-301); `validate.ps1` not run as a script in builder sessions.

### Git

EQ `main` at `a7fe736` plus the uncommitted changes above. Portal untouched. Not pushed.

### Next prompt

**P08B** FAC jobs, cycles, progress and photos (reuse `ProtectedFiles` / `UploadRules` and the `facPhoto` / `facPhotoThumbnail` kinds).

## P07B CMMS removal and persistent manual status verification - 22 November 2026

**Runtime record:** main work by a separate Codex CLI session, model `gpt-6-astra`, effort high, 09:55-10:09 (exact prompt `docs/runs/P07B-cli-20261122-095527.md`); that run exited (code 1) before the records were written. Completed by Claude Code CLI, model `claude-opus-5-5`, effort high (exact prompt `docs/runs/P07B-complete-20261122-1225.md`), which reviewed the Codex changes against the P07B prompt, re-ran the checks, refreshed stale evidence and wrote the records. An earlier Claude subagent attempt (`docs/runs/P07B-20261122-0818.md`) stopped at a usage limit before changing files. Recommended profile for P07B: Codex `gpt-6-astra` high / Claude Code `claude-opus-5-5` high (both match). No further fallback or escalation.

**Outcome:** complete locally; builder checks only (no independent review). Verification reached: source and local Release package inspection, automated integration tests against disposable LocalDB databases through the real host pipeline (with an injected business clock and a second host), and a local authenticated browser walkthrough with a real host process restart and network accounting. AM03 (Isolated pulse) and retained FAC behaviour are proved at prototype level only. Not reached: independent review, target environment, production. Nothing committed, pushed, published or deployed.

**Requirement IDs:** S20, S21 (with S02, S03, S08, S09, S13); AM02-AM07, JOB02, JOB13, history and authorization checks. Decisions D-297..D-301.

### What changed

- **Removed links** (`src/eq-web/src/app/routes.tsx`): saved Daily work / CMMS / sync links redirect to `/eq/jobs/spare-parts` or `/admin/eq/equipment` when permitted, otherwise to the role landing; obsolete query values are dropped (D-297). No removed API exists (404).
- **Status panel** (`src/eq-web/src/jobs/StatusPart.tsx`): no carried choice/reason across equipment, identical retry reuses its Idempotency-Key, changed payload gets a new one, board refresh after closing (D-298).
- **Reactivation** (`src/Cict.EqMaintenance.Infrastructure/Admin/FleetAdmin.Equipment.cs`): invalid status reason is 422 `validation_failed` instead of being discarded (D-299).
- **Tests and tools:** `tests/.../P07B/ManualStatusTests.cs` (5 tests: clocked midnight/D-142 times/due flag/job events/restart; concurrent same-key and stale commands; initialization rollback via a test-only interceptor; legacy-value rejection on registration/change/reactivation; role and Access-matrix denials plus removed routes); web tests for removed links and the status panel; architecture test allows only the D-297 redirect literals; `tools/p07b/check-removal.mjs`; `tools/p07b/manual-status-walkthrough.mjs`; `tools/p02b/check_u1_c63_model.mjs` FAC-event assertions (D-301).

### Checks run and results

| Check | Result |
| --- | --- |
| `tools/validate.ps1` | Refused as a script by this session's permission classifier; steps run individually: dotnet build 0 warnings; dotnet test 304 total, 303 passed, 1 skipped (live-token); web typecheck PASS, lint PASS, tests 111/111, build:host PASS, bundle guard 0 failures (`docs/evidence/P07B/validation-claude-rerun.log`). The Codex run's script execution also passed (`validation.log`) |
| P07B integration tests | 5/5 (`p07b-integration.log`) |
| Local Release publish + `node tools/p07b/check-removal.mjs tmp/p07b-publish ...` | publish exit 0; 7/7 (110 source, 78 published files) |
| `node tools/p07b/manual-status-walkthrough.mjs docs/evidence/P07B/browser` | 30/30; 124 requests, 0 external, 0 CMMS; disposable DB dropped. Re-run by Claude because the script changed after the Codex run's result |
| Prototype: `check_u1_c63_model.mjs` / `check_u1_c64_browser.mjs` | 58/58 (re-run) / 63/63 (Codex run) |
| Prototype FAC: `check_p02b.mjs` H/I subset / `check_u1_c57.mjs` | 14/16 (H01, H12 stale expectations) / 18 passed then a 1920 px chart-width failure (0.83 < 0.90), reproduced; prototype unchanged by P07B |
| Cleanup | 0 `EqMaintenanceDisposable_%` databases; no listeners on 5386/5387/9346; 5312 left running and untouched |

Acceptance matrix: `docs/evidence/P07B/acceptance-matrix.md`. Report: `docs/evidence/P07B/REPORT.md`.

### Changed files (EQ, uncommitted)

Modified: `src/Cict.EqMaintenance.Infrastructure/Admin/FleetAdmin.Equipment.cs`, `src/eq-web/src/app/{routes.tsx, shell.test.tsx}`, `src/eq-web/src/jobs/{StatusPart.tsx, jobs.test.tsx}`, `tests/Cict.EqMaintenance.Architecture.Tests/ArchitectureTests.cs`, `tools/p02b/check_u1_c63_model.mjs`, `docs/{IMPLEMENTATION_STATUS.md, DECISIONS.md, HANDOVER.md}`, `CLAUDE.md` (status line).
New: `tests/Cict.EqMaintenance.Api.IntegrationTests/P07B/ManualStatusTests.cs`, `tools/p07b/{check-removal.mjs, manual-status-walkthrough.mjs}`, `docs/evidence/P07B/*`, `docs/runs/P07B-*.md` (written by the orchestrator).

### Open issues and impact

1. Prototype FAC check drift (D-301): H01/H12 expectations and the C57 chart-width threshold no longer match the accepted prototype. Low impact on P07B; re-baseline at the next prototype-regression touch.
2. Working-app Fleet cards (U1-C64 pulse), FAC cycles and exports are P08B-P10; re-run AM03 and FAC-event persistence there against the working app.
3. Carried: OPENJSON compatibility level on the target SQL Server (P12); deployed G1 (P12/R05, D-269); `validate.ps1` not runnable as a script in builder sessions.

### Git

EQ `main` at `9e826ba` plus the uncommitted changes above. Portal untouched. Not pushed.

### Next prompt

**P08** Protected evidence and history.

## P07 EQ special jobs, manual status and spare-part register - 22 November 2026

**Runtime record:** client Claude Code subagent eq-build-opus-high, model claude-opus-5-5, effort high (per agent definition). Recommended profile for P07: Claude Code claude-opus-5-5 high (matches). No fallback or escalation. Exact prompt: `docs/runs/P07-20261122-0724.md`.

**Outcome:** complete locally; builder checks only (no independent review). Verification reached: source review, automated integration tests against disposable LocalDB databases through the real host pipeline, and a local authenticated browser walkthrough (shared HttpOnly cookie, CSRF, Origin) against the unchanged host and a disposable database. Not reached: independent review (R04), target environment, production. Nothing committed, pushed, published or deployed.

**Requirement IDs:** S03, S08, S09, S12, S13, S21 (manual status part), S22; JOB01-JOB13, AM05/AM06 (P07 commands), SP01-SP04, HIS03 (installation record), AUTH03 (EQ work writes); DATA s3.5-s3.7, s4.1, s4.2, s5.1-s5.5, s8, s16; API s4.3-s4.8, s4.17, s4.18. Decisions D-285..D-296.

### What was built

- **Services** (`src/Cict.EqMaintenance.Infrastructure/Work/`): `JobWork` (create with server-side equipment/main/sub/part validation and U1-C51 type-wide scope, edit with the reopened-job rules J6, start/return, progress U1-C50, complete, cancel, Admin reopen, display switch, Admin corrections, list/counts/detail, target selector, position installations), `InstallationEngine` (append-only events, expected-installation and date-order checks, serialized/lot semantics, latest-event void with restore, register derivation and append-only history), `SparePartRegister` (list with read-time predictions and flags, per-position history, add/original/replacement/amend/remarks/Admin void), `StatusWork` (explicit manual Ready for OPS / Isolated with reason, related-job scope check, history with recorded durations, status board, change list, equipment identity list).
- **Transactions:** one transaction per command; `CommandRunner` takes the job/equipment/position lock (UPDLOCK, HOLDLOCK) before the idempotency re-check, replays same-key collisions, and returns `current` on a save-time version conflict. A completion writes lines, events, installations, register rows, job fields, status events, audit and the idempotency record together; the test-only fault injector proves rollback at two stages. Job commands never touch the operational status.
- **API** (`src/Cict.EqMaintenance.Api/Endpoints/WorkEndpoints.cs`): see API_CONTRACT "P07 implementation notes".
- **UI** (`src/eq-web/src/jobs/`): Spare parts condition (filters and counts, Add spare part, Update condition, History), Projects / Special (Pending/Current/Completed columns, Include cancelled, Add special job with target picker), job record (Start/Return, Update progress, Complete with line editor and the pre-filled condition form, Cancel for Admin or creator, display switch, Admin Reopen and Correct), EQ status (board, Update status without preselection, history). Management sees read-only views.
- **Instants:** every DateTime is read back as UTC kind, so the API writes `Z` (D-286); this also fixes the P06 Admin pages' Colombo display. No schema change.

### Checks run and results

| Check | Result |
| --- | --- |
| `dotnet build Cict.EqMaintenance.sln` (warnings as errors, audit) | PASS, 0 warnings |
| `dotnet ef migrations has-pending-model-changes` | No changes since the last migration |
| `dotnet test --solution Cict.EqMaintenance.sln --no-build` | 299 total, 298 passed, 1 skipped (live-token test; needs a Portal run) (`docs/evidence/P07/dotnet-test.log`). P07 integration 17/17 (re-run after the last test edit: 17/17) |
| Web `typecheck` / `lint` / `npm test` / `build:host` / `check:bundle` | PASS / PASS / 102/102 (4 new jobs tests) / PASS / 0 failures (`web-checks.log`) |
| `tools/validate.ps1` | not run as a script (PowerShell invocation refused by the session permission classifier); every step was run individually as above |
| Browser walkthrough `node tools/p07/work-walkthrough.mjs docs/evidence/P07/browser` | 27/27 (setup D1/H1-H3, browser B1-B10, in-session API W1-W13; 10 screenshots, `result.json`, `run.log`). The first run aborted at start-up on a missing import in the new script (nothing created); a second run passed 27/27 and its screenshot showed zone-less instants displayed as local time, which led to D-286; the third run after the fix passed 27/27 |
| Cleanup | 0 `EqMaintenanceDisposable_%` databases on LocalDB; no listeners on 5386/5387/9346; 5312 untouched; secret patterns in P07 evidence: 0 |

Acceptance matrix with test names and limits: `docs/evidence/P07/acceptance-matrix.md`.

### Changed files (EQ, uncommitted)

Modified: `src/Cict.EqMaintenance.Api/{Program.cs, Endpoints/Endpoints.cs, Endpoints/AdminEndpoints.cs}`, `src/Cict.EqMaintenance.Infrastructure/{Admin/Support.cs, Persistence/EqDbContext.cs}`, `src/eq-web/src/{api/dataSource.ts, app/routes.tsx, styles/app.css}`, `tests/Cict.EqMaintenance.Api.IntegrationTests/{TestInfrastructure.cs, P06/P06Infrastructure.cs}`, `docs/{API_CONTRACT.md, DATA_CONTRACT.md, DECISIONS.md, HANDOVER.md, IMPLEMENTATION_STATUS.md}`.
New: `src/Cict.EqMaintenance.Application/Abstractions/WorkAbstractions.cs`; `src/Cict.EqMaintenance.Infrastructure/Work/{WorkRequests, WorkSupport, InstallationEngine, JobWork, JobWork.Complete, JobWork.Corrections, JobWork.Views, SparePartRegister, StatusWork}.cs`; `src/Cict.EqMaintenance.Api/Endpoints/WorkEndpoints.cs`; `src/eq-web/src/jobs/{types.ts, common.tsx, SparePartsPart.tsx, SpecialJobsPart.tsx, JobDetailPage.tsx, StatusPart.tsx, jobs.test.tsx}`; `tests/Cict.EqMaintenance.Api.IntegrationTests/P07/{P07Infrastructure, JobLifecycleTests, CompletionTests, CorrectionTests, StatusAndSparePartTests}.cs`; `tools/p07/work-walkthrough.mjs`; `docs/evidence/P07/{acceptance-matrix.md, dotnet-test.log, web-checks.log, browser/*}`. The exact prompt `docs/runs/P07-20261122-0724.md` was written by the orchestrator. The built SPA in `src/Cict.EqMaintenance.Api/wwwroot` is ignored by git.

### Open issues and impact

1. Not in P07 (phase boundaries, D-295): scoped history `GET /equipment/{id}/history` and job evidence (P08), crane current-state routes and the Fleet page (P09/P10), Excel exports, an Admin baseline-installation route for non-designated positions. Low impact: no P07 acceptance case depends on them.
2. JOB02/AM06 "cross midnight" and "former sync times" are covered structurally (no time-driven code path exists) and not exercised with a controllable clock; P07B verifies the removal/manual-status boundary.
3. The completion dialog sends one Idempotency-Key per dialog; the other command buttons rely on disabled-while-pending plus server version checks.
4. The jobs list uses an offset cursor (D-292); acceptable for stage-1 volumes, revisit if lists grow large.
5. The UI follows the prototype layout loosely (navy/gold app styling); no screen-by-screen comparison with `artifacts/prototypes/p02-ui` was made. No independent review yet.
6. Carried from P06: OPENJSON compatibility level 130+ on the target SQL Server (P12); `tools/validate.ps1` not run as a script by the builder.

### Git

EQ `main` at `4cc3ab8` plus the uncommitted changes above. Portal untouched. Not pushed.

### Next prompt

**P07B** CMMS removal and persistent manual status verification.

## P06 persistent catalogue, equipment and Admin workflows - 22 November 2026

**Runtime record:** client Claude Code subagent eq-build-opus-high, model claude-opus-5-5, effort high (per agent definition). Recommended profile for P06: Claude Code claude-opus-5-5 high (matches). One interruption by an API usage limit; resumed by the orchestrator with no decision taken in between. No fallback or escalation. Exact prompt: `docs/runs/P06-20261122-0255.md`.

**Outcome:** complete locally; builder checks only (no independent review). Verification reached: source review, automated tests against disposable LocalDB databases, AdminCli runs on a disposable database, and a local headless-browser walkthrough of the Admin screens against the unchanged host and a real disposable SQL Server database. Not reached: target environment, production. Nothing committed, pushed, published or deployed.

**Requirement IDs:** S01, S10, S14, S19; ADM01-ADM06, SRC01-SRC06, SP01 (designation), AM05 (explicit initialization), ACC02-ACC05 (server side), DATA s3.1-s3.4, s3.8, s3.10, s12, s13, s14, s16.1. Decisions D-272..D-284.

### What was built

- **Schema** (`src/Cict.EqMaintenance.Infrastructure/Persistence/EqDbContext.Domain.cs`, migration `20261121215719_CatalogueEquipmentAndAccess`): catalogue, types, models, applicability, position templates, equipment with manual status and status history, main/sub instances and positions with composite FKs (a sub instance or position of another equipment, or a sub under the wrong main definition, cannot be stored), jobs/lines/events/corrections/installations/idempotency/spare-part register for P07, parameters (definitions, observations with sources, values, groups), scene models/versions/nodes/bindings/entries, Access matrix tables (CHECK: only the 13 toggleable cells), import batches. No seed rows; the P05 user projection is unchanged.
- **AdminCli** (`src/Cict.EqMaintenance.AdminCli/Program.cs`): `import-equipment-types`, `import-mechanisms [--resolve CODE=keep-admin|take-source]`, `import-parameters`, `register-scene-version`, `seed-fixtures`; every command proves the target disposable first; none runs at startup.
- **Importers** (`src/Cict.EqMaintenance.Infrastructure/Imports/`): mechanism import verifies checksum and invariants (16 / 43 / 41 / 048 and 063 reserved / no 10 / 061 Spreader / 062 Headblock / string codes) before writing, with per-code conflict detection over Admin edits. Parameter import keeps conflicts unresolved (gantry speed 46 vs 45.5; trolley motor 275 vs 270 via the new `assets/reference/source-map-observations.json`), labels 63 m "Not overall crane height" and creates the J526A family as a draft model without associating equipment. Scene registration validates the P03 manifest against its GLB and the catalogue (388 positions, 19 hotspots, 12 containers, 4 decorative; validated). The P06 five-asset fixture was superseded by the 67-asset register under D-385.
- **Admin API** (`src/Cict.EqMaintenance.Api/Endpoints/AdminEndpoints.cs`, services in `src/Cict.EqMaintenance.Infrastructure/Admin/`): see API_CONTRACT "P06 implementation notes". Every write needs `admin.access`; POSTs are idempotent; updates are version-checked; refusals are problem details with stable codes. The Access matrix is read from the database (`SqlAccessOverrideProvider`, 15-second recheck, immediate in the saving process).
- **Admin UI** (`src/eq-web/src/admin/`): Equipment (register with an explicit status choice, details, lifecycle, model association, instantiation preview, positions tree with confirm/rename/deactivate/delete-draft/spare-part designation, scene binding), Types and models (types, models, template review list with drawing and manifest sources, applicability editor, source parameters with conflict resolution), Mechanism catalogue, Spare parts and settings, Access, Audit. The prototype build shows no Admin data. **Since Admin rearrangement Stage B (D-555..D-558, 5 December 2026) the menu is EQ setup / FAC setup / People & access** (Equipment, Component hierarchy, Models and specifications, Spare parts, Advanced > Mechanism catalogue; Manage FAC jobs, Lists and settings, Advanced import and history; Access matrix, Audit history), and Main-part positions and Model bindings open from the equipment row.

### Checks run and results

| Check | Result |
| --- | --- |
| `dotnet build Cict.EqMaintenance.sln` (warnings as errors, audit) | PASS |
| `dotnet test --solution Cict.EqMaintenance.sln --no-build` | 282 total, 281 passed, 1 skipped (live-token test; needs a Portal run). New: `P06/CatalogueImportTests` (import, retry, refusals), `P06/CatalogueImportConflictTests` (Admin edit conflict, keep-admin / take-source), `P06/AdminWorkflowTests` (Admin-only writes, reserved/unassigned codes, explicit status and duplicate codes without partial writes, idempotent replay, template review and two QCs with distinct positions preserved after template edits, forged cross-equipment IDs refused by API and database, deactivation without breaking history, applicability per model, source conflicts and resolution, spare-part designation, scene binding), `P06/AccessMatrixTests` (defaults, ceilings, CHECK, propagation, audit, version conflict, No access), `Domain.Tests/RulesTests` |
| Web `typecheck` / `lint` / `npm test` / `build:host` / `check:bundle` | PASS / PASS / 98/98 (3 new Admin tests) / PASS / 0 failures |
| `tools/validate.ps1` | not started by the builder (PowerShell invocation refused by the session permission classifier); all its steps were run individually as above. Run it once before review. |
| AdminCli on fresh disposable DB `EqMaintenanceDisposable_P06Cli` | create/check/migrate OK; types, mechanisms, parameters, scene, fixtures `applied`; each repeated: `noChange` (`docs/evidence/P06/cli/`) |
| DB state | 16/43/41, 048+063 reserved inactive, no 10, 061 Spreader, 062 Headblock; 5 fixtures each with one linked initialization event; 0 shared position IDs; 0 parameter values, jobs, installation events, Access rows (`cli/db-state.txt`) |
| Migration rollback | `dotnet ef database update ProvisioningLedgerAndAudit` on the disposable DB leaves the 6 P04/P05 tables, then AdminCli `migrate` restores 44 tables (`migration/rollback-check.txt`); reviewed scripts `migration/P06-forward-idempotent.sql` (38 tables, only INSERT = migrations history) and `migration/P06-rollback.sql` |
| Admin walkthrough `node tools/p06/admin-walkthrough.mjs docs/evidence/P06/browser` | 23/23 (D1, H1, H2, B1-B20; 15 screenshots, `result.json`, `run.log`). An earlier attempt stopped after B3 without further output; its database was dropped and the run repeated |
| Cleanup | 0 `EqMaintenanceDisposable_%` databases on LocalDB; no listeners on 5386/5387/9346; 5312 untouched; secret patterns in text evidence: 0 |

Acceptance coverage at builder level: S01 (register, models, active/retired), S10 (catalogue, applicability, templates, instances, positions, bindings, specifications), S14 (source-linked parameters, conflicts, 63 m label), S19 (Access matrix ceilings, audit, propagation). Not covered: manual status changes after creation (P07), work/history (P07/P08), FAC (P08B), deployed environments.

### Changed files (EQ, uncommitted)

Modified: `src/Cict.EqMaintenance.AdminCli/Program.cs`, `src/Cict.EqMaintenance.Api/{Program.cs, Endpoints/Endpoints.cs, Http/ProblemWriter.cs}`, `src/Cict.EqMaintenance.Infrastructure/Persistence/{EqDbContext.cs, Migrations/EqDbContextModelSnapshot.cs}`, `src/eq-web/src/{api/client.ts, api/dataSource.ts, app/routes.tsx, styles/app.css}`, `tests/Cict.EqMaintenance.Api.IntegrationTests/TestInfrastructure.cs`, `docs/{API_CONTRACT.md, DATA_CONTRACT.md, DECISIONS.md, HANDOVER.md, IMPLEMENTATION_STATUS.md, LOCAL_DEVELOPMENT.md}`.
New: `assets/reference/source-map-observations.json`; `src/Cict.EqMaintenance.Domain/{Common/Rules.cs, Catalogue/Mechanisms.cs, Fleet/FleetEntities.cs, Work/WorkEntities.cs, Parameters/ParameterEntities.cs, Scene/SceneEntities.cs, Access/AccessPolicy.cs, Audit/ReferenceImportBatch.cs}`; `src/Cict.EqMaintenance.Application/Abstractions/Commands.cs`; `src/Cict.EqMaintenance.Infrastructure/{Persistence/EqDbContext.Domain.cs, Persistence/Migrations/20261121215719_CatalogueEquipmentAndAccess(.Designer).cs, Admin/{Support, Requests, CatalogueAdmin, FleetAdmin, FleetAdmin.Equipment, ParameterAdmin, SceneBindingAdmin, AccessMatrix}.cs, Imports/{MechanismImporter, ReferenceImporter, SceneRegistrar, FixtureSeeder}.cs}`; `src/Cict.EqMaintenance.Api/Endpoints/AdminEndpoints.cs`; `src/eq-web/src/admin/{types.ts, common.tsx, EquipmentPages.tsx, ModelPages.tsx, OtherPages.tsx, admin.test.tsx}`; `tests/Cict.EqMaintenance.Api.IntegrationTests/P06/{P06Infrastructure, CatalogueImportTests, AdminWorkflowTests, AccessMatrixTests}.cs`; `tests/Cict.EqMaintenance.Domain.Tests/RulesTests.cs`; `tools/p06/admin-walkthrough.mjs`; `docs/evidence/P06/{cli/*, migration/*, browser/*}`. The built SPA in `src/Cict.EqMaintenance.Api/wwwroot` is ignored by git.

### Open issues and impact

1. Not implemented in P06: Admin-entered parameter definitions and manual observations (U1-C22 routes), an equipment-level parameter override UI (the API accepts `scopeType: equipment`), baseline installation (P07 register work), `GET /equipment/{id}/parameters` and parameter-group reads (P09/P10). Low impact for P07.
2. SOURCE_MAP s5.3 informational rows other than U-02, and the `motorCount` / `valueInterpretation` source metadata, are not imported (D-277); a reviewed source file is needed if they should appear.
3. The P03 manifest declares itself a draft; it is registered as validated version 1 (revision 20) because all s10.4 checks pass. The GLB is not yet in protected storage (P10).
4. `tools/validate.ps1` was not started as a script by the builder; its steps passed individually.
5. EF Core uses OPENJSON for list parameters, so the target SQL Server needs compatibility level 130 or later (LocalDB 2016 used here). Record for P12.
6. The Admin UI uses the app navy/gold styling and has not been compared screen by screen with the prototype Admin views. No independent review yet.

### Git

EQ `main` at `41c2a51` plus the uncommitted changes above. Portal untouched. Not pushed.

### Next prompt

**P07** Jobs, operational status and replacements.

## R03 repeat PASS - 22 November 2026

Independent reviewer Claude Code subagent eq-review-opus-xhigh (claude-opus-5-5, xhigh), read-only, prompt `docs/runs/R03-repeat-20261122-0233.md`, report `docs/evidence/R03/review-20261122-repeat-PASS.md`. Candidate EQ `8c01097`, Portal `feature/eq-maintenance-p05` `3ee9701`. VERDICT: PASS for the local candidate; deployed G1 deferred under D-269. Low items moved to P12 prerequisites (D-271): HTTPS Portal origin for the EQ host, seeder resets `IsEnabled`, capture TRX for an intermittent Identity integration failure. Next prompt: **P06**.

## Repair-R03-AUTH05 - 22 November 2026

**Outcome:** repair complete locally. Builder checks only. **R03 must be repeated independently. P06 is not started.** Nothing was committed, pushed, published or deployed. The code changes are left in both working trees for the orchestrator. Exact prompt: [run file](runs/Repair-R03-AUTH05-20261122-010044.md). Failed review: [R03 local repeat](evidence/R03/review-20261122-005148.md). Decision: D-270. Evidence: `docs/evidence/Repair-R03-AUTH05/`.

**Runtime record:** client Claude Code subagent eq-build-opus-xhigh, model claude-opus-5-5, effort xhigh (per agent definition). This run completed an interrupted Codex run (`gpt-6-astra`, xhigh), which started at 01:00 and stopped about 01:10 without reporting. Its Identity change, its client changes, its AUTH05 tests and walkthrough checks W30a and W30b were reviewed and kept. The B4 launcher case and the launcher repair left by earlier interrupted agents were kept as well. Recommended profile: Repair inherits R03, Codex `gpt-6-astra` xhigh. There was no further fallback or escalation. Requirement IDs: AUTH05, plus AUTH01-AUTH07 regression and the P05 walkthrough scope.

**Finding AUTH05 (High).** Both logout clients treated a 401 from Identity as proof of sign-out. The Portal launcher used `GET /auth/session/csrf` plus `/auth/me`; EQ used the same CSRF read plus access-status `signed-out`. A refresh near the session's absolute deadline issues a five-minute access cookie that outlives the refresh cookie. Identity enforces the deadline, but EQ validates the access JWT offline and still accepts that cookie.

**Correction:**
- **Identity.** `GET /auth/session/csrf` now returns a 401 problem response that carries `cookiesAbsent`. The flag is true only when the request carried neither the access cookie nor the refresh cookie. The endpoint stays read-only and writes no Set-Cookie. Logout's Origin, CSRF and revocation checks are unchanged.
- **Launcher and EQ.** Both resolve `no-session` only on `cookiesAbsent: true`, and `signed-out` only on logout 204. Every other answer keeps the user signed in, showing the retryable "session may still be active" warning. Access-status and `/auth/me` are no longer read during sign-out.
- **Account menu.** After an unconfirmed attempt the launcher closes its account menu. Its panel had covered the **Try sign-out again** button, as seen in the first walkthrough screenshot.

`docs/API_CONTRACT.md` s1.2 is updated to match.

**Regression coverage, offline:**
- **Absolute expiry with a still-valid access token:** covered in Identity `SignOutCookieEvidenceTests` and in both clients' AUTH05 tests, including a retry that succeeds once the cookie lapses.
- **Actual cookie absence:** Identity, with no Set-Cookie on the GET, and both clients.
- **Failed revocation:** an injected persistence failure gives 500 with no cookie deletion and the session still active.
- **Successful 204 retry:** covered in Identity and both clients.
- **Logout still requires Origin and CSRF.**

| Check | Result |
| --- | --- |
| Portal `portal-web` test / lint / `tsc -b` + build | **50/50** / PASS / PASS (sign-out files 35/35) |
| Portal .NET (SDK 8.0.428, repository `global.json`) | Auth 31/31, Identity 39/39, Identity integration **115/115** (AUTH05 focused 8/8), Host 2/2, Architecture 2/2, Phase1 integrated 2/2. Phase1 built in a scratch artifacts folder; UMMS and PayPrep untouched (no new files, unchanged git status). |
| EQ `tools/validate.ps1` | **VALIDATION PASSED**: .NET 246, 245 passed, 1 skipped (live-token only); web **95/95**, typecheck, lint, host build and bundle guard all pass. Session and shell files 77/77. |
| Integrated local walkthrough (fresh `eq-portal-local.ps1` run, disposable LocalDB databases, synthetic users) | HTTP **69/69**, headless browser **27/27**, including W30a/W30b and B4.1-B4.3 for the Portal launcher. W30b shows the premise live: after logout, a retained access cookie gets 401 from `/auth/me` and the CSRF read (`cookiesAbsent: false`) while EQ still answers 200. |

A first integrated run before the account-menu fix also passed (69/69 and 27/27). Its screenshot showed the open menu covering the retry control, which led to the fix and to the stricter B4.1 assertion, then a fresh second run. Before the fix, the AUTH05 client cases failed 6/6 in each repository (`eq-before.txt`, `portal-before.txt`).

**Cleanup:**
- **Interrupted run.** It left three `CictEngIdentityIntegrationTests_*` databases on `.\SQLEXPRESS`, created at 01:10 today. They were dropped. Three older test databases from 14 August 2026 were left alone.
- **Walkthrough runs.** Both runs were stopped through the runner, both disposable database pairs were dropped and `tmp/p05-runtime` was deleted. 0 `EqMaintenance%` databases remain on LocalDB. Port 5312 was not touched.
- **Secret scan.** 34 evidence and log files were checked for JWTs, private keys and the generated passwords: 0 hits.

**Changed files:**
- **EQ:** `src/eq-web/src/api/portalSession.ts`, `portalSession.test.ts`, `portalSession.auth05.test.ts` (new), `src/eq-web/src/app/shell.test.tsx`, `tools/p05/walkthrough.mjs`, `tools/p05/browser-walkthrough.mjs`, `docs/API_CONTRACT.md` and the records.
- **Portal** (`feature/eq-maintenance-p05` at `997954b`, uncommitted): `src/CictEng.Identity/Endpoints/IdentityEndpoints.cs`, `src/portal-web/src/{App.tsx, portalApi.ts, styles.css, portalSignOut.test.ts (new), portalSignOut.auth05.test.ts (new)}`, `tests/CictEng.Identity.IntegrationTests/{SignOutCookieEvidenceTests.cs (new), IdentityWebApplicationFactory.cs}`.
- **Hashes:** in `docs/evidence/Repair-R03-AUTH05/after.json`.
- **Package:** `src/CictEng.Auth` is unchanged since `2c333cd`, so package 0.3.0 needs no repack.

**Limits and open items:**
- After an absolute expiry the warning remains until the access cookie lapses, at most five minutes. This is accurate, because EQ accepts that cookie until then.
- The strict both-cookies rule also keeps the warning when a refresh cookie cannot be resolved. Identity deletes no refresh records, so this is not expected in normal use.
- The expiry case is proven offline, not in the browser.
- Deployed G1 and Safety Release stay with P12/R05 (D-269). `eq-maintenance` stays disabled in shared environments.
- Not reached: target environment and production.
- `docs/evidence/Repair-R03b/` (untracked, cited by the R03 review for F7) is left for the orchestrator to commit.

**Next prompt:** repeat R03 independently. Do not start P06.

## R03 local repeat - 22 November 2026

Separate read-only Codex CLI review (`gpt-6.2-astra`, xhigh) returned **NEEDS FIXES** for EQ `bdcf675` and Portal `997954b` with the working-tree changes identified in the [candidate manifest](evidence/R03/local-repeat-20261122-005148/candidate.json). The reviewer closed F4 and F7 locally and confirmed local F1 compatibility. The Portal web suite passed 43/43, with lint and TypeScript checks passing. The new launcher B4 browser case has no run result for this candidate.

**High / AUTH05.** Both logout clients still accept Identity session absence as sign-out confirmation. The shared access cookie can remain usable in relying apps. The follow-up repair must tie the success message to a confirmed shared logout outcome and retain a retryable warning when the outcome is indeterminate. The local finding blocks P06 pending the next independent R03 PASS. D-269 keeps production G1 in P12/R05. [Full review](evidence/R03/review-20261122-005148.md)

## G1 deferred to P12 - 22 November 2026

The user moved deployed G1 verification to P12 because production access is unavailable (D-269). The next R03 repeat evaluates the completed local repairs and local compatibility, including Portal launcher sign-out, F4 and F7. A local R03 PASS remains required before P06. The existing NEEDS FIXES verdict stays on record for its reviewed commits. P12 tracks Safety Release readiness, deployed DLL versions and standard sign-in for all four consumers. R05 reviews the rollout evidence. Keep `eq-maintenance` disabled in shared environments until G1 passes. [G1 checklist](evidence/Repair-R03/portal/G1-checklist.md)

## R03 low findings and G1 check - 22 November 2026

- **F4.** Portal `997954b` rejects role-list duplicates during parsing even when both lists contain the same duplicate. Valid order-only differences still match. The focused ordinal comparison suite passed 21/21.
- **F7.** EQ access-status accepts HTTP 200 with a recognized state, or HTTP 404 with `denied`. Other successful HTTP statuses go through the retryable error path. The focused session and shell suites passed 65/65. The full web suite passed 83/83, along with typecheck and lint.
- **G1.** The production VM SSH connection and the Portal health request timed out. Installed validator versions and sign-in evidence are still unavailable. ImageSharp license configuration is deferred at the user's request. Keep `eq-maintenance` disabled. [G1 checklist](evidence/Repair-R03/portal/G1-checklist.md)

The Portal launcher sign-out repair is tracked separately. R03 still needs an independent PASS before P06.

## R03 repeat review - 21 November 2026

Separate Codex CLI review (`gpt-6.2-astra`, xhigh, read-only) returned **NEEDS FIXES** for EQ `ac874e7` and Portal `b96e9a8`. The reviewer corroborated local builds and read the saved HTTP 67/67 and browser 23/23 results. The findings apply to the reviewed commits. See the [full report](evidence/R03/review-20261121-223734.md) and [exact prompt](runs/R03-repeat-20261121-223734.md).

- **Blocking F1 / AUTH07.** G1 lacks deployed DLL versions and standard sign-in evidence for Identity/Portal, UMMS, PayPrep and Safety. Safety Release still needs the approved ImageSharp license configuration. Keep `eq-maintenance` disabled in shared environments. [G1 checklist](evidence/Repair-R03/portal/G1-checklist.md)
- **High / AUTH05.** The Portal launcher can report a successful sign-out when session revocation is unconfirmed. The repair for the EQ sign-out path has separate passing browser evidence.
- **Low.** F4 still accepts matching duplicate role entries. F7 accepts unexpected successful HTTP statuses for access-state responses.

P06 remains blocked pending an R03 PASS. The follow-up repair needs its own verification against its completed candidate.

## Repair-R03 - 21 November 2026

**F1 consumer follow-up, 21 November 2026.** Three Codex subagents handled the local consumer changes authorized by the user. UMMS and PayPrep Release builds passed against Portal `b96e9a8`. Safety's 0.3.0 package, pin and scripts were updated in its working tree. Its isolated Debug build and 45 focused tests passed. The Safety Release build is blocked by the pre-existing ImageSharp 3.2.0 license requirement. The [G1 checklist](evidence/Repair-R03/portal/G1-checklist.md) records the local DLL checksums and the remaining deployment evidence. Live consumer versions are unverified. G1 remains open and `eq-maintenance` stays disabled in shared environments.

**Runtime record:** two parallel subagents, Claude Code eq-build-opus-xhigh (claude-opus-5-5, effort xhigh, per agent definition): Portal half and EQ half; orchestrator Claude Code (Opus 5.5) ran the integrated walkthrough and recorded. Recommended profile: Repair after R03 = opus xhigh (matches). Exact prompt: `docs/runs/Repair-R03-20261121-2127.md`. Findings: `docs/evidence/R03/review-20261121-2117.md` (F1-F7).

**Fixed in the initial repair:** F2, F3, F4, F5, F6 (both sides), F7, and the Portal part of F1 (Phase1 integrated regression compiles and passes 2/2). Decisions D-262..D-268. See the F1 consumer follow-up above for the remaining G1 work.

**Checks:** EQ half `tools/validate.ps1` PASS (.NET 245 passed / 1 skipped live-token, web 74/74); Portal half (SDK 8.0.428) Auth 31/31, Identity 39/39, Identity integration 97/97, Host 2/2, Architecture 2/2, Phase1 integrated 2/2, portal-web 15/15 + lint + tsc. Integrated local walkthrough (orchestrator, fresh runner, synthetic users, disposable DBs dropped afterwards): HTTP 67/67, headless browser 23/23 including first login B0.1-B0.5 and unconfirmed sign-out B1.8a. The first integrated attempt failed 50/67 because the unpinned Portal built with SDK 10 (D-268); the Portal `global.json` fixed it. Evidence: `docs/evidence/Repair-R03/{portal,eq,integrated}/`.

**Changed files:** Portal (branch `feature/eq-maintenance-p05`): see `docs/evidence/Repair-R03/portal/repair-portal-report.md` plus new `global.json`; EQ: see `docs/evidence/Repair-R03/eq/repair-eq.md`. `src/CictEng.Auth` unchanged, so package 0.3.0 (sha256 c78ae6a9...) stays valid.

**New open items:** P12 needs an HTTPS EQ provisioning address (D-262); UMMS/PayPrep/Safety are unpinned and would hit the D-268 compiler issue if built here with SDK 10; carried over: deployment-script root exclusions (D-258), `LOGIN_APPLICATIONS`, `LegacyMigrationToolTests` under SDK 10 (now moot locally with the pin).

**Next prompt:** repeat R03 independently. Do not start P06.

## P05 Portal sign-in and provisioning - 21 November 2026

**Runtime record:** client Claude Code subagent eq-build-opus-high, model claude-opus-5-5, effort high (per agent definition). Recommended profile Claude Code claude-opus-5-5 high (matches). One interruption by an API usage limit; resumed by the orchestrator, no decision taken in between. No fallback or escalation. Exact prompt: `docs/runs/P05-20261121-1857.md`.

**Outcome:** complete locally; builder checks only (no independent review). **Cross-app compatibility exit OPEN** (deployed consumer versions unknown, Safety bump is a proposal). Verification reached: source review, automated tests, local same-origin HTTP and headless-browser walkthroughs with synthetic users on disposable databases. Not reached: target environment, deployed consumers, production sign-in acceptance. Nothing committed, pushed, published or deployed.

**Requirement IDs:** S11, S13, S15, S17; AUTH01-AUTH07 (AUTH07 local part only); ACC05; PORTAL_INTEGRATION_PLAN A-1..A-5, I-1..I-10, W-1..W-4, E-1..E-7, RC-1..RC-19 (RC-17 deferred with the scripts), PI-3, PI-6. Decisions D-251..D-261.

### Changed files - Portal `F:\CODEX\CICT-ENG_MAIN_PAGE`, branch `feature/eq-maintenance-p05` from `47f7bd9` (uncommitted)

Modified: `src/CictEng.Auth/CictEng.Auth.csproj` (0.3.0), `src/CictEng.Auth/PACKAGE_README.md`, `src/CictEng.Auth/SharedAuthContract.cs`, `src/CictEng.Identity/Authentication/IdentityRuntimeExtensions.cs`, `src/CictEng.Identity/Endpoints/IdentityAdministrationEndpoints.cs` (access-status denied when disabled), `src/CictEng.Identity/Persistence/AuditEventWriter.cs`, `src/CictEng.Identity/Persistence/IdentityCatalogSeeder.cs`, `src/CictEng.Identity/Provisioning/ApplicationProjectionService.cs` (role ordering fix), `src/CictEng.Identity/Security/IdentityReturnUrlValidator.cs`, `src/CictEng.Identity/appsettings.json` (EqMaintenanceProvisioning disabled, no values), `src/portal-web/src/App.tsx`, `src/portal-web/src/App.test.tsx`, `src/portal-web/src/portalApi.ts`, `src/portal-web/vite.config.ts`, `tests/CictEng.Auth.Tests/SharedAuthContractTests.cs`, `tests/CictEng.Identity.IntegrationTests/IdentityWebApplicationFactory.cs`, `tests/CictEng.Identity.Tests/IdentityDatabaseTests.cs`.
New: `src/CictEng.Identity/Persistence/Migrations/20261121190000_AddEqMaintenanceApplicationRegistry.cs` (+ `.Designer.cs`), `src/CictEng.Identity/Provisioning/EqMaintenanceProvisioningConnector.cs`, `src/CictEng.Identity/Provisioning/EqMaintenanceProvisioningOptions.cs`, `tests/CictEng.Identity.IntegrationTests/EqMaintenancePortalOnboardingTests.cs`.
Deployment scripts `scripts/build-production-packages.ps1`, `scripts/deploy-production-release.ps1`, `scripts/final-identity-live-deploy.ps1`: edited during the run to add `eq-maintenance` to their root-exclusion lists (plan R-1/R-2/R-6, so a Portal root deploy, backup restore or live-deploy clear cannot delete a future `C:\inetpub\CictEngPortal\eq-maintenance` folder), only parse-checked, **never executed**, then **reverted** on the orchestrator's instruction because local integration does not need them (D-258). They are unchanged against `47f7bd9`. The transient `global.json` (SDK 8.0.428) used for Portal builds was removed.

### Changed files - EQ `F:\CODEX\EQ_MAINTENANCE`, `main` at `8ef05af` (uncommitted)

Modified: `Cict.EqMaintenance.sln`, `Directory.Packages.props`, `src/Cict.EqMaintenance.Api/{Cict.EqMaintenance.Api.csproj, Program.cs, appsettings.json, appsettings.Example.json, Endpoints/Endpoints.cs, Http/ProblemWriter.cs, Options/EqOptions.cs, Security/Authentication.cs}`, `src/Cict.EqMaintenance.Domain/Users/UserProfile.cs`, `src/Cict.EqMaintenance.Infrastructure/Persistence/{EqDbContext.cs, Migrations/EqDbContextModelSnapshot.cs}`, `src/eq-web/vite.config.ts`, `src/eq-web/src/{main.tsx, api/client.ts, api/client.test.ts, api/dataSource.ts, app/Shell.tsx, app/paths.ts, app/paths.test.ts, app/shell.test.tsx, app/states.tsx, styles/app.css}`, `tests/Cict.EqMaintenance.Api.IntegrationTests/{HostTests.cs, TestInfrastructure.cs}`, `tests/Cict.EqMaintenance.Architecture.Tests/ArchitectureTests.cs`, `tools/eq-local.ps1`.
New: `NuGet.config`, `packages/CictEng.Auth.0.3.0.nupkg` (re-packed by the orchestrator from the clean Portal commit `2c333cd` on branch `feature/eq-maintenance-p05`, sha256 c78ae6a9a70a30d92ade23be1e514f5afc93ba4418f9a9a66bc3e5ebbe13cf68, manifest `docs/evidence/P05/cicteng-auth-0.3.0-release-manifest.json`; the earlier diagnostic build was 393753e7...), `packages/CictEng.Auth.0.2.1.nupkg` (from the Safety repo, de4a5a8df654a71ed6e94df462d490bfc380a76f20940a37c22e3ca71abf42b3), `src/Cict.EqMaintenance.Api/Endpoints/ProvisioningEndpoint.cs`, `src/Cict.EqMaintenance.Api/Security/BrowserRequestSecurity.cs`, `src/Cict.EqMaintenance.Application/Provisioning/ProvisioningContracts.cs`, `src/Cict.EqMaintenance.Domain/Audit/AuditEntry.cs`, `src/Cict.EqMaintenance.Domain/Users/ProvisioningEvent.cs`, `src/Cict.EqMaintenance.Infrastructure/Provisioning/UserProfileProvisioner.cs`, `src/Cict.EqMaintenance.Infrastructure/Persistence/Migrations/20261121135012_ProvisioningLedgerAndAudit.cs` (+ `.Designer.cs`), `src/eq-web/src/api/portalSession.ts`, `src/eq-web/src/api/portalSession.test.ts`, `src/eq-web/src/app/portalNav.ts`, `tests/Cict.EqMaintenance.Api.IntegrationTests/{SharedAuthTests.cs, SharedAuthTokens.cs, ProvisioningTests.cs}`, `tests/Cict.EqMaintenance.SharedAuthCompatibility.Tests/` (csproj, `OldConsumerCompatibilityTests.cs`, `LiveIssuerTokenTests.cs`), `tools/p05/` (`eq-portal-local.ps1`, `PortalLocalBootstrap/`, `walkthrough.mjs`, `browser-walkthrough.mjs`), `docs/evidence/P05/` (below). Docs: this entry, `docs/IMPLEMENTATION_STATUS.md`, `docs/DECISIONS.md` (D-251..D-261). The existing `src/eq-web/src/app/shell.test.tsx` 3D-dependency test got a 30 s timeout (cold drei import exceeded 5 s once in validate; not functional).

### What it does

- **Shared contract 0.3.0:** EQ audience, `eq-maintenance:admin|management|eq-team|fac-team`, binding claim; 5 audiences / 23 roles; unknown audiences and roles still reject the whole token; consumers keep only their own roles.
- **Identity:** registry row disabled (display name "EQ & FAC Asset Management", `/eq-maintenance`, icon `maintenance`, order 50) plus four non-delegable roles in the seeder and in an idempotent migration for existing databases; EQ connector (`EqMaintenanceProvisioning`, default off); access-status `denied` while the application is disabled; multi-role projections now count as ready (D-257).
- **portal-web:** EQ proxy routes and health probe, crane icon, D-20 deep-link queries kept through sign-in.
- **EQ host:** only the CictEng.Auth cookie scheme; CSRF/Origin on all authenticated unsafe requests except provisioning; provisioning convergence with ledger and audit; JSON 404 for `/internal/*` when disabled.
- **EQ SPA:** memory-only CSRF, one shared refresh, CSRF retry, Portal access states, one-time sign-in redirect with loop guard, Portal link and Sign out.
- **Local run:** `.\tools\p05\eq-portal-local.ps1 Start|Status|Stop`, then `node tools/p05/walkthrough.mjs <out.json>` and `node tools/p05/browser-walkthrough.mjs <dir>` (wait 60 s between them for the Identity sign-in rate limit). Secrets stay in ignored `tmp/p05-runtime` and are never printed; Stop drops both databases and deletes the secrets.

### Checks run and results

| Check | Result |
| --- | --- |
| EQ `tools/validate.ps1` (build with warnings as errors + NuGet audit, all .NET tests incl. disposable LocalDB, web typecheck, lint, tests, host build, bundle guard) | **PASS**; .NET 246 total, 245 passed, 1 skipped (live-token test needs a running Portal); web 43/43 |
| EQ old-consumer harness with real issuer tokens during the local run | 15/15 (live test ran) |
| Portal `CictEng.Auth.Tests` / `CictEng.Identity.Tests` / `CictEng.Identity.IntegrationTests` / `Portal.Host.Tests` / `CictEng.Architecture.Tests` (SDK 8.0.428) | 31/31, 39/39, 49/49 (21 new EQ onboarding tests), 2/2, 2/2 |
| Portal `CictEng.Phase1.IntegrationTests` (outside the solution) | NOT RUN: pre-existing compile error against current UMMS source (built with `--artifacts-path` outside the consumer repos; 0 consumer files touched) |
| portal-web vitest / eslint / `tsc -b` | 11/11, PASS, PASS |
| Local same-origin HTTP walkthrough | 65/65 (`docs/evidence/P05/walkthrough-http.json`) |
| Local headless-Chrome walkthrough | 16/16, 8 screenshots (`docs/evidence/P05/browser/`) |
| EQ projection state at the end of the run | 5 profiles / 5 subjects; 5 created + 3 updated events; 8 `provisioning.converge` audit rows (`docs/evidence/P05/eq-db-state.txt`) |
| Secrets scan of run logs and evidence (JWT and generated-password patterns) | 0 hits |

Defects found by running and fixed: RC-19 failed until the Identity role-ordering fix; browser B1.2 failed until the portal-web query fix. Two earlier walkthrough runs failed on script assumptions (sign-in rate limit; role replacement ends sessions by design) and were rerun on fresh databases.

### Shared-token consumer matrix (AUTH07)

| Consumer | How it gets CictEng.Auth | Latest local release bundle (Portal `artifacts/`) | Old validator + EQ-bearing token | Action |
| --- | --- | --- | --- | --- |
| Identity/Portal | project reference | 0.2.1+caf7afd (`all-apps-production-20261005-145350`) | rejected (RC-1, synthetic and real issuer token) | release 0.3.0 with the registry migration, application disabled |
| UMMS | source ProjectReference to the Portal tree | 0.2.1+be0e8ed (`umms-payprep-safety-production-20261014-100215`) | rejected | owner rebuilds from committed 0.3.0 source and redeploys |
| PayPrep (+ 4 snapshot folders) | source ProjectReference | 0.2.1+be0e8ed | rejected | same; snapshots must not be released from a pre-0.3.0 checkout |
| Safety | `PackageReference 0.2.1` | 0.2.1+d00038f | rejected | `docs/evidence/P05/safety-cicteng-auth-0.3.0.patch` (proposal, not applied) |
| EQ | `PackageReference 0.3.0` | n/a | host refuses to start on 0.2.1 (RC-13) | proven on ASP.NET Core 10 |

Tokens without EQ claims are accepted by 0.2.1 exactly as today (RC-2/RC-3, also with a real issuer token), so steps 1-2 of the rollout are safe while `eq-maintenance` stays disabled. **Gate G1 (deployed `CictEng.Auth.dll` >= 0.3.0 in every validating consumer) is unmet**; bundles are not proof of deployment (U-13).

### Open issues and impact

1. **Cross-app exit open:** deployed versions unknown (U-13); Safety bump and UMMS/PayPrep rebuilds need their owners. Do not enable `eq-maintenance` in any shared environment before G1 is evidenced.
2. **Deployment scripts (R-1/R-2/R-6, RC-17):** reverted per instruction; must add `eq-maintenance` to the root exclusions before EQ's first deployment (P12), otherwise a Portal root deploy or the final-identity live deploy deletes the EQ folder.
3. **Release package:** `packages/CictEng.Auth.0.3.0.nupkg` is a diagnostic build from an uncommitted tree; after the Portal commit, re-pack clean, replace the file, clear the `cicteng.auth/0.3.0` NuGet cache entry and update the checksum.
4. **Pre-existing Portal toolchain issue:** `tests/CictEng.Identity.Tests/LegacyMigrationToolTests.cs` does not compile with the .NET 10 SDK (C# 14 span `Reverse()`); the Portal has no SDK pin. Owner decision (pin SDK 8 or adjust the test); P05 used a transient pin and removed it.
5. `CictEng.Phase1.IntegrationTests` no longer compiles against current UMMS source (pre-existing; not in the solution).
6. Existing multi-role projections written before D-257(b) keep an unsorted `DesiredRolesJson` until their next change; any affected PayPrep/Safety user stays without that app's claims until then (Portal owner to decide on a one-off re-queue).
7. EQ has no business write endpoint before P06: Management/FAC/EQ write denials are proven with probe endpoints in automated tests only; the live CSRF check used an unknown API route.
8. The static Portal login-page application list (`LOGIN_APPLICATIONS`) is unchanged by plan; update it in the release that enables EQ.
9. No independent review yet (R03).

### Git

EQ `main` at `8ef05af` plus the uncommitted changes above; Portal `feature/eq-maintenance-p05` at `47f7bd9` plus uncommitted changes (user branch `feature/option-b-provisioning-and-login-redesign` untouched). Not pushed. The orchestrator commits.

### Next prompt

**R03** Identity and compatibility review (read-only, both repositories).

## P04 application foundation - 21 November 2026

**Runtime record:** client Claude Code subagent eq-build-sonnet-medium, model claude-sonnet-5-5, effort medium (per agent definition). Recommended profile for P04: Claude Code claude-sonnet-5-5 medium (matches). No fallback or escalation.

**Requirement IDs:** S11 (policies), S15 foundation (subject-bound projection), S18/S19 (sections, Access matrix ceilings), AUTH02/AUTH03 server side (proven with test authentication only), FILE01/FILE03 foundation (storage keys), ACC05 (No access session). **Verification level:** source review + automated tests + local browser check of the shell under the subpath. Not authenticated browser, not target environment, not production.

**Files (new):** `global.json`, `Directory.Build.props`, `Directory.Packages.props`, `dotnet-tools.json`, `Cict.EqMaintenance.sln`, `src/Cict.EqMaintenance.{Domain,Application,Infrastructure,Api,AdminCli}`, `src/eq-web` (with `package-lock.json`), `tests/*` (Domain, Application, Architecture, Api.IntegrationTests), `tools/eq-local.ps1`, `tools/validate.ps1`, `docs/LOCAL_DEVELOPMENT.md`, `docs/evidence/P04/*`; `.gitignore` extended (built wwwroot, dist-prototype). Migration `InitialUserProjection` is source only.

**Checks:** dotnet build PASS; dotnet test 200/200 (incl. disposable LocalDB tests); web typecheck, lint PASS; vitest 25/25; host build + bundle guard PASS (guard fails on the prototype build, as intended); `tools/validate.ps1` PASS; real-host curl matrix and browser deep-link reload recorded in `docs/evidence/P04/`.

**Open issues:** (1) No sign-in until P05; API answers 401. (2) CSRF/Origin check and provisioning endpoint arrive in P05 (credential validation exists, route not mapped). (3) Access-matrix persistence arrives in P06 (`IAccessOverrideProvider` is empty). (4) Shared LocalDB instance, see D-249; left Running. (5) No independent review yet. (6) CLAUDE.md still says next phase P04 (orchestrator-owned).

**P05 prerequisites:** `CictEng.Auth` 0.3.0 with EQ audience `urn:cict-eng:eq-maintenance` produced and proven under ASP.NET Core 10 (D-03); register it as the authentication scheme replacing `EqSharedAuthNotConfigured` (claims `sub`, `cict:binding:eq-maintenance:local_user_id`, `role`); map `PUT /eq-maintenance/internal/provisioning/users/{subjectId}` using `eq.UserProfile`/`UserProfileRole` with SERIALIZABLE convergence; add CSRF digest + canonical origin check for unsafe methods; Portal proxy routes 5174 -> 5310/5311 and isolated Identity DB with synthetic users; return-URL character rule (D-20) checked against the real validator.

**Next prompt:** P05.

## EQ Jobs Technical data — 21 November 2026

The new `/eq/jobs/technical` view shares the specification register with Admin. The simulated write rule `EQ.api.updateTechnicalValue` requires EQ Jobs and EQ work access. Admin retains source conflict and definition actions. Values apply to the CICT-J526A-STS family and follow the prototype's in-memory storage. Browser evidence: `docs/evidence/U1/jobs-technical/REPORT.md`. U1 remains NOT APPROVED.

## Machinery-house label — 21 November 2026 (U1-C90 / D-244)

The Overall-view M House label now anchors to `container.machinery-house`, rather than the mechanism's dispersed parts/ropes (`workbookCandidates()` in `js/qc-viewer.mjs`). Visually checked; C66 label regression 14/14 PASS and module syntax PASS. Evidence: `docs/evidence/U1/machinery-house-label-c90/REPORT.md`. U1 remains NOT APPROVED; no phase advancement.

## U1-T01 REMOVE - 21 November 2026 (TD07/TD08)

Runtime record: recommended P02/P02B Repair profile Codex gpt-6.1-sol/high or Claude Code claude-opus-5-5/high; client **Claude Code subagent eq-build-opus-high**; model **claude-opus-5-5**; effort **high (per agent definition)**; no fallback/escalation. IDs: TEMP06, TD07, TD08, D-203/D-204/D-205, D-236. Exact prompt: `docs/runs/U1-T01-REMOVE-20261121.md`. User instruction: "Yes, start removal" (not U1 approval).

Removed: both `serve.mjs` hunks (reverse of `patches/serve.mjs.patch`; file byte-identical to `8303f8b`), `artifacts/prototypes/p02-ui/temp-management/` (6 files), `tools/u1/check_temp_management.mjs`. Also undone outside the manifest: Portal-entry packaging in `.github/workflows/deploy-demo.yml` (now packages the app `index.html` as site root; local dry run only, not dispatched) and login/launcher wording in `tools/start-demo.ps1`. Shared `img/cict-logo.png` retained. README run line updated. Added verification tools `tools/u1/check_u1_t01_remove_td07.mjs` and `tools/u1/check_u1_t01_remove_td08.mjs`. Evidence (new files only; BUILD TD01-TD06 evidence untouched): `docs/evidence/U1/temp-management-walkthrough/REMOVAL_REPORT.md`, `removal-pre-state.json`, `removal-post-state.json`, `td07-reconciliation.json`, `td08/`, `td08-regression/`.

Checks actually run: TD07 16/18 (removal proven; reconciliation fails on 4 unregistered runtime commits `9e455f4`, `7fdf70d`, `4218b3d`, `cb0fc59` and the missing C78 decision record). TD08 direct entry 23/23 in a fresh headless Chrome profile on 127.0.0.1:5341. Affected checks 377/378 across 16 runners (c63 browser 68/68, c63 tabs 20/20, c64 63/63, r02b round2 10/10, c50 49/49 + 23/23, c51 browser 20/20, c57 34/34, c35 11/11, c66 14/14, c68 13/13, c69 17/17, c78 10/10, c80 10/10, c84 5/5, unified viewer 10/11); `check_u1_c63_model`/`check_u1_c51` harnesses crash at `views-jobs.js:86` (pre-existing since C79). Local synthetic browser evidence only; no target environment, deployment or production acceptance.

Open issues needing the user's decision before U1 approval:
1. Resolved 21 Nov: the four unregistered runtime changes were accepted by the user (U1-C86..C89 / D-237..D-240) and the U1-C78 record gap closed (D-228); TD07 rerun 18/18 (`td07-reconciliation-registered.json`; the 16/18 run is kept). SOW V2 revision 8 / prompt pack 2.4 (D-242, 21 Nov) now carry these changes plus the U1-C64 Isolated pulse.
2. (merged into 1)
3. Resolved 21 Nov (D-241): the 12 U1-C85 parts are in QC01's tree through their workbook rows (`list.*` keys with `modelPartKey`); `check_unified_viewer` step 01 now accepts that mapping, as the viewer does, and 11/11 pass (`docs/evidence/U1/qc-placement-c85/unified-viewer/`). No app change.
4. Pre-existing VM harness crash of `check_u1_c63_model.mjs`/`check_u1_c51.mjs` (since C79); R02B F2 confirms it is a harness defect (55/55 and 41/41 with load-time stubs), not blocking. R02B F3/F4: C70 runner superseded by C80, two timing-sensitive runners.
5. R02B (21 Nov) NEEDS FIXES on F1 only (no Specs action on spare cards); resolved by the user's D-243 requirement change. Focused R02B repeat: PASS (`docs/evidence/R02B/review-20261121-U1-repeat.md`).

Operational note: the demo server on 127.0.0.1:5312 (PID 8400, not started by this run, left running) still holds the old root mapping in memory, so `/` returns 404 there until it is restarted; `/index.html` works.

Git: `main`, cleaned app committed as `4ae5e85` (tree `1b3406293370`) on top of `e2b07f0`; not pushed. Portal clean at `47f7bd9`. **U1 remains IN PROGRESS / NOT APPROVED; P04/P05 Not started.** **U1 APPROVED by user on 21 November 2026 (D-245)** at HEAD `ceed487`; independent review covers runtime `4ae5e85`, while `ceed487` (C90, spare-line path, EQ Jobs Technical data) has builder checks only. Next: P04, which needs the .NET 10 SDK (only 8.0.428 installed) against the cleaned tree plus accepted refinements. Do not start P04.

## QC numbering — 20 November 2026 (U1-C81 / D-231)

The user relabelled the location tabs in their own file. Numbering lives in `fitted-components.mjs` (hoist sheave loop at the top; trolley sheave `move()` loop; the C80 `FROM` swap is removed) and in the importer `MAP` (rows 9-12 trolley wheels). `correct_qc_list_c80.py` now asserts the user's tab labels instead of rewriting them, and only adds end labels and notes. Model revision 17. Headblock sheaves 02 / 04 were then swapped on the user's instruction (U1-C82 / D-232, revision 18), so every set uses the same corner order. U1 NOT APPROVED.

## QC component list — 20 November 2026 (U1-C80 / D-230)

The QC tree follows the user's list. Pipeline: `python -I tools/u1/correct_qc_list_c80.py` (user file -> corrected copy in `outputs/`, Change Log tab, XML-level so the drawing tabs survive) then `python -I tools/u1/import_qc_list_c80.py` (corrected copy + frozen `assets/reference/qc-component-hierarchy-c70.json` -> `qc-component-hierarchy.json` schema 2 and `js/qc-hierarchy.js`). Do not rerun the C70 importer (`import_qc_components.py`): it would regenerate `reference-components.mjs` from the old workbook against the current manifest. Mapping list row -> part key and the unit each anchored row is shown at are the `MAP` / `SUB_ANCHOR` / `ROW_ANCHOR` tables (keyed by the user's original row, column U). `qc-tree.js` adds the mechanism level (`mechs`, `chain`, `nodeKey`, `shortName`); `qc-viewer.mjs` resolves anchored rows through `nodeKey`. Location fixes are in `fitted-components.mjs` (revision 16). Open assumptions: REPORT section 4. U1 NOT APPROVED.

## EQ Jobs layout — 12 November 2026 (U1-C79 / D-229)

EQ Jobs now follows the EQ Fleet layout (UX_SPEC 16.1): `views-eqjobs.js` (tiles, shared filter bar, spare table grouped by equipment, EQ status groups), `views-jobs.js` (`EQ.specialBoard(q)` returns `{ tiles, fields, body }`; compact cards with a `details.more-menu`; `EQ.displaySwitch({ eye: true })`), styles at the end of `css/jobs.css` (scoped `.pa.eqjobs-page`). New hooks: `jflag-dueSoon`, `jflag-notRecorded`, `jws-<status>`, `jprio-high`, `flt-canc` (now a tile), `jst-<status>`, `jtype-<type>`, `job-more-<id>`, `job-edit/start/pending/complete/cancel/reopen-<id>`, `status-history`. Removed: `flt-flag`, `flt-df`, `jl-*`, `jt-*`.

## Current QC handover — 12 November 2026 (revision 15)

The local QC prototype uses **CICT-J526A-STS draft v1, revision 15** (U1-C77 / D-227, on top of U1-C76 / D-226). 411 model identities: the 410 of revision 13 are kept and `boom.latch.frame` is added.

**C77:** boom latch rebuilt from J526A62 on a latch platform between the A-frame legs (platform elevation 62.2 m is scaled from J526A00 and estimated); house seaside wall -31865 (D10 closed) with the house contents moved -265; portal upper beams 1330 wide; ZPMC plate decal from `documents/zpmc flag.jpg`; crane number drawn by the viewer for the selected crane. 237 of 350 draw calls; 96 102 triangles; 4 214 372 bytes.

**Checks (all on revision 15):** validate 26/26, bindings 11/11, `node tools/u1/check_reference_c77.mjs` 15/15 (needs the saved revision 14 in `tmp/qc-rev14-final`), `node tools/u1/find_floating_parts.mjs` 0 islands, `check_unified_viewer.mjs http://127.0.0.1:5312/ <out>` 11/11 three times, `check_flat_isolation.mjs` 19/19, `check_u1_c34.mjs` 22/22. The browser checks were repaired in C77 (condition waits; 3D-only view; three tabs). The two `tools/p03` browser checks now print SUPERSEDED because the standalone P03 page is a redirect; that is not a pass. `check_reference_c76.mjs` and the C71-C75 scope checks are per-revision and fail on later revisions. `check_unified_viewer` still defaults to port 5324, and the p02b checks overwrite older evidence folders unless an output folder is passed.

**Open:** latch platform elevation and hook direction (U-38); the aligned drawing overlays in `docs/evidence/U1/qc-reference-review/after/model-*.png` are revision 14 (the preview servers were stopped by the system for low memory before a retake). Report: [qc-reference-review](evidence/U1/qc-reference-review/REPORT.md). Committed on `main` at the user's request; not pushed.

**Checkpoint:** U1 remains in progress and unapproved; P04/P05 have not started.

## 12 November 2026 U1-C76 handover (revision 14; superseded by the entry above)

The local QC prototype uses **CICT-J526A-STS draft v1, revision 14** (U1-C76 / D-226). It is the result of a reference review against the as-built drawings and photos, plus a floating-part sweep the user asked for. All 410 model identities, kinds, classifications and parents are preserved; TLS, busbar, cabin, trolley sheaves, headblock and load cells are byte-identical to revision 13.

**What changed:** machinery house centred from J526A3000 (walls -9.2 .. +9.0, main hoist on the crane centreline, contents moved with it); roof rise 450; cabin home rear face -28250 from the printed 7250 on J526A00 (the fixed boarding walkway ends there; the trolley and cabin are still displayed at outreach); gantry cable reel dia 5600 in the 1225 plane (J526A4000); white portal markings as a decal (generated lettering, plain panel for the ZPMC plate) with the crane number on a separate decal that the viewer fills from the selected equipment code (`QcViewer.setCraneNumber`, called in `qc-viewer.mjs`); A-frame stair flights along the rails beside leg A; walkway steps over the portal upper beams; portal and sill haunches. 33 detached pieces found in revision 13 are attached or seated (0 found now at 30 mm). Draw-call budget is 350 by the user's decision (232 used); 95 490 triangles; 4 109 872 bytes. The overall-height landmark is now measured on the A-frame head (83.356).

**Verified on the final build:** captures retaken into `docs/evidence/U1/qc-reference-review/after/` (aligned views, close-ups, viewer shots with the crane number on QC01 and QC02) and looked at. To reproduce: both servers running, then `node tools/p03/capture.mjs --u1 --model-dir docs/evidence/U1/qc-reference-review/after --shots-dir tmp/qc-review-after-ui --log tmp/qc-review-after-capture-log.json` (its last UI step fails on `window.__qc`, after the model captures); the close-up scripts used were scratch files in `tmp/`.

**Checks:** validate 26/26, bindings 11/11, key diff 0 added / 0 removed / 0 identity changes, `node tools/u1/check_reference_c76.mjs` 19/19 (needs the saved revision 13 in `tmp/qc-review-before-model`), `node tools/u1/find_floating_parts.mjs` 0 islands. Known check state, all recorded in the report: `check_unified_viewer` gave 11/11 and 10/11 on consecutive runs of the final build (timing-dependent steps with fixed waits); `check_flat_isolation`, `check_u1_c34` and both `tools/p03` browser checks fail identically on revision 13 (UI drift, `window.__qc` gone); the C71-C75 scope checks compare with their own baselines and fail on any later revision. Note that `check_unified_viewer` defaults to port 5324 and that these checks overwrite older evidence folders unless an output folder is passed.

**Open points:** house seaside wall X (D10) is unchanged; a bare GLB shows no crane number by design (U-38); `tools/p03/alignment.json` and `compose_comparisons.py` still point at `As-bulit drawing/` in the repo root (now `Drawings and manuals/As-bulit drawing/`). Report: [qc-reference-review](evidence/U1/qc-reference-review/REPORT.md). Nothing is committed.

**Checkpoint:** U1 remains in progress and unapproved; P04/P05 have not started.

## 11 November 2026 U1-C75 handover (superseded by the entry above)

The local QC prototype uses **CICT-J526A-STS draft v1, revision 13** (U1-C75 / D-225, implemented 9 November). The cabin door, gate and boarding platform face the elevator at landside leg B (-Z). The fixed walkway starts at the third elevator/stair landing. The boom busbar and cabin connection remain on +Z. Revision 13 retains the cabin interior from C74 and the earlier TLS and fitted-part corrections. All 410 model identities, classifications and parents are preserved.

**Review it locally:** From the repo root, run `node artifacts/prototypes/p02-ui/serve.mjs 5312` if the demo server is stopped. Open the [QC01 technical 3D view](http://127.0.0.1:5312/index.html#/eq/equipment/eq-qc-demo-01?view=3d&mode=technical&motion=off), or refresh it if already open. Compare the [elevator-side door](evidence/U1/cabin-c75/01-elevator-side-door.png) and [fixed home access route](evidence/U1/cabin-c75/02-home-access.png) captures.

**Open point:** The cabin and trolley are still displayed at outreach. The fixed walkway ends at a representative boarding point; `cabinHomeRearX` is an estimated cabin rear-face coordinate. Confirm the exact home stop and route fit against site measurements or a dimensioned drawing before treating it as as-built. The third landing elevation (47.845 m) is drawing-sourced; the walkway offsets and supports are simplified.

**Evidence and resume points:** [C75 report](evidence/U1/cabin-c75/REPORT.md) records 26/26 model checks, 11/11 binding checks, 6/6 browser checks and 151 unrelated meshes unchanged against revision 12. The generated scene uses 230/230 allowed draw calls. [Model source guide](../assets/models/source/cict-j526a-sts/README.md#current-local-model) lists source modules and reproduction commands. The scope comparison needs the local `tmp/cabin-c75-before` snapshot; preserve it if reproducing that check. C71–C75 model work remains in the local working tree.

**Checkpoint:** U1 remains in progress and unapproved; P04/P05 have not started. Continue the U1 walkthrough, resolve or retain the documented boarding-point estimate, then complete the temporary walkthrough removal and TD07–TD08 checks before seeking explicit U1 approval.

## 9 November 2026 U1-C74 cabin and opposite boom girder

D-224, local draft model revision 12. Moved the busbar and cabin connection to the opposite (+Z) girder. Rebuilt the cabin from J526A3100: corrected body/mount heights, raked glazing and rising floor window, side-door walkway, dampers, seat, twin joysticks, rear cabinets, auxiliary panel, monitors and attached lighting/switches. Editable geometry in `cabin.mjs`; all 410 keys, classifications and parents retained. 148 unrelated meshes and 17 unaffected shared-carrier instances remain identical, including TLS and ropes. Model 26/26, bindings 11/11, scope 6/6, browser 6/6 pass; reproducible GLB, 230/230 draw calls. Controls and vendor/mount details remain simplified. Report/captures: `docs/evidence/U1/cabin-c74/REPORT.md`. Refresh the local viewer for revision 12. U1 NOT APPROVED; no deployment/phase advancement.

## 9 November 2026 U1-C73 boom busbar / cabin connection

User corrected the earlier festoon identification: busbar beneath the boom, power/communication slipring connection with the cabin. The generic rear-girder loops are removed and the retained 023 hotspot now draws a supported channel and cabin-mounted braced contact assembly. Geometry is in `build.mjs`; six new placement dimensions in `params.json` are estimates. Revision 11, 410 identities unchanged, one area parent changed to trolley-runway, 153 other meshes byte-identical including the cabin, TLS and ropes. Model 26/26, bindings 11/11, scope 3/3 and browser 4/4 pass; reproducible GLB, 228/230 draw calls. Existing QC synthetic applicability does not instantiate 023 and is unchanged. Report/captures: `docs/evidence/U1/busbar-c73/REPORT.md`. U1 NOT APPROVED; no phase advancement/deployment.

## 6 November 2026 U1-C72 QC floating-part correction

D-222, local draft model revision 10. Individual trolley/headblock sheave records now own the existing physical sheaves; duplicate proxies removed. Gantry buffers and fittings mount to their assemblies, reel accessories use the reel datum, trip wires have drawing-derived brackets, and nearby sensor/clamp offsets are corrected. Optional spreader attachments retain selectable records but are absent from this displayed arrangement. `fitted-components.mjs` applies corrections after loading the generated reference list; viewer empty-mode handling supplies the correct absence notice. All 410 identities retained, with two area-parent fixes. C71 TLS/back-reach and all four rope meshes remain unchanged. All 75 targeted checks pass; GLB is reproducible, 228/230 draw calls. Small fittings and exact mounting details remain approximate. Report/captures: `docs/evidence/U1/floating-parts-c72/REPORT.md`. Protected sources, workbook and unrelated RTG work preserved. U1 NOT APPROVED; no deployment or phase advancement.

## 5 November 2026 U1-C71 back-reach TLS correction

Drawing-grounded local repair requested by the user; D-221. Revision 9 replaces the diagonal/longitudinal TLS layout with four normal-position cylinders and four sheaves in transverse pairs (J526A1000). Editable layout: `assets/models/source/cict-j526a-sts/backreach.mjs` and `params.json`; consumed by `build.mjs`, which overrides only the affected C70 proxy keys. Power-pack motor/coupling and cylinder sensors follow the corrected assembly. Hoist-rope reconnection stops at X=-54 m. All 410 keys/kinds/classifications retained; render-instance mappings change only within the back reach. 139 unrelated meshes are byte-identical and 5680 rope vertices outside the area are preserved. Mounting datum, fork/profile detail and power-pack placement remain explicitly estimated. Validation 26/26, bindings 11/11, C71 scope 6/6, C71 browser 8/8, C70 12/12, C66 14/14; 227/230 draw calls. Report and captures: `docs/evidence/U1/backreach-c71/REPORT.md`. Existing workbook/RTG edits and protected sources untouched. U1 NOT APPROVED; no phase advancement or deployment.

## 5 November 2026 U1-C70 QC tree from the component workbook

Source: `documents/QC_Component__Auto_Update_for_Dashboard_FIXED (1).xlsx` (read only). `python -I tools/u1/import_qc_components.py` reads it with the scene manifest and writes `assets/reference/qc-component-hierarchy.json` (DATA s3.4a), `assets/models/source/cict-j526a-sts/reference-components.mjs` (new located parts, consumed by `build.mjs`) and `artifacts/prototypes/p02-ui/js/qc-hierarchy.js`; then `node tools/model-generator/generate.mjs` (needs `npm ci` in tools/model-generator) and `validate.mjs`. Both steps are deterministic and rerun-safe. Prototype: `js/qc-tree.js` builds the tree model; `views-equipment.js` (tree, tick `EQ.eqUI.excelOnly`, `grp` selection, breadcrumbs, Technical tab), `qc-viewer.mjs` (group keys and workbook labels), `store.js` / `spares.js` / `panel-tabs.js` (group = area-style read filter). The J526A template gains the workbook parts (new `pp-` ids appended; model-only parts keep `mp-` ids). Open points to confirm with the user are in the JSON `openQuestions` and D-220. Check: `node tools/p02b/check_u1_c70.mjs [base] [out]`. U1 IN PROGRESS / NOT APPROVED; P04/P05 Not started.

## 5 November 2026 U1-C69 spare-part History and Spare parts condition first in Jobs

Crane view: every Spare part status card has History beside Update condition (`EQ.panelTabs.spareHistory`, data from `EQ.spares.replacementHistory`, `eq.jobs.view`). The history is laid over the model stage in a wrapper around the persistent `.unified-qc-stage` (`withSpareHistory` in `views-equipment.js`), so the viewer session is not rebuilt; its open state is in memory (`EQ.eqUI.spHistory`) and closes on Close/Escape/selection/area/camera changes. The register change-log renderer is shared with EQ Jobs (`EQ.panelTabs.spareChangeLog`). EQ Jobs: Spare parts condition is the first and default tab (`/eq/jobs/spare-parts`); a remembered `/eq/jobs/special` route maps to it (`EQ.access.jobsDefault`). Follow-up D-219: the history is a floating panel (`.sp-history`, top-right of the stage, content-sized) that stays open across Flat/3D/Technical; rows are plain (`.sp-inst`, `.sp-log`), no edge strips; compact 2 x 2 summary. The flag chips filter: crane view via `spareFilters` (in memory, same `data-status-match` + `panel-filter-change` mechanism as the special-job filters), EQ Jobs via `q.flag`. Check: `node tools/p02b/check_u1_c69.mjs [base] [out]` (17 checks). Evidence `docs/evidence/U1/spare-history-c69/REPORT.md`, D-218/D-219. U1 IN PROGRESS / NOT APPROVED; P04/P05 Not started.

## 29 October 2026 U1-C68 component data in the parameter model

The C65 component data are now reference parameters: `assets/reference/qc-component-parameters.json` (supplementary observations file of import-parameters) with a source-document register, componentReference definitions, observations carrying document / page / locator references, and groups targeting areas and part keys. `tools/p02/build_catalog.py` validates and merges it into `params.js`; the Technical tab and Admin > Specifications (new Show filter) use the same effective-value and conflict rules; `js/component-specs.js` is removed. Existing codes reused; U-02 stays open; service crane capacity 10 vs 12 t is a new resolvable conflict. Contracts: DATA s3.8 / s8, API s4.10, SOURCE_MAP s5.4; D-217. Checks all pass except `check_u1_c51.mjs`, which fails identically on HEAD (C63 storage guard in its Node harness, pre-existing; worth a separate fix). Report `docs/evidence/U1/parameter-model-c68/REPORT.md`. **U1 remains IN PROGRESS / NOT APPROVED; P04/P05 Not started.**

## 29 October 2026 U1-C67 elevator landings and access clashes

User marked the first elevator landing at landside leg B as wrong. The elevator landing was a separate platform overlapping the stair landing and hanging outboard of it; now, at all four elevator levels, the stair outer landing extends to the car-door landing line and the elevator landing continues it on the seaside as one flush platform with one outer handrail (J526A5100 note 2); the tower's seaside outer corner post is removed from the passage. Similar check: the girder end diaphragm stood 0.5 m proud across the three girder-tail stairs and is now flush with the girder top. D-216; report `docs/evidence/U1/access-c67/REPORT.md` with before/after captures. Checks: validate 26/26, bindings 11/11, unified viewer 11/11, flat isolation 19/19, C66 14/14, C63 browser 68/68. New review tool `tools/u1/capture_views.mjs`. **U1 remains IN PROGRESS / NOT APPROVED; P04/P05 Not started.**

## 29 October 2026 U1-C66 follow-up: label modes and Technical on part selection

The Labels toggle is now three modes: Key parts (default; also after Reset, whole equipment and areas), Selection (selected part with related labels) and Selected only (only the selected part; replaces "off"). Selecting a part sets Selected only and, from Overall, opens Technical so the part is shown; selecting a mechanism sets Selection; links open in the matching mode. Files: `js/qc-viewer.mjs`, `js/views-equipment.js`, `css/equipment-dashboard.css`, `index.html`. Checks: new `tools/p02b/check_u1_c66.mjs` 14/14, unified viewer 11/11 (step 05 assertion moved from the on/off toggle to the modes), flat isolation 19/19, C35 11/11, C63 browser 68/68. D-215, UX section 60, report `docs/evidence/U1/label-modes-c66/REPORT.md`. **U1 remains IN PROGRESS / NOT APPROVED; P04/P05 Not started.**

## 29 October 2026 U1-C66 selected-label highlight and rope paths

User: highlight the selected part name; adjust the rope path at the boom tip and check other areas. The selected label is now a filled selection-blue chip with white bold text and a yellow ring above other labels (equipment-dashboard.css; leader class in the P03 viewer). Rope paths in `build.mjs` are tangent runs and arc wraps everywhere; boom tip gets one hoist sheave per rope lane and raised trolley-rope sheaves, the tail one anti-snag sheave per rope (4 in total), the catenary tensioner and rope clamps are rebuilt, the machinery house gets rope openings and frame gaps, and the boom-block cross-beam / forestay brackets clear the falls and the trolley rail. D-214, UX section 59.

Checks: validate 26/26, bindings 11/11, unified viewer 11/11, flat isolation 19/19, C35 11/11, C63 browser 68/68; rope and label captures with 0 browser errors. Report `docs/evidence/U1/rope-paths-c66/REPORT.md` (includes an open observation: the estimated house floor and boom-block heights would not let the trolley pass under them; not visible in the outreach display pose). Tools: `tools/u1/capture_ropes.mjs`, `tools/u1/capture_label_c66.mjs`. **U1 remains IN PROGRESS / NOT COMPLETE / NOT APPROVED; P04/P05 Not started.**

## 29 October 2026 U1-C65 QC technical areas from the supplied drawings and manuals

The user placed QC drawings and manuals in `Drawings and manuals` and asked to update the Flat/3D view and technical parameters for the machinery house, spreader, trolley, trolley rails and "carpets", and back reach, keeping U1 open. Answers: "carpets" means both the catenary trolley system and the rail pads/clips; raise the draw-call limit to 230 (D-213).

Model draft v1 revision 7 (no binding active; 10 added, 11 changed, 0 removed, 0 identity changes): new area `container.trolley-runway` with `trolley.rail.girder`, `trolley.rail.boom`, `trolley.rail.hinge-joint`, `trolley.catenary.landside`, `trolley.catenary.waterside`, `reeving.sheave.catenary-boom-tip`, `trolley.catenary-rope.set.main`; `trolley.catenary.tensioner` at the back reach; `auxiliary.rope-reeving.machinery-house`. Measured corrections: anti-snag tail sheave 1000, trolley-rope tension sheave 830, spreader cable reel 2200 (Cavotec monospiral). Technical tab: new `js/component-specs.js` (27 groups, every row sourced) shown for an isolated area and for its parts; conflicts (U-02 270/275 kW, service crane 10/12 t) shown, not resolved.

Checks: validate 26/26, bindings 11/11, unified viewer 11/11, flat isolation 19/19, C35 11/11, C63 browser 68/68, 15 headless captures with 0 errors. Two runners write into dated evidence by default; their new outputs were copied to the C65 evidence folder and the dated files restored. Report: `docs/evidence/U1/qc-technical-c65/REPORT.md`; request: `docs/runs/Repair-U1-C65-20261029.md`; UX section 58. Direct Claude Code refinement, no delegated phase or independent R verdict. Unrelated untracked `outputs/20261029-qc01-hierarchy/` left untouched. **U1 remains IN PROGRESS / NOT COMPLETE / NOT APPROVED; P04/P05 Not started.** Next: user review of the new areas; independent R02B recheck before U1 resubmission; TD07-TD08 cleanup still required.

## 28 October 2026 U1-C64 Fleet Isolated cards

The latest explicit user request / D-212 supersedes only the C63 ban on all card blinking. The local Fleet now has a uniform 1 px boundary and a restrained whole-card background pulse for active Isolated equipment: one complete cycle every 2.5 seconds. Artwork, text, badge, opacity and geometry stay stable. Ready and retired equipment remain static. A compact Pause / Resume control in normal and TV layouts stops card motion; TV Pause also stops page rotation. Reduced motion, live preference changes and motion=off are respected; the existing one-second Fleet timer reconciles only mismatched motion controls/classes if the browser delays its media-query change event. Status values/persistence and all CMMS-removal rules are unchanged.

Runtime record: recommended Repair profile Codex gpt-6.1-sol/high or Claude claude-opus-5-5/high; client **Codex subagent eq-build-opus-high**, model **Codex-opus-5-5**, effort **high (per agent definition)**; no fallback/escalation. Requirements: U1-C64 / D-212; S02/S03/S16, AM02/AM03 with the narrow C64 override, AM05/AM06/AM10/AM11. Exact prompt: `docs/runs/Repair-U1-C64-20261028.md`.

Final browser checks: **63/63 focused + 68/68 affected C63 PASS (131/131)**, including a real full-cycle animationiteration (2.5 s), fixed animation-phase captures, all responsive layouts, live/reduced/paused/manual-state checks and suppressed-listener regression. Event-suppressed controls reconcile on the next existing one-second tick: 850 ms normal, 600 ms multi-page TV, 621 ms single-page TV in the recorded run; focus and user pause survive, and the rotation delay resets. Three JS syntax checks and git diff --check PASS; screenshots inspected. Earlier failed timing/media attempts and preview/CDP interruptions are disclosed in the report and are not counted as passing runs. Test Chrome sessions closed; preview remains running in direct tool session 96665.

Changed runtime: `artifacts/prototypes/p02-ui/css/eq-fleet.css`, `artifacts/prototypes/p02-ui/js/views-fleet.js`. Changed tools: `tools/p02b/check_u1_c64_browser.mjs` and the affected integration/motion assertion in `tools/p02b/check_u1_c63_browser.mjs`. Current records: this handover, `docs/IMPLEMENTATION_STATUS.md`, `docs/UX_SPEC.md` section 57 and `docs/MANAGEMENT_FEEDBACK.md`. Evidence, commands, acceptance matrix, earlier failed/interrupted attempts, screenshots and final check counts: `docs/evidence/U1/fleet-isolated-c64/REPORT.md` and JSONs. The parent owns D-212 completion, AGENTS/CLAUDE current notices, regression README and independent review recording.

The existing localhost 5312 listener is reused. Verification is local synthetic browser/persona simulation with software WebGL; real Portal sign-in/server authorization/SQL/IIS/production acceptance are NOT RUN. Original drawing deletions and untracked Drawings and manuals folder are pre-existing and preserved. No protected source/model/status-persistence edit, commit, push, external access or deployment. Branch `main`; starting HEAD `e3f8445a58ba1217078109007a40089178d2bc79`; pending scoped checkpoint belongs to parent.

No business question blocks this repair. Fresh independent review is pending; the builder does not issue an R verdict. **U1 remains IN PROGRESS / NOT COMPLETE / NOT APPROVED; P04/P05 Not started.** Next: fresh independent R02B recheck of C64, then the U1 walkthrough and required U1-T01 REMOVE / TD07-TD08 before any explicit U1 approval. Retain C64 during wrapper cleanup. C63 records below describe their dated snapshots.

28 October 2026 final U1-C63 result: all eight management changes implemented; 342/342 authored checks across 11 suites passed; fresh independent fallback R02B review PASS with all findings closed. All 97 formal cases reviewed; working-app acceptance NOT RUN. Evidence: `docs/evidence/U1/asset-management-c63/REPORT.md`; independent report: `docs/evidence/R02B/review-20261028-U1-C63.md`. U1 NOT APPROVED; P04/P05 Not started; TD07-TD08 cleanup pending.




## 28 October 2026 U1-C63 implementation and final review

The user confirmed implementation ("do the implementation.. carefully review all the test cases, UI and code after completion..", then "continue.."). The eight SOW V2 revision 7 changes are implemented in the local synthetic prototype. Earlier documentation-only/awaiting-confirmation entries below describe the previous snapshot and are superseded for this repair. Runtime: Asset Management display, no CMMS/daily EQ work/automatic status/card blinking, two manual statuses with browser-local persistence, three ordered crane tabs, three Jobs sections, and four Fleet KPIs; retained EQ/FAC/part/history/viewer/permissions verified in the evidence below.

All 97 formal cases are reviewed in `docs/evidence/U1/asset-management-c63/ACCEPTANCE_REVIEW.md` and its JSON. Real working-app acceptance remains NOT RUN; no P04/P05, real sign-in, SQL, IIS, deployment or external service is claimed. 671 protected source/model hashes and unrelated drawing changes are preserved. Detailed final checks/review are in `docs/evidence/U1/asset-management-c63/REPORT.md` and the current R02B review report.

Fresh independent review found a cross-tab lost-update bug and then storage-failure/baseline-time edge cases; these are repaired with shared write locks, revision/reset guards, rollback and a stable authored fixture instant. Direct regression tests were added. The designated agents reached a usage limit; the parent completed the repairs and a fresh independent fallback reviewer rechecks the final state. Actual final verdict is recorded separately; do not infer PASS from this implementation note.

**U1 remains IN PROGRESS / NOT COMPLETE / NOT APPROVED. P04/P05 remain Not started.** Temporary management wrapper is retained for this walkthrough; TD07-TD08 cleaned-app removal remains pending before explicit U1 approval. Next is the U1 walkthrough and required cleanup, followed by an explicit user checkpoint. No phase advancement or live-system change.

## 28 October 2026 U1-C63 documentation revision awaiting confirmation

SOW V2 revision 7 and prompt pack 2.3 document all eight management changes in `docs/MANAGEMENT_SCOPE_REVISION_20261028.md`: Asset Management display name; complete CMMS/daily EQ work/sync/automatic/card-blinking removal; two persistent manual statuses; Long term isolated EQ category; Spare part status first/default; Jobs without Daily work/manual status; four Fleet KPIs. Current contracts, acceptance and records are aligned. S20/S21/P07B IDs retained with revised purpose; 97 active permanent cases, new AM01-AM11 NOT RUN. Historical reviews/results do not cover revision 7.

**Documents only: prototype/application/tools/Portal unchanged by this revision. Implementation awaits the user's explicit confirmation; U1 remains IN PROGRESS / NOT COMPLETE / NOT APPROVED. P04/P05 Not started.** Then perform affected U1 Repair, manual review of old status values, relevant EQ/FAC/Flat/3D/permission checks and fresh independent review; remove temporary wrapper and verify TD07-TD08 before explicit U1 approval. Preserve unrelated user changes, original protected sources, stable identities and historical evidence.

Validation/report: `docs/evidence/U1/asset-scope-20261028/REPORT.md`. No commit/push/deployment/external access or live data change. Earlier dated entries remain historical.

Rolling handover for CICT EQ Maintenance. Each phase appends its record; the newest is first.

## 26 October 2026 - Pages artifact retry fix

After the user supplied the failed Pages run and approved "commit and push it", restored `.github/workflows/deploy-demo.yml` from the failed-run source with attempt-specific artifact names shared by upload and deployment. Run 40298900238 attempt 2 had two github-pages artifacts; packaging/upload passed and deployment selection failed. The workflow was absent from main at e62ce78. Manual-only/main-branch trigger and existing permissions/packaging remain. Proposal/local packaging verification: 13/13, 51 packaged files; applied workflow matches the reviewed proposal and whitespace check passes. Source, patch, checks and exact run/job/artifact IDs: `artifacts/ci-fixes/pages-run-40298900238/README.md`. Accompanying user-authorized commit/push; no new workflow run, publication, artifact deletion or app behavior change. U1 remains open/unapproved; no phase advancement or production acceptance implied.

## 26 October 2026 - U1-C62 compact demo banner

Removed the user-quoted long synthetic-data/persistence/sign-in/CMMS/persona sentence from the shared EQ/FAC banner. PROTOTYPE and Prototype controls remain; documentation and prototype behavior remain. Updated two existing regression assertions to accept the compact notice. Local browser 13/13 across EQ/FAC desktop/phone, controls open/close and no overflow/errors; syntax/whitespace checks pass. Evidence: `docs/evidence/U1/compact-demo-banner-c62/REPORT.md`; request `docs/runs/Repair-U1-C62-20261026.md`; D-210 / UX section 55 / MF-02. Restarted the stopped localhost 5312 server hidden for verification and left it running. Included in the accompanying local checkpoint on the user's "commit it.." instruction; no delegated phase or independent R verdict. Preserve during temporary-wrapper cleanup; U1 remains open/unapproved, P04/P05 Not started.

## 25 October 2026 - U1-C59 equipment-icon correction

The user clarified "?? no icons?" after `3aa11f3`: the expected QC/RTG/ES illustrations were missing despite the tiny label icons. Added existing equipment illustrations above type/count pairs on the total and three status cards, retaining accessible text, counts, zero values and compact layout. D-209 supersedes the C59 artwork-removal choice. Focused checks 27/27 with explicit equipment SVG assertions, desktop/phone/TV capture review and syntax/whitespace checks. Evidence: `docs/evidence/U1/fleet-equipment-icons-c59/REPORT.md`; MF-01 follow-up / UX section 54. Accompanying local correction commit; preserve through U1-T01 REMOVE. U1 remains open/unapproved; no phase advancement or live-system change.

## 25 October 2026 - U1-C59 Fleet KPI summaries and compact icons

Ready for OPS, Breakdown and Maintenance now show QC/RTG/ES counts alongside each headline; Active equipment uses the same text summary. Percentage and Unreported cards are narrower on desktop. The later user instruction "add KPI icons" supersedes removing all icons: six 14 px icons sit beside labels, replacing large bubbles/artwork/donut. Type scope, keyboard/status filtering, active-only counts and read-only TV pagination remain. Current CMMS naming, equipment business codes and temporary management/startup changes are preserved.

Verification: 27/27 focused browser checks plus 37/37 shared-fleet regressions, no browser errors; desktop, phone and TV captures inspected. Evidence: `docs/evidence/U1/fleet-summary-c59/REPORT.md`; exact request: `docs/runs/Repair-U1-C59-20261025.md`; D-208 / UX section 54 / feedback MF-01. Direct Codex U1 refinement using the previously loaded UI/UX skill; model/effort not independently recorded; no delegated phase or independent R verdict. Local synthetic evidence only.

The user authorized committing pending work. This accompanying checkpoint captures C59 runtime/tests/docs/evidence; earlier pending-C59 notes below are historical. HEAD before checkpoint is `8682da0`, including C60/C61 and local startup choices. Preserve C59 through U1-T01 REMOVE and verify the cleaned app plus accepted changes; TD07-TD08/cleaned checkpoint remain pending. **U1 remains IN PROGRESS / NOT COMPLETE / NOT APPROVED; P04/P05 Not started.**

## 25 October 2026 - U1-C61 equipment codes

Use QC01-QC14, RTG01-RTG46 and ES01-ES07 throughout the current app/docs. IDs remain unchanged, including equipment IDs embedded in existing URLs; 170 positions, 20 special jobs and CMMS mappings/daily rows retain their associations. Fixture lookup now resolves a business code through the equipment record instead of deriving an ID from its text. Synthetic provenance and unknown operating/model data remain explicit.

Evidence, checks and commit scope: `docs/evidence/U1/equipment-codes-c61/REPORT.md`. C60/C61 naming changes are committed together. The pre-existing C59 KPI changes in the shared Fleet files and its separate evidence/tool remain pending, as do the demo-startup helpers. Source authorities and dated evidence/exact past prompts stay intact; AGENTS.md records the naming override. U1 remains open/unapproved; no phase advancement or live-system work. Retain C61 through temporary-wrapper cleanup under D-204.

## 25 October 2026 - U1-C60 CMMS naming correction

The external app is **CMMS**; the host remains **zmms.lk**. Updated editable runtime labels, accessibility text, exports, CSS/data selectors, fixture keys, API/data/configuration contracts, local Admin route (`/admin/eq/cmms`), module (`js/cmms.js`), current documentation, mockups, tools and `docs/SOW_V2.md` / `.docx`. AGENTS.md and B-24/D-206 establish the naming override for older protected sources. Source documents/drawings and dated evidence/exact past prompts are retained. Existing C59 fleet changes remain in place.

Evidence and actual checks: `docs/evidence/U1/cmms-name-c60/REPORT.md`. Direct user-requested naming refinement by the Codex primary agent, without a phase run or independent review verdict. Local synthetic verification only; no live CMMS access, real authentication, database, Portal source edit or deployment. Changes remain uncommitted. U1 is open/unapproved, P04/P05 Not started. Retain C60 through temporary-wrapper cleanup; review the initial app plus accepted U1 changes per D-204.

## 24 October 2026 - U1-T01 BUILD complete

**BUILD complete only:** fresh `http://127.0.0.1:5312/` -> existing Portal login design -> four-card launcher -> unchanged EQ/FAC app. Blank/any input proceeds without reading/checking/sending/storing values. UMMS/PayPrep/Safety are inert placeholders. Existing EQ Team / EQ Fleet fresh default, permitted last-route behaviour, persona controls and explicit EQ/FAC/P03 links remain. No Portal administration/account/integration feature added.

Runtime record: recommended P02/P02B Repair profile Codex gpt-6.1-sol/high or Claude Code claude-opus-5-5/high; client **Codex subagent eq-build-opus-high**; model **Codex-opus-5-5**; effort **high (per agent definition)**, not independently inspected; no fallback/escalation. IDs: TEMP01-TEMP06, TD01-TD08, B-22/B-23, D-203/D-204/D-205. Exact prompt: `docs/runs/U1-T01-BUILD-20261024.md`.

Actual checks: TD01-TD06 62/62; shared viewer 11/11; FAC charts/proof/TV 34/34; R02B boundary/KPI 10/10; fleet-job rules 41/41; JavaScript syntax/whitespace pass. No browser errors or nonlocal page traffic. Inspected 1920/1366/375 login/source/launcher captures, dark login and entered EQ/FAC captures. The Portal reference renders exact source JSX using safe fixed local fixtures and original CSS/assets, without AuthProvider/effects/API/backend execution. This is local synthetic browser/software-WebGL and source-appearance evidence; real authentication/database/live CMMS/target environment/IIS/deployment/production acceptance and independent R review are NOT RUN.

Changed files: P02 `serve.mjs` (root mapping/JPEG MIME only); six additions under `temp-management/` (`index.html`, `walkthrough.js`, `walkthrough.css`, `portal-source.css`, `assets/cict-logo.png`, `assets/cict-umms-background.jpg`); `tools/u1/check_temp_management.mjs`; current status/decision/handover, prototype README, exact run record and `docs/evidence/U1/temp-management-walkthrough/`. Full commands, acceptance matrix, file/hash/patch accounting and earlier harness limitations: `REPORT.md`, `BASELINE.json`, `TOUCHED_FILES.json`, `source-state.json`, `patches/`. All 49 other non-document P02/P03 runtime files match initial Git content, with CRLF-only differences classified separately. No accepted EQ/FAC runtime change added by BUILD. Source documents/drawings/Portal unchanged.

Git: `main`, builder starting/current HEAD `8303f8b8a55f41983bdcc77363ddbf13d2892383`; uncommitted for orchestrator. Pending authorized SOW/prompt-pack/project-record revisions preserved. Portal clean at `47f7bd9d8296fda56114d8239e10ae9ad7850460`. Workspace prototype listener restarted to load routing and left on 127.0.0.1:5312; temporary reference listener closed.

No business question blocks BUILD. **U1 remains IN PROGRESS / NOT COMPLETE / NOT APPROVED; P04/P05 Not started; TD07-TD08 NOT RUN.** Next: management walkthrough/accepted EQ/FAC refinements, then **U1-T01 REMOVE** and cleaned-app verification before explicit U1 approval. Keep accepted mixed-file changes/shared assets and all docs/evidence; record the cleaned commit/tree. Current reverse-patch dry-run passes 8/8 but is not removal or approval. Log feedback in `docs/MANAGEMENT_FEEDBACK.md`; Portal feedback stays deferred to P05.

## 24 October 2026 - management feedback and selective demo cleanup

SOW V2 revision 6 / prompt pack 2.2 clarify the user's follow-up. Record EQ/FAC management feedback in `docs/MANAGEMENT_FEEDBACK.md`; implement accepted requests as normal U1 refinements, update affected requirements/contracts and retain them after cleanup. Record login/Portal feedback for P05 actual integration/relevant later phases. D-204 / B-23 supersede the strict initial-commit restoration interpretation in the historical entry below.

Before U1 approval, remove only temporary wrapper edits and preserve accepted EQ/FAC refinements, including changes in shared files. Compare against the initial app plus accepted U1 changes, record the exact cleaned app commit/tree and verify direct entry plus request acceptance criteria. Documentation-only clarification: no specific management request implemented, temporary BUILD not started, TD01-TD08 NOT RUN, U1 unapproved. Evidence: `docs/evidence/U1/management-feedback-scope-20261024/REPORT.md`.

## 24 October 2026 - U1-T01 temporary management walkthrough scope revision (historical; baseline interpretation clarified above)

The user requested a documentation change for a temporary management journey: root port 5312 -> the existing ENG Portal login appearance (blank/arbitrary input always accepted) -> matching launcher with three existing app placeholders plus EQ & FAC Maintenance -> unchanged app default. No Portal administration/users/password/role features or real external app/auth links. Portal source remains read-only.

SOW V2 revision 5 and prompt pack 2.1 record this in section 2A and `TEMP_MANAGEMENT_WALKTHROUGH.md`, including TEMP01-TEMP06, eight separate TD01-TD08 checks, a manifest-based build/removal procedure and bounded task prompts. Current app baseline is `8303f8b8a55f41983bdcc77363ddbf13d2892383` through U1-C58. Before U1 approval, remove the entire temporary runtime layer and prove restored baseline/direct entry with TD07-TD08; keep docs/evidence history and unrelated work. Permanent V2 scope and P05 integration remain required.

Current outcome: requirements documented; BUILD not started; TD01-TD08 NOT RUN. Runtime source is unchanged. Documentation consistency/package and Word verification evidence: `docs/evidence/U1/temp-management-scope-20261024/REPORT.md`. The next implementation task, when requested, is U1-T01 BUILD from the specification; removal remains mandatory before any U1 approval. U1 IN PROGRESS / NOT APPROVED; P04/P05 Not started. Direct Codex document work; no phase execution or independent R verdict.

## 24 October 2026 - user-requested Git checkpoint through U1-C58

The user requested: "commit all the the changes up to now...." The accompanying checkpoint commit captures all pending project changes: EQ/FAC UI refinements and evidence, the 67-unit fleet, three-card FAC dashboard/completion trend, enlarged proof preview, updated contracts/project records, verification scripts and the RTG handover correction. Earlier entries describing these changes as uncommitted are historical pre-checkpoint snapshots. The two automatic attachment-cache images exactly duplicate archived evidence references; `.codex-remote-attachments/` is now ignored, and the originals remain on disk. Existing evidence server logs are retained because the C43 report references them.

Pre-commit review: all 11 changed/new JavaScript scripts pass syntax checks; targeted secret-pattern scan found no candidates across 59 pending text files; RTG GLB size/hash matches its corrected handover. Prior local browser/model evidence remains under the individual U1 entries. No new application change or phase approval is introduced by this Git checkpoint. U1 remains open/unapproved; P04 Not started.

## 24 October 2026 - U1-C58 larger proof preview within the same card

Enlarged the desktop/TV proof image to fill the existing figure height, with a responsive image column and complete-image containment. At 1920 normal, visible photo grows from 96x60 to about 176x110 (3.37 times the area); card remains 152 px, main feed 392 px. TV keeps 144/128 px cards, and phone dimensions/44 px controls remain as before. Controls/count and caption stay beside the image; no crop, distortion or added card height. Runtime: P02 `css/fac-dashboard.css` only, preserving earlier pending edits.

Twenty local browser checks pass across 1920/1366 normal/TV and 375 phone, including every photo caption, carousel navigation, unchanged card/row/feed heights, button sizing, no clipping/overflow or browser errors. Desktop/1366 TV screenshots reviewed; whitespace check passes. Evidence: `docs/evidence/U1/proof-preview-c58/REPORT.md`; request: `docs/runs/Repair-U1-C58-20261024.md`; D-202 / UX section 52. Direct Codex U1 refinement using the previously loaded UI/UX skill; actual model/effort not independently recorded. Local/uncommitted; no delegated phase/independent R verdict. U1 remains open/unapproved; P04 Not started.

## 24 October 2026 - U1-C57 responsive charts and approved third card

User requested a larger due-load chart without increasing its card, then selected the recommended Completion trend third card. The row is now Latest proof / Completion trend / Due in the next 8 weeks, three columns on desktop/TV and stacked below 1200 px outside TV (phones also stack in TV). Normal desktop remains 152 px high, with main feed viewports still 392 px at 1920x1080. TV remains 144/128 px at 1920/1366; phone charts are 120 px, below the prior 122.64 px due card. Due bars occupy over 90% of measured plot width, with pixel-sized undistorted labels and resize redraws. No restored footnote or title clutter.

The new trend counts completed scheduled-job cycles in the three prior Monday-Sunday weeks plus this week to date; routine Daily/Weekly checks are excluded. Aggregates honor dashboard population filters/search/Show, keep historical completions from later deactivated jobs and ignore lane-only KPI focus, consistent with the on-time metric. Empty weeks are explicit zeros. The renderer uses only aggregate dates/counts; no private history fields are added to its read model. Contracts extended for later application work.

Verification: 34/34 focused model/browser checks plus 10/10 R02B regressions; no browser errors. Checked independent cycle totals, date boundaries, future/period exclusion, hidden/deactivated work, populated filters, empty search, feature denial, chart fill/label fit/no distortion, unchanged card/feed heights, phone/TV fit/resize and all photo captions in both TV sizes. Desktop, TV and scrolled phone captures inspected; syntax/whitespace pass. Runtime: P02 `js/fac.js`, `js/views-fac.js`, `css/fac-dashboard.css`; test `tools/p02b/check_u1_c57.mjs`; DATA section 18.4/API section 4.25, README and project records updated. Evidence: `docs/evidence/U1/fac-charts-c57/REPORT.md`; exact request/choice: `docs/runs/Repair-U1-C57-20261024.md`; D-201 / UX section 51. Existing pending edits preserved. Direct Codex U1 refinement using the previously loaded UI/UX skill; actual model/effort not independently recorded, no delegated phase/independent R verdict. Local/uncommitted only. U1 remains open/unapproved; P04 Not started.

## 24 October 2026 - U1-C56 compact FAC proof and due-load cards

Removed the marked due-load footnote. Latest proof now puts Previous/Pause/Next and the photo count to the right of the photo, above its caption. Desktop controls are 28 px; phone/coarse-pointer controls retain 44 px touch targets. Compacted the bottom cards and transferred 56 px to each main feed at 1920x1080 (feed viewport 336 -> 392 px, bottom row 208 -> 152 px). TV footer heights are 144/128 px at 1920/1366, with the reclaimed height available to the feeds. The chart's eight-week data/filter rules, all 114 jobs, caption/link/image semantics and carousel actions remain.

Runtime: P02 `js/views-fac.js`, `css/fac-dashboard.css`, preserving prior pending changes. Eighteen local browser checks pass across desktop/phone/landscape/TV, including every photo caption, Previous/Next/Pause/Resume and keyboard activation; no overflow/card clipping or browser errors. Desktop, TV and scrolled phone-proof captures reviewed; syntax/whitespace pass. Evidence: `docs/evidence/U1/fac-bottom-c56/REPORT.md`; exact request: `docs/runs/Repair-U1-C56-20261024.md`; D-200 / UX section 50. Direct Codex U1 refinement using the previously loaded UI/UX skill; actual model/effort not independently recorded. Local/uncommitted, no delegated phase or independent R verdict. U1 open/unapproved; P04 Not started.

## 24 October 2026 - U1-C55 compact FAC dashboard header

Removed the screenshot-marked visible FAC Dashboard title and Prototype, synthetic progress badge. Keep an accessible screen-reader h1, the refresh timestamp and all dashboard tools. Reduced normal top padding to 8 px and removed timestamp margins; desktop KPIs start 15.47 px higher. Runtime: P02 `js/views-fac.js`, `css/fac-dashboard.css`; prior pending edits preserved. Eleven local browser checks pass across 1920/1366 desktop, 375 phone, 812 landscape and both TV sizes; filter/Pause/Refresh and all 114 FAC jobs retained, no horizontal overflow/browser errors. Desktop/phone captures inspected; syntax and whitespace checks pass. Evidence: `docs/evidence/U1/fac-heading-c55/REPORT.md`; request: `docs/runs/Repair-U1-C55-20261024.md`; D-199 / UX section 49. Direct Codex refinement using the UI/UX skill, actual model/effort not independently recorded; no delegated phase or R verdict. Changes remain local/uncommitted; U1 open/unapproved, P04 Not started.

## 24 October 2026 - U1-C54 complete EQ fleet quantities

Reviewed the prompt-pack README/approved requirements/Master control and current project records. The user confirmed 14 QCs, 46 RTGs and 7 ES units (67 total). The prototype now builds this full active population in one register, feeding the Fleet dashboard/cards/table/TV, Admin equipment, EQ status, all EQ Jobs equipment filters, job creation/shared type scopes/exports and CMMS mapping choices. Codes remain explicitly synthetic. Added members start Unreported/unassigned with no invented models, positions, commissioning dates, history or mappings. Existing equipment/position/job identities remain. The former retired RTG07 example is active/Unreported, with retirement retained as an isolated test scenario. Spare-part registration still requires confirmed positions; quantities do not cap later additions.

Verification: 37/37 focused model/browser checks; existing shared-fleet-job rules 41/41 and browser regression 20/20; R02B regression 10/10; no browser errors. Reviewed full desktop Fleet, 1366/1920 TV and phone screenshots. TV pages cover every member without page scrolling. JavaScript syntax and whitespace checks pass. Runtime change: `artifacts/prototypes/p02-ui/js/fixtures.js`; focused check: `tools/p02b/check_u1_c54.mjs`; existing tests adjusted for the 14-QC total and explicit retired scenario. Updated README, DATA_CONTRACT section 12, UX section 48, decisions B-21/D-198 and partially resolved U-07 (counts confirmed; real codes/models/conditions remain unknown). Exact request: `docs/runs/Repair-U1-C54-20261024.md`; detailed evidence and file list: `docs/evidence/U1/fleet-size-c54/REPORT.md`.

Direct Codex U1 refinement; no delegated phase or independent R verdict, runtime model/effort not independently recorded. Branch `main`, starting HEAD `7f7b40e`; this request's changes are uncommitted. Existing pending EQ/FAC/RTG edits are preserved. Local synthetic in-memory/browser verification only; production authentication/database/live CMMS/deployment acceptance NOT RUN. U1 remains IN PROGRESS, NOT COMPLETE / NOT APPROVED; P04 Not started. Next: continue U1 walkthrough/refinements and use B-21 as the fleet quantity baseline in later phases.

## 24 October 2026 - U1-C53 fleet toolbar cleanup

Removed the Breakdown/Maintenance cards-blink legend and moved Refresh to the right action group before Pause blinking/TV mode. Error-state Refresh is also right-aligned; existing animation/Pause, freshness, retry and TV behavior remain. Desktop and phone screenshots reviewed; 9/9 focused browser checks, syntax and staged whitespace pass. Runtime: P02 `js/views-fleet.js`, `css/eq-fleet.css`. D-197 / UX section 47; evidence: `docs/evidence/U1/fleet-toolbar-c53/REPORT.md`. Unrelated edits preserved. Local synthetic prototype only, no deployment or independent R verdict. U1 remains open/unapproved; P04 Not started.

## 24 October 2026 - U1-C52 approved equipment workspace styling

Implemented the reviewed dashboard-style mockup: warm-neutral cards/tree, one compact equipment summary, modes/area above the crane and camera/display tools below, six key Overall labels with complete Technical labels retained. Consolidated information tabs/search/status filters and neutral title-first cards replace repeated headings, job-number rows and coloured borders. Kind/target, status/dates, matching positions, number search/accessibility and scoped actions remain. Cancelled links to the existing authorized Jobs list, preserving the current-state DTO boundary. Phone drawers and RTG summary cards receive matching treatment. The related earlier panel-search and Fleet/breadcrumb changes are included; unrelated existing FAC/Jobs/RTG edits remain outside this commit.

Verified 30/30 focused browser checks on both working and isolated staged previews, 11/11 shared viewer checks, 41/41 fleet-job model checks, 20/20 fleet-job browser checks, 10/10 R02B regressions and 2/2 final RTG style checks. Reviewed desktop Flat/3D, 1366 px, Technical and phone/RTG screenshots; syntax, whitespace and preservation checks pass. Evidence: `docs/evidence/U1/equipment-style-c52/REPORT.md`; request/approval: `docs/runs/Repair-U1-C52-20261024.md`; D-196 / UX section 46. Runtime: P02 `css/equipment-dashboard.css`, `index.html`, `js/panel-tabs.js`, `js/views-equipment.js`, `js/qc-viewer.mjs`. Direct Codex adjustment with UI review, no delegated phase or independent R verdict; actual runtime model/effort not independently recorded. Local synthetic in-memory/software-WebGL verification only, with no production changes. User approval covers this layout, not the overall checkpoint. U1 remains IN PROGRESS, NOT COMPLETE / NOT APPROVED; P04 Not started.

## 24 October 2026 - U1-C51 Project and fleet-wide special jobs

Added Project Kind, EQ type -> filtered Equipment/All equipment, and a single shared type-scoped job. User confirmed shared progress/completion and automatic inclusion of later equipment. Jobs/search/filter/export show one entry; every current active member page displays the same special job, including when equipment is added after completion. Scope is immutable. Project allows optional replacement lines; fleet replacement positions retain real equipment identity and atomic installation/register writes. Current-state DTOs stay detached and exclude progress/history notes; creator/role rules and operational status independence remain. API/data contracts record the changed scope and future FK requirements. Runtime: P02 `store.js`, `dialogs.js`, `views-jobs.js`, `views-eqjobs.js`, `panel-tabs.js`, `cmms.js`.

Verification: 41/41 new model checks; 20/20 browser checks on both working and isolated HEAD-plus-staged previews; prior progress 49/49 model + 23/23 browser; R02B 10/10; contracts 9/9 + 15/15; final runs have no browser errors. Inspected desktop/phone form, shared card and equipment panel screenshots; syntax and staged whitespace pass. Evidence: `docs/evidence/U1/fleet-jobs-c51/REPORT.md`; request/answers: `docs/runs/Repair-U1-C51-20261024.md`; D-195 / UX section 45. Isolated preview's initial missing model-resource 404 was resolved by supplying unchanged model assets. Earlier uncommitted UI/RTG edits remain excluded. Direct Codex adjustment, no delegated phase/independent R verdict; actual runtime model/effort not independently recorded. Local synthetic in-memory prototype only; no production persistence, authentication, uploads, live CMMS, deployment, IIS or SQL changes. U1 remains IN PROGRESS, NOT COMPLETE / NOT APPROVED; P04 Not started.

## 24 October 2026 - U1-C50 EQ special-job progress

Added Update progress with required overall percentage, work date and note, plus card/detail summaries and green 100% bars. Selecting 100% uses the same dialog for the existing completion requirements and atomic replacement/register updates. Removed the separate Open action; job titles still open details. Recorded progress retains previous values and dated notes in history/audit, supports version conflicts and job-scoped retries, checks live EQ work permission, keeps equipment status independent and excludes private progress fields from CurrentSpecial projections. Reopened replacements reuse committed lines without duplicate installations. Existing Current work stays Not updated until explicitly estimated.

Verification: rule checks 49/49; browser checks 23/23 on the working preview and 23/23 on isolated HEAD-plus-staged runtime; R02B regression 10/10; no browser errors. Desktop/phone forms and cards inspected; syntax and staged whitespace pass. Runtime: P02 `js/store.js`, `js/dialogs.js`, `js/views-jobs.js`, `css/v2.css`; API/data contracts extended. Evidence: `docs/evidence/U1/job-progress-c50/REPORT.md`; request/percentage confirmation: `docs/runs/Repair-U1-C50-20261024.md`; D-194 / UX section 44. Earlier uncommitted UI/RTG edits are excluded. Direct Codex U1 adjustment, no delegated phase/independent R verdict; actual runtime model/effort not independently recorded. Local synthetic prototype only, with no production persistence or uploads. U1 remains IN PROGRESS, NOT COMPLETE / NOT APPROVED; P04 Not started.

## 24 October 2026 - U1-C49 EQ card title in first row

Moved the linked EQ job title into the first header row beside badges and Show, using bounded wrapping for long text and badges. Runtime: P02 `js/views-jobs.js` and scoped rules in `css/v2.css`. Checked all 19 card headers for placement/alignment, retained Show, exact link navigation, Board/Tabs and 375 px phone fit; no browser errors. The example card is 22.84 px shorter; 18 cards became shorter and one differs by less than 1 px due to wrapping. Desktop capture inspected; syntax and staged whitespace pass. Evidence: `docs/evidence/U1/job-heading-c49/REPORT.md`; request: `docs/runs/Repair-U1-C49-20261024.md`; D-193 / UX section 43. Earlier uncommitted changes are excluded. Direct Codex U1 adjustment, no delegated phase/independent R verdict; actual runtime model/effort not independently recorded. Local synthetic verification only. U1 remains IN PROGRESS, NOT COMPLETE / NOT APPROVED; P04 Not started.

## 24 October 2026 - U1-C48 EQ card title links

Removed the separate EQ card number link and visible cancellation-unavailable note. Job titles now open the same job details route; numbers stay searchable and visible in the record. Cancellation remains restricted, with the reason in the button tooltip and screen-reader description. Runtime: P02 `js/views-jobs.js` only. Checked all 19 cards, keyboard Enter, exact detail identity, number search, blocked cancellation without mutation, Board/Tabs, phone fit and Management read-only links; no browser errors. Screenshot inspected; syntax and staged whitespace pass. Evidence: `docs/evidence/U1/job-links-c48/REPORT.md`; request: `docs/runs/Repair-U1-C48-20261024.md`; D-192 / UX section 42. Earlier uncommitted edits are excluded. Direct Codex U1 adjustment, no delegated phase/independent R verdict; actual runtime model/effort not independently recorded. Local synthetic verification only. U1 remains IN PROGRESS, NOT COMPLETE / NOT APPROVED; P04 Not started.

## 24 October 2026 - U1-C47 spare-register buttons

History and Update now stay side by side in each spare-register Actions cell. Two scoped CSS rules in P02 `css/v2.css` prevent wrapping/shrinking; the existing table keeps horizontal scrolling on phones. Checked all 22 desktop rows, History expansion, Update dialog opening, phone alignment/scroll and Management History-only permissions; no browser errors. Screenshot inspected and staged whitespace passes. Evidence: `docs/evidence/U1/spare-actions-c47/REPORT.md`; request: `docs/runs/Repair-U1-C47-20261024.md`; D-191 / UX section 41. Direct Codex U1 adjustment; no delegated phase/independent R verdict, runtime model/effort not independently recorded. Earlier uncommitted edits are preserved. Local synthetic verification only; U1 remains IN PROGRESS, NOT COMPLETE / NOT APPROVED; P04 Not started.

## 24 October 2026 - U1-C46 clear interface guidance

Replaced dense fixed explanations with short sentences and labelled points across EQ/FAC pages, dialogs and Admin. The EQ status guide separates CMMS rules, manual correction timing and unlinked equipment. Similar cleanup covers spare estimates/registration, FAC hints, cancellation/completion notices, catalogue/position/specification rules, access, imports and CMMS settings. Original job/technical descriptions and important constraints remain; command handlers, data and permissions are unchanged. Ten runtime modules are listed in `docs/evidence/U1/status-copy-c46/copy-changes.json`.

Checks: 39/39 browser smoke checks on the working preview and 39/39 on an isolated HEAD-plus-staged-runtime copy; existing R02B regression 10/10; final Access labels 4/4 with 12 feature entries retained. Desktop/phone screenshots inspected, JavaScript syntax and staged whitespace checks pass. Evidence: `docs/evidence/U1/status-copy-c46/REPORT.md`; exact requests: `docs/runs/Repair-U1-C46-20261024.md`; D-190 / UX section 40. Earlier uncommitted U1/RTG work is preserved outside this commit. Direct Codex adjustment, no delegated phase or independent R verdict; actual runtime model/effort not independently recorded. Local synthetic verification only. U1 remains IN PROGRESS, NOT COMPLETE / NOT APPROVED; P04 Not started. Next: continue U1 review/refinements.

## 24 October 2026 - U1-C45 completed FAC progress

Completed FAC Dashboard bars and quantity/percentage text now match the existing green completion pills; partial progress stays yellow. A positive target must be reached for completion styling. Scoped CSS preserves FAC Jobs appearance. Files: P02 `js/views-fac.js` and `css/fac-dashboard-controls.css`. Local synthetic browser checks: 14 complete rows match green, 7 partial rows stay yellow, zero-target guard, phone colours and no browser errors; syntax and whitespace pass. Evidence: `docs/evidence/U1/fac-completed-c45/REPORT.md`; request: `docs/runs/Repair-U1-C45-20261024.md`; D-189 / UX section 39. Direct Codex refinement, no delegated phase/independent R verdict; runtime model/effort not independently recorded. Earlier uncommitted edits are preserved. U1 remains IN PROGRESS, NOT COMPLETE / NOT APPROVED; P04 Not started.

## 24 October 2026 - U1-C44 FAC dashboard controls

Follow-up: removed the wildcard syntax hint below Search jobs at the user's request. Browser check confirms the hint/reference are absent and `fire*pump` still returns the two matching jobs, with no browser errors.

Filters collapse behind a labelled toolbar icon by default, with an active count, retained criteria and Escape/focus handling. Added case-insensitive wildcard search (`*` any text, `?` one character) across job text/number/PIC and metadata, shared by dashboard figures, on-time cycles, lanes, ticker/proof/due load and the existing export. Each discipline lane now supports independent wheel scrolling while hovered or paused; page boundaries, static native scrolling, reduced-motion pages, TV, phone and automatic resume are retained.

Verification: 26/26 local browser checks, 10/10 existing R02B regression checks, syntax/whitespace checks and inspected desktop/search/TV/phone captures. Evidence: `docs/evidence/U1/fac-controls-c44/REPORT.md`. Exact request: `docs/runs/Repair-U1-C44-20261024.md`. Runtime: P02 `js/views-fac.js`, `js/fac.js`, `js/util.js`, `index.html`, new `css/fac-dashboard-controls.css`; test: `tools/p02b/check_u1_c44.mjs`. D-187/D-188, UX section 38. Only this request's changes are staged; pre-existing C38-C43 and RTG edits are preserved. Direct Codex refinement, no delegated phase or independent review verdict; actual runtime model/effort not independently recorded. Local synthetic prototype verification only. **U1 remains IN PROGRESS / CHANGES REQUESTED, NOT COMPLETE and NOT APPROVED; P04 remains Not started.** Next: continue U1 review/refinements.

## 24 October 2026 - U1-C43 single-row EQ/FAC card actions

Both Jobs card action rows stay on one line with compact spacing and 32 px desktop buttons. Phones keep 44 px targets; FAC uses text-only action labels there, and EQ uses accessible icons for Open/Edit/Cancel plus concise Start/Pending/Complete labels. Full detail-page labels and existing handlers/permissions remain. The FAC progress form is explicitly named Update progress again, matching the accepted reference; Quick edit remains for permitted job-detail edits. Show and neutral card styling remain.

Verified 33 FAC and 19 EQ rows on desktop and phone: one line, no row overflow at 375 px, and 44 px minimum phone targets. Verified the progress and EQ edit dialogs and restored a Show toggle. At 320 px, long EQ action rows pan locally without page overflow. Syntax and whitespace checks pass. The stopped local preview server was restarted on the same localhost port; the working preview is retained in a fresh browser tab. Evidence: `docs/evidence/U1/job-actions-c43/REPORT.md`; exact request: `docs/runs/Repair-U1-C43-20261024.md`. Prior edits are preserved. **U1 remains IN PROGRESS / CHANGES REQUESTED, NOT COMPLETE and NOT APPROVED; P04 is Not started.** No delegated phase or independent R review; runtime model/effort not independently recorded.

## 24 October 2026 - U1-C41/C42 compact Jobs and direct card edits

Removed visible EQ/FAC Jobs intro blocks and repeated section descriptions. EQ Export/Add now share the secondary filter bar; FAC view/count/export/add share a compact toolbar below its filters. Show is an editable, labelled checkbox on writer cards and the FAC list, with keyboard/hover details. Direct job links retain a compact header control; old explanatory blocks in Details are removed. Read-only roles retain Show: On/Off text. FAC cards now have equal neutral borders with no coloured stripe. Quick edit opens existing forms directly from FAC cards/list, using progress fields for FAC work and job details where existing edit permissions allow. EQ card Edit remains.

Verified EQ visibility events/current-state exclusion and restoration, FAC figures 114 to 113 and overdue 7 to 6 when hiding one job, retained searchable Jobs/timeline records, Management read-only controls, board/tabs/list layouts, phone fit/44 px targets, focus help, FAC Team quick-edit saving without navigation, and Admin saved remarks on reopening. Synthetic test edits were discarded by reloading fixtures. JavaScript syntax checks for all three changed Jobs modules and git diff --check pass. Evidence: `docs/evidence/U1/jobs-cleanup-c41/REPORT.md` and `docs/evidence/U1/jobs-cleanup-c42/REPORT.md`; exact requests in the corresponding `docs/runs/Repair-U1-C41-20261024.md` and `Repair-U1-C42-20261024.md`.

Runtime changes: `js/views-jobs.js`, `js/views-eqjobs.js`, `js/views-facjobs.js`, new `css/jobs.css` and versioned includes in `index.html` under the P02 prototype. Prior C38-C40 changes and unrelated RTG edits are preserved. Local synthetic prototype verification only; no delegated phase or independent review, runtime model/effort not independently recorded. **U1 remains IN PROGRESS / CHANGES REQUESTED, NOT COMPLETE and NOT APPROVED; P04 is Not started.**

## 24 October 2026 - U1-C40 move Fleet into the equipment summary

Removed the repeated equipment-name breadcrumb below the top card. Fleet is now the first button-styled link in the summary actions, immediately before Correct status and Add special job. At whole-equipment scope the desktop breadcrumb row disappears; the viewer starts 6.4 px below the card. Selected mechanism/part/area breadcrumbs remain, rooted at the concise Whole equipment link. Phone Mechanisms/Details controls stay available, and Fleet has the same 32 px desktop / 44 px phone sizing as adjacent actions.

Checked Flat/3D placement, Fleet navigation, selected-mechanism breadcrumb and return to whole equipment, and phone fit/controls. Evidence: `docs/evidence/U1/header-nav-c40/REPORT.md`; exact request: `docs/runs/Repair-U1-C40-20261024.md`. This is local synthetic prototype verification. Prior FAC/search work and unrelated RTG edits remain preserved. **U1 remains IN PROGRESS / CHANGES REQUESTED, NOT COMPLETE and NOT APPROVED; P04 is Not started.** No delegated phase or independent R verdict; runtime model/effort not independently recorded.

## 24 October 2026 - U1-C39 compact search below the four tabs

Added one compact search row beneath Maintenance, Projects/Special, Technical and Spare parts. It filters the already rendered records for the current equipment/selection, with a match count, clear button and Escape-to-clear. Each tab/selection keeps its own in-memory query across camera changes and rerenders. Filtering updates the panel in place; the crane viewer is not rebuilt. Desktop height is 32 px; phone fields/buttons are 44 px. Scope badges, status context and existing actions remain available.

Focused local browser verification covered all four tabs, case-insensitive multiword matching, no matches, clearing, per-tab memory, Flat/3D, physical-area/part selection, source-conflict qualifications, asynchronous loading and Management read-only behavior. Screenshots and actual observations: `docs/evidence/U1/panel-search-c39/REPORT.md`. Runtime: `js/panel-tabs.js`, `js/views-equipment.js`, `css/app.css` under the P02 prototype. The preceding FAC restyle and unrelated RTG work remain preserved.

**U1 remains IN PROGRESS / CHANGES REQUESTED, NOT COMPLETE and NOT APPROVED; P04 is Not started.** Direct Codex refinement, runtime model/effort not independently recorded; no delegated phase or independent R verdict. Exact request: `docs/runs/Repair-U1-C39-20261024.md`. Next: continue the U1 walkthrough/refinements.

## 24 October 2026 - U1-C38 FAC Dashboard restyle

**U1 remains IN PROGRESS / CHANGES REQUESTED, NOT COMPLETE and NOT APPROVED; P04 is Not started.** User explicitly requested FAC styling now, superseding the earlier note to await EQ review. Runtime model/effort not independently recorded; no delegation or independent R review. C37 was committed separately as `9c4ea49` during this work and is preserved.

Reviewed EQ Fleet against the supplied fleet-management image. FAC now uses the same warm neutral/white-card language with black figures, yellow progress/TV accents, simple discipline headings and individual job cards. Figures move above filters; long job names have more room. Existing KPI/filter handlers, all 114 reference jobs, moving lists/ticker, photo controls, refresh and static/phone/reduced-motion alternatives remain. TV fits 1920x1080 and 1366x768 without page scrolling. Styles are dashboard-scoped; FAC Jobs, EQ Fleet and shared navigation retain their own styles.

Local browser checks and screenshots: `docs/evidence/U1/fac-dashboard-c38/REPORT.md`. JavaScript syntax and whitespace checks pass. This is a synthetic prototype, with no production/application acceptance or independent review verdict. Evidence includes the user reference, normal desktop, TV and phone captures. Runtime files: `artifacts/prototypes/p02-ui/css/fac-dashboard.css`, `index.html`, `js/app.js`, `js/views-fac.js`. Exact request: `docs/runs/Repair-U1-C38-20261024.md`. Next: continue the U1 walkthrough/refinements.

## 24 October 2026 - U1-C37 crane-panel text cleanup

**U1 remains IN PROGRESS / CHANGES REQUESTED, NOT COMPLETE and NOT APPROVED; P04 is Not started.** Baseline `8799b6b` on `main`; active Codex desktop agent, actual model/effort not independently recorded. No delegation or independent R review. Exact request and annotated reference: `docs/runs/Repair-U1-C37-20261024.md`, `docs/evidence/U1/panel-cleanup-c37/reference.jpg`.

Removed the screenshot's automatic-status source/cause paragraph and repeated tutorials/introductions across Maintenance, Projects/Special, Spare parts and Technical. Panels retain real job/part/specification data, actions, scope counts, source/freshness, manual reasons, stale indicators and unresolved source conflicts. Supplemental qualifications use compact labels/tooltips; 63 m remains explicitly total lift height, not overall crane height. Underlying status causes/history remain available in EQ Jobs. No store, API, permission, model, camera or persistence change.

Runtime files: `artifacts/prototypes/p02-ui/js/panel-tabs.js`, `artifacts/prototypes/p02-ui/js/views-equipment.js`. Existing checks updated only for superseded prose, preserving actual list/field comparisons: `tools/p02b/check_p02b.mjs`, `tools/p02b/check_u1_c34.mjs`. Fresh local Chrome 155 evidence: panel 9/9, areas 21/21, spare-update 11/11, focused visual/data checks 10/10; desktop and phone captures inspected. Report, commands and initial smoke-assertion corrections: `docs/evidence/U1/panel-cleanup-c37/REPORT.md`. This is synthetic prototype verification; formal application acceptance remains NOT RUN.

Current U1 records, UX section 31 and prototype README updated. Source authorities and Portal are untouched. Pre-existing FAC edits (`index.html`, `js/app.js`, `js/views-fac.js`, `css/fac-dashboard.css`), the RTG handover and remote-attachment folder are excluded from this commit. Next: continue U1 walkthrough/refinements; explicit user approval is still required before P04.

## 24 October 2026 - U1-C36 compact equipment summary

**U1 remains IN PROGRESS / CHANGES REQUESTED, NOT COMPLETE and NOT APPROVED; P04 is Not started.** Baseline `efd1c6d` on `main`; active Codex agent, no delegated/independent R review, runtime model/effort not independently recorded. Exact request: `docs/runs/Repair-U1-C36-20261024.md`.

Compacted the equipment name/status card with equipment-only CSS (`eq-summary`) and shorter repeated source text. Metadata and existing actions remain available. Wide-desktop card height reduced from 120.5 to 69.9 px; at 1366 px from 84.4 to 69.9 px; phone from 248.1 to 172.9 px. Blue navigation metrics/styles match before and after at all four viewport sizes. EQ/FAC job headers retain their original flex layout. Checked actions, manual reason/reset-to-auto, read-only behavior, containment/no overflow and desktop/phone screenshots. No broad model/browser suites rerun for this layout change; details: `docs/evidence/U1/compact-header-c36/REPORT.md`.

Files: `artifacts/prototypes/p02-ui/css/app.css`, `artifacts/prototypes/p02-ui/js/views-equipment.js`, current U1 records and evidence. Preview server on 5312 restarted for local review. Source authorities, Portal and unrelated RTG edits excluded. Next: continue the U1 walkthrough/refinements.

## 24 October 2026 - U1-C35 selected spare-part condition repair

**U1 remains IN PROGRESS / CHANGES REQUESTED, NOT COMPLETE and NOT APPROVED; P04 is Not started.** Baseline `aaa84ad` on `main`. Active Codex agent; model/effort not independently recorded; no delegated or independent R review. Exact prompt: `docs/runs/Repair-U1-C35-20261024.md`.

Reproduced the user's Spreader frame case: the part was already registered with no condition. Its Add action opened an empty position picker because Add excludes registered positions. Registered cards now offer Update condition using the existing dialog; a selected registered part no longer offers Add. Unregistered selected parts still use Add and refresh into a registered card after saving. Legacy Add calls with an already registered position open its condition dialog. Existing role/data validation and prior-value history remain intact. No persistence or model change.

Source: `artifacts/prototypes/p02-ui/js/{panel-tabs,views-eqjobs}.js`; checks: `tools/p02b/check_u1_c35.mjs`. The focused browser flow covers immediate 3D/Flat updates, Original/replacement/amendment, invalid/cancel, new registration, isolation, area/Jobs consistency and read-only denial. Results, prior regressions and screenshots: `docs/evidence/U1/spare-panel-c35/REPORT.md`. The unrelated RTG handover edit is excluded. Next: continue U1 walkthrough/refinements; await explicit approval before P04.

## 24 October 2026 - U1-C34 viewer refinements

**U1 is IN PROGRESS / CHANGES REQUESTED, NOT COMPLETE and NOT APPROVED.** These adjustments extend the same checkpoint; P04 is Not started. Baseline `37ff115` on `main`; this record and the C34 implementation are committed together. Active Codex agent; no delegated phase or independent R verdict, model/effort not independently recorded. Exact request: `docs/runs/Repair-U1-C34-20261024.md`.

Fixed physical-area tabs: the old container branch always rendered the Technical parts list. All four tabs now render independently. Projects/Special and its badge use the area's included position targets/replacement lines, deduplicated and passed through the existing current-state projection; hidden work stays excluded. Spare parts and its badge use registered included positions. Maintenance remains equipment-level CMMS daily work. Technical lists the area's parts; selecting one retains isolation. Areas are filters, not new maintenance/history owners. The heading now says Physical area.

The desktop toolbar is one compact row with an inline area selector, accessible zoom controls and unchanged touch-target sizes. It wraps on phones. Sea has static world-space wave detail and a quay coping strip, keeping the 5 m drop. Initial view remains Flat. Per the latest 3D reference, Reset now preserves the current camera mode: 3D restores the reference three-quarter angle/framing, Flat restores the full side elevation. Isolated areas/parts refit when dimensions change; tab rerenders at the same dimensions do not refit the camera. These Reset semantics supersede C33's forced-Flat rule (D-177).

Verification and visual review are recorded in `docs/evidence/U1/viewer-refinements-c34/REPORT.md`. Current browser checks use synthetic data and software WebGL; formal application acceptance remains NOT RUN. Source drawings, GLB/manifest and unrelated RTG work remain outside this change. Next: continue U1 walkthrough/refinements; await explicit U1 approval before P04. Deferred FAC restyling and open source issues are unchanged.

## 24 October 2026 - current U1 status and documentation review

**U1 is IN PROGRESS / CHANGES REQUESTED: NOT COMPLETE and NOT APPROVED.** All adjustments through U1-C33, including the fleet changes, shared 3D / Flat viewer, Flat default, framing, yard/sea context and area isolation, remain U1 work. Passing prototype checks and committed repairs do not close the checkpoint. Continue the U1 walkthrough and requested refinements; P04 remains Not started and requires explicit user approval recorded in `docs/DECISIONS.md`.

Current committed implementation: EQ Fleet refinements `86018c9`, slower Breakdown/Maintenance pulses (2.5 s / 3.5 s) `32081d0`, shared viewer `4a8b270`, Flat default and physical-area isolation `7d773fa`. These are U1 adjustments. Older entries below retain their run-time results and Git state; their "repair complete" wording does not complete U1. The newer C33 Reset and dropdown rules supersede C32's camera-preserving Reset and earlier controls.

This pass reconciled the checkpoint tables, decisions D-171..D-173, UX rules, prototype READMEs and a stale Reset code comment against the committed source and evidence. No runtime behavior changed. Prior C33 evidence records 18/18 focused checks and 11/11 shared-viewer regressions; those browser checks were not rerun for this documentation-only correction. Review details and validation: `docs/evidence/U1/document-review-20261024.md`. Exact request: `docs/runs/U1-document-review-20261024.md`.

Next: continue the U1 walkthrough and refinements. FAC Dashboard restyle still awaits the user's EQ review; source issues such as U-27 remain open. No independent R verdict, production acceptance or user approval is claimed. The unrelated `rtg-workbench/HANDOVER.md` edit is excluded.

---



## 24 October 2026 - U1-C33: default Flat and area isolation

User request: default Flat; fill the available viewport on default/reset; extend yard/sea with sea 5 m below rail; replace physical-assembly buttons with a dropdown that isolates the chosen area and all included parts.

Implemented: Flat is the default and Reset returns to the full Flat crane. Full-crane camera framing uses crane bounds (excluding scenery) with 8% margin, adapts to viewport aspect and refits on resize. The Isolate area dropdown replaces both the machinery-house-only control and bottom chips; all 11 manifest containers open in Technical mode, fitted with their descendant parts. Part selection retains isolation; selecting an unrelated mechanism exits it. Whole crane exits isolation; Reset also restores labels and clears selection. The environment is hidden during isolation.

The extended yard and sea are decorative viewer context, outside maintenance identity and camera bounds. Rail/yard level is y=0; sea surface is y=-5 m per the user. The quay edge remains at x=5.3 m as in the existing drawing context; horizontal extents are illustrative. Crane GLB, manifest and original source authorities are unchanged.

Checks: `node tools/p02b/check_flat_isolation.mjs` (18 assertions: default, framing, levels, 11 areas, part selection, reset, phone width, no browser errors). Shared-viewer regression: 11/11 after replacing the old isolate-button test with the dropdown and applying the new Reset rule. Desktop and isolated-area screenshots inspected. Evidence: `docs/evidence/U1/flat-isolation/`. Local synthetic prototype only; U1 approval remains pending, no production acceptance or deployment.


## Repair-U1 round 9 (U1-C32: shared 3D / Flat viewer) - 23 October 2026

User explicitly requested review of completed work through `32081d0`, one shared viewer, recheck and commit. Executed by the active Codex agent; model/effort not independently exposed. D-168..D-170, UX_SPEC s26, exact request in `docs/runs/Repair-U1-C32-20261023.md`.

The equipment page owns the reviewed revision-6 crane model and one renderer. 3D enables perspective orbit; Flat locks a side orthographic camera with pan/zoom. The existing tree, stable selection IDs and four panels are shared. Old P03 links redirect by semantic key. All 144 model positions are reachable; existing record IDs stay intact. Source drawings and model geometry were not changed.

Verification: shared-viewer suite 11/11; P02B 63 unique checks with K01 corrected/rerun (80 layout combinations); round-8 9 unique checks with the intentionally replaced equipment comparison moved to the new suite; model validation 26/26, bindings 11/11; normal-port redirect and all-position audit clean. Initial obsolete-assertion failures are retained and explained in **`docs/evidence/U1/unified-viewer/REPORT.md`**. Local synthetic prototype only; no production acceptance or independent R review claimed.

Open `http://127.0.0.1:5312/#/eq/equipment/eq-qc-demo-01`. Next: repeat U1 user walkthrough; no U1 approval recorded and no P04 work started. The existing RTG handover edit is unrelated and excluded from this commit.

---

## Repair-U1 round 8 (U1-C28..U1-C31, EQ Fleet dashboard) - 23 October 2026

### Runtime record

| Item | Value |
| --- | --- |
| Recommended profile | Repair inheriting P02B: Codex gpt-6.1-sol/high or Claude Code claude-opus-5-5/high |
| Client | Claude Code subagent eq-build-opus-high; exact prompt `docs/runs/Repair-U1r8-20261023-1832.md` (orchestrator-owned) |
| Model / effort | claude-opus-5-5; effort high (per agent definition) |
| Fallback / escalation | None. The orchestrator reported a usage-limit interruption; the on-disk work was checked and completed |

### Outcome

Repair complete for U1-C28..U1-C31 on the **EQ Fleet dashboard only**; the FAC Dashboard restyle waits for the user's review of the EQ result. U1 was not repeated or approved by this run. Full report: `docs/evidence/U1/repair-r8-20261023.md`. Requirement IDs: U1-C28..C31 (with U1-C02), S02, S03, OPS01, OPS02, VIS06, VIS10, FDB03/FDB05 (TV pattern).

- U1-C28: TV mode `#/eq/fleet?tv=1` for every role that can see EQ Fleet: no top bar, large type, read-only (cards not links; only Pause and Exit TV mode), Esc exits, same 60 s poll, filters in the address kept, measured paging (10 s) when the fleet does not fit (D-163).
- U1-C29: in-house flat SVG illustrations of the QC (J526A proportions, CICT red), RTG and ES on cards, group headers and the KPI tile (D-164; ES colour U-37).
- U1-C30: Breakdown cards blink rose (1.2 s) and Maintenance cards amber (2.4 s), solid / dashed stripe, badge text kept, no layout movement; Pause blinking, reduced motion and `motion=off` give a steady highlight; also in TV (D-165).
- U1-C31: flat pastel restyle with a KPI tile row, scoped to EQ Fleet through new `--pa-*`/`--blink-*` tokens; FAC and the other screens computed-style identical to the committed prototype (D-166).

### Files changed

Prototype: `artifacts/prototypes/p02-ui/{index.html,README.md}`, `artifacts/prototypes/p02-ui/js/{app.js,views-fleet.js}`, new `artifacts/prototypes/p02-ui/js/fleet-art.js`, new `artifacts/prototypes/p02-ui/css/eq-fleet.css`. Tests: new `tools/p02b/check_u1_r8.mjs`, new `tools/u1/capture_u1r8.mjs`, `tools/p02/check_prototype.mjs` (U1-C01 assertion moved, D-167), `tools/p02b/check_contrast_v2.py` (+31 pairs). Records: `docs/{DECISIONS,UX_SPEC,IMPLEMENTATION_STATUS,HANDOVER}.md`. Evidence: `docs/evidence/U1/repair-r8-20261023.md`, `docs/evidence/U1/repair-r8/` (check and regression JSON, before-run JSON, contrast output, 17 screenshots, capture index).

### Checks run and actual results

| Check | Result |
| --- | --- |
| `tools/p02b/check_u1_r8.mjs` (with `--head` committed copy on :5322) | 9/9 PASS (before, against the committed prototype: 0/8) |
| `tools/p02/check_prototype.mjs` | 59/59 PASS (one earlier run 58/59: view-reset timing read in U1R2-C10-C11, passed on rerun and on the final run) |
| `tools/p02b/check_p02b.mjs`; `check_u1_r5.mjs`; `check_u1_r6.mjs`; `check_p03_panel.mjs`; `check_r02b_round2.mjs` | 63/63; 11/11; 9/9; 8/8; 10/10 PASS |
| `tools/p02b/check_contrast_v2.py` | 53/53 pairs pass |
| `smoke.mjs`, `node --check` | clean |
| Screenshots `tools/u1/capture_u1r8.mjs` (inspected) | `r8-01..r8-12` in `docs/evidence/U1/repair-r8/` |

Prototype evidence only: synthetic in-memory data, simulated persona, no authentication, database, live CMMS, target environment or production. Formal acceptance remains NOT RUN.

### Open issues and impact

- U-37: CICT ES paint colour not in the sources (generic yellow). Visual only.
- FAC Dashboard restyle pending the user's EQ review (by instruction). TV ordering of Breakdown/Maintenance first is a review question.
- Carried over: U-27; `tools/p03/check_no_webgl.mjs` stale assertion (P10).

### Git and boundaries

Branch `main`, HEAD `fa90fd7`; repair uncommitted for the orchestrator. `rtg-workbench/` and `RTG drawings/` were not edited; the pre-existing `rtg-workbench/HANDOVER.md` modification was left alone. No `documents/`, Portal, deployment, SQL or CMMS contact. Every tool output was written to `docs/evidence/U1/repair-r8/` with explicit output paths; no other committed evidence file was overwritten. Servers on 5312/5313 were running from disk for every run; a scratchpad HEAD copy on 5322 was used only for the before-run and the FAC comparison.

### Next prompt

**U1 user checkpoint, repeated**: review of the EQ Fleet round 8 result (screenshots `docs/evidence/U1/repair-r8/`); on approval of the EQ look, a further round restyles the FAC Dashboard the same way. The user's decision is recorded in DECISIONS s4 before P04.

---

## Repair-U1 round 7 (U1-C27) - 23 October 2026

### Runtime record

| Item | Value |
| --- | --- |
| Recommended profile | Repair inheriting P03/P02: Codex gpt-6.1-sol/high or Claude Code claude-opus-5-5/high |
| Client | Claude Code subagent eq-build-opus-high; exact prompt `docs/runs/Repair-U1r7-20261023-1650.md` (orchestrator-owned) |
| Model / effort | claude-opus-5-5; effort high (per agent definition) |
| Fallback / escalation | None |

### Outcome

Repair complete for U1-C27 (closes U-36). U1 was not repeated or approved by this run. Full report: `docs/evidence/U1/repair-r7-20261023.md`. Requirement IDs: U1-C27 (with U1-C25, U1-C08), VIS01-VIS03, VIS09, S04.

- 3D model draft v1 revision 6 (in place, no binding active): the 013 load cells are in-line on the horizontal cross-over of the main hoist ropes at the very end of the boom (point 0.3 m inboard of the boom end, previously about 2.6 m), two per rope side, one junction box and signal cable per side; technical mode, "Location approximate" (D-161). Key, kind, classification, parent and binding unchanged; `hoist.rope.set.main` geometry unchanged; `loadCellInlineFromTip` replaced by the estimated `loadCellCrossoverZ`.
- Flat view: the horizontal hoist rope line ends in the load cell at the boom end, with junction box and cable; label "Load cell (in the horizontal hoist rope at the boom tip end, approx.)".
- Checks: only R6-04/R6-05 of `check_u1_r6.mjs` moved to the new position rule (D-162). U1-C01..C26 unchanged.

### Files changed

`assets/models/source/cict-j526a-sts/{build.mjs,params.json,README.md}`; regenerated `artifacts/models/cict-j526a-sts-scene/1/{scene.glb,manifest.json,checksums.json,provenance.md}`; `artifacts/prototypes/p02-ui/js/preview.js`; `tools/p02b/check_u1_r6.mjs`; new `tools/u1/capture_u1r7.mjs`; `docs/DECISIONS.md` (D-161, D-162, round 7 supersession, U-36 closed, U1 row), `docs/UX_SPEC.md` (s24), `docs/IMPLEMENTATION_STATUS.md`, this handover; evidence `docs/evidence/U1/repair-r7-20261023.md` and `docs/evidence/U1/repair-r7/`.

### Checks run and actual results

| Check | Result |
| --- | --- |
| R6-04/R6-05 (new rule) before the change | 0/2 PASS (reproduction, `repair-r7/u1-r7-before.json`) |
| `tools/p02b/check_u1_r6.mjs` | 9/9 PASS |
| Model: generate, determinism, `validate.mjs`, `check_bindings.mjs`, `model_diff.mjs` | revision 6, draw calls 196/200, GLB identical on regeneration; all PASS (validated); 11/11; 0 added / 0 removed / 1 changed / 0 identity changes |
| `tools/p03/check_model_prototype.mjs --gpu swiftshader`; `tools/p02b/check_p03_panel.mjs` | 41/41; 8/8 PASS |
| `tools/p02/check_prototype.mjs`; `tools/p02b/check_u1_r5.mjs`; `tools/p02b/check_p02b.mjs` | 59/59; 11/11; 63/63 PASS |
| `node --check`, `git diff --check` (excluding `rtg-workbench/`) | clean |
| Close-ups `tools/u1/capture_u1r7.mjs` (inspected) | 3D boom-tip end (3), 3D page with 013 selected, flat view close-up and overview; one favicon 404 on the first capture page load |

Prototype and model evidence only: synthetic in-memory data, simulated persona, no authentication, database, live CMMS, target environment or production. Formal acceptance remains NOT RUN.

### Open issues and impact

- The exact load-cell point and hardware are not on the supplied sheets; the cells stay "Location approximate" (estimate `loadCellCrossoverZ`). Visual only.
- U-27 stays open (STS45 spreader drawing to be supplied by the user).
- Carried over: `tools/p03/check_no_webgl.mjs` stale assertion (P10); prototype gaps listed in round 6.

### Git and boundaries

Branch `main`, HEAD `5580b10`; repair uncommitted for the orchestrator. `rtg-workbench/` and `RTG drawings/` were not edited or included; the pre-existing `rtg-workbench/HANDOVER.md` modification was left alone. No `documents/`, Portal, deployment, SQL or CMMS contact. All tool outputs went to `docs/evidence/U1/repair-r7/`; no other committed evidence file was overwritten. Prototype servers on 5312/5313 were running (from disk) for every browser check and capture.

### Next prompt

**U1 user checkpoint, repeated**: walkthrough of the round 7 load-cell position (boom tip end, flat and 3D) with the earlier U1 items. The user's decision is recorded in DECISIONS s4 before P04.

---

## Repair-U1 round 6 (U1-C23..U1-C26) - 23 October 2026

### Runtime record

| Item | Value |
| --- | --- |
| Recommended profile | Repair inheriting P01B/P02B/P03: Codex gpt-6.1-sol/high or Claude Code claude-opus-5-5/high |
| Client | Claude Code subagent eq-build-opus-high; exact prompt `docs/runs/Repair-U1r6-20261023-1453.md` (orchestrator-owned) |
| Model / effort | claude-opus-5-5; effort high (per agent definition) |
| Fallback / escalation | None. The run stopped once at an API usage limit and was resumed by the orchestrator; the on-disk work was checked and completed |

### Outcome

Repair complete for U1-C23, U1-C24, U1-C25 and U1-C26. U1 was not repeated or approved by this run. Full report: `docs/evidence/U1/repair-r6-20261023.md`.

- U1-C23: the crane-view Projects/Special tab (flat and 3D) lists open and completed special jobs of the selection, newest first; cancelled jobs are counted only; `CurrentSpecialJob` adds only `completedOn` and `listedOn` (D-155).
- U1-C24: FAC Dashboard lanes list every active, shown job; done-not-due jobs are the last group "Done, up to date" with their next due date (D-156).
- U1-C25: the 013 load cell is drawn in-line in the horizontal main hoist ropes at the boom tip, in the model (draft v1 revision 5, keys, kinds and classification unchanged) and in the flat view; the rope-end anchors stay with the boom-tip sheaves (D-157). Reading question U-36.
- U1-C26: a shared "Show on dashboard / 3D" switch per special job (`eq.work`: Admin, EQ Team) and "Show on dashboard" per FAC job (`fac.work`: Admin, FAC Team), audited; hidden jobs leave the FAC Dashboard, the crane view and fleet counts and stay in Jobs, history and exports (D-158, D-159). Default shown (orchestrator default).
- U1-C01..C22 and the R02B repairs are unchanged; regression checks below.

### Files changed

Prototype: `artifacts/prototypes/p02-ui/js/{access,fac,fixtures,panel-tabs,preview,store,views-eqjobs,views-equipment,views-fac,views-facjobs,views-fleet,views-jobs}.js`, `artifacts/prototypes/p02-ui/README.md`. Model: `assets/models/source/cict-j526a-sts/{build.mjs,params.json,README.md}`; regenerated `artifacts/models/cict-j526a-sts-scene/1/{scene.glb,manifest.json,provenance.md,landmarks.json,checksums.json}`. Contracts/records: `docs/{DATA_CONTRACT,API_CONTRACT,UX_SPEC,ARCHITECTURE,DECISIONS,IMPLEMENTATION_STATUS,HANDOVER}.md`. Tests: new `tools/p02b/check_u1_r6.mjs`; adapted `tools/p02b/check_p02b.mjs` (B05, C02, C03), `tools/p02b/check_r02b_round2.mjs`, `tools/p02b/check_p03_panel.mjs` (P3-07) (D-160). Evidence: `docs/evidence/U1/repair-r6-20261023.md`, `docs/evidence/U1/repair-r6/` (check JSON, before-run JSON, regression JSON, model validation, binding and diff reports, contract coverage, 9 screenshots).

### Checks run and actual results

| Check | Result |
| --- | --- |
| `tools/p02b/check_u1_r6.mjs` | 9/9 PASS (before, against a HEAD copy: 0/9) |
| `tools/p02b/check_p02b.mjs` full suite | 63/63 PASS after B05/C02/C03 were moved to the U1-C23 rule (first run 60/63) |
| `tools/p02b/check_p03_panel.mjs` | 8/8 PASS (21 flat/3D comparisons; first run 7/8 on the old P3-07 wording) |
| `tools/p02b/check_u1_r5.mjs`; `tools/p02b/check_r02b_round2.mjs`; `tools/p02/check_prototype.mjs` | 11/11, 10/10, 59/59 PASS |
| Model: generate, determinism, `validate.mjs`, `check_bindings.mjs`, `model_diff.mjs` | revision 5, draw calls 196/200, GLB identical on regeneration; 26/26; 11/11; 0 added / 0 removed / 2 changed / 0 identity changes |
| `tools/p03/check_model_prototype.mjs --gpu swiftshader` | 41/41 PASS |
| `tools/p03/check_no_webgl.mjs` | pass false: fallback and tree work, but its P03-era text assertion expects "04" in the info panel, which opens on Maintenance since P02B; viewer code unchanged by this repair |
| Contract coverage V1 / V2 | 9/9, 15/15 PASS |
| `smoke.mjs`, `node --check`, `git diff --check` (excluding `rtg-workbench/`) | clean |

Prototype and contract evidence only: synthetic in-memory data, simulated persona, no authentication, database, live CMMS, target environment or production. Formal acceptance remains NOT RUN.

### Open issues and impact

- U-36: reading of "boom tip horizontal cable" (along-boom horizontal hoist ropes, built; or the equalising cross-over rope). Visual only; user at the U1 repeat.
- U-27 stays open (STS45 spreader drawing to be supplied by the user).
- Prototype gaps: no `display` list filters; FAC switch without a version check; the 3D page does not see switches set in the P02 page (separate in-memory pages).
- `tools/p03/check_no_webgl.mjs` needs its assertion updated in P10.

### Git and boundaries

Branch `main`, HEAD `6d4b64d`; repair uncommitted for the orchestrator. `rtg-workbench/` and `RTG drawings/` were not read, edited or included; the pre-existing `rtg-workbench/HANDOVER.md` modification was left alone. No `documents/`, Portal, deployment, SQL or CMMS contact. `check_bindings.mjs` overwrote `docs/evidence/P03/binding-validation.json` by default; the file was restored from git and the result kept in `repair-r6/`. Servers on 5312/5313 were started from disk (twice, after the usage-limit stop); a HEAD copy served on 5322/5323 from the scratchpad was used only for the before-run.

### Next prompt

**U1 user checkpoint, repeated**: walkthrough of round 6 (completed jobs in Projects/Special, Up to date FAC rows, load cell position with U-36, Show on dashboard / 3D switches) with the earlier U1 items. The user's decision is recorded in DECISIONS s4 before P04.

---

## Repair-U1 round 5 (U1-C20..U1-C22) - 23 October 2026

### Runtime record

| Item | Value |
| --- | --- |
| Recommended profile | Repair inheriting P01B/P02B: Codex gpt-6.1-sol/high or Claude Code claude-opus-5-5/high |
| Client | Claude Code subagent eq-build-opus-high; exact prompt `docs/runs/Repair-U1r5-20261023-1028.md` (orchestrator-owned) |
| Model / effort | claude-opus-5-5; effort high (per agent definition) |
| Fallback / escalation | None. Resume of a first run that stopped at an API usage limit; its uncommitted partial work was inspected, kept and completed. U1-C22 was added by the user after that run |

### Outcome

Repair complete for U1-C20, U1-C21 and U1-C22. U1 was not repeated or approved by this run. Full report: `docs/evidence/U1/repair-r5-20261023.md`.

- U1-C20: EQ Jobs has four tabs: Special/Projects, Daily work (CMMS), EQ status, Spare parts condition (D-147). Crane-view Maintenance "Open in Jobs" opens Daily work (CMMS).
- U1-C21: "Add special job" everywhere, including the crane view for the whole equipment (D-148). EQ Team and Admin add spare parts with their first condition from Spare parts condition and the crane-view Spare parts tab (`eq.work`, D-149). This changes SOW V2 s4.6 / APPROVED_REQUIREMENTS, recorded as a supersession in DECISIONS; DATA s16, API s4.18 (`POST /equipment/{equipmentId}/spare-parts`) and the Access matrix wording follow. `documents/` was not edited.
- U1-C22: Admin add/adjust in Mechanism catalogue, Main-part positions, Specifications and Spare parts, audited with previous values kept (D-150..D-153). Codes never change. `10` is never created, `061` Spreader / `062` Headblock names are fixed and `048`/`063` stay reserved. Positions are added as drafts, and their key and parent freeze on confirmation. Drawing observations are never edited. A retired spare-part type is not offered for new parts.
- The R02B repairs (hidden-tab gating, current-state DTO, CMMS sample consistency, FAC KPI) and U1-C01..C19 are unchanged; regression checks below.

### Files changed

Prototype: `artifacts/prototypes/p02-ui/js/{access,dialogs,panel-tabs,spares,store,views-admin,views-admin2,views-eqjobs,views-equipment}.js`, `artifacts/prototypes/p02-ui/README.md`. Contracts/records: `docs/{DATA_CONTRACT,API_CONTRACT,UX_SPEC,ARCHITECTURE,DECISIONS,IMPLEMENTATION_STATUS,HANDOVER}.md`. Tests: new `tools/p02b/check_u1_r5.mjs`; `tools/p02b/check_p02b.mjs` (E01 adapted to the four tabs); `tools/p02/check_prototype.mjs` (C12 label list extended). Evidence: `docs/evidence/U1/repair-r5-20261023.md`, `docs/evidence/U1/repair-r5/` (check JSON, regression JSON, contract coverage JSON, 8 screenshots, the first run's `u1-r5-before.json`).

### Checks run and actual results

| Check | Result |
| --- | --- |
| `tools/p02b/check_u1_r5.mjs` | 11/11 PASS |
| `tools/p02b/check_p02b.mjs` full suite | 63/63 PASS after E01 was adapted. The first full run was 62/63, with E01 failing on the superseded one-page layout |
| `tools/p02b/check_p03_panel.mjs` | 8/8 PASS (21 flat/3D comparisons) |
| `tools/p02b/check_r02b_round2.mjs` | 10/10 PASS |
| `tools/p02b/smoke.mjs` | completed without error output |
| Contract coverage V1 / V2 | 9/9, 15/15 PASS |
| `node --check` (changed JS), `git diff --check` (excluding `rtg-workbench/`) | clean |

All of this is prototype and contract evidence only: synthetic in-memory data, a simulated persona and no authentication, database, live CMMS, target environment or production. Formal acceptance remains NOT RUN. Not rerun: the old P02 suite (pre-P02B routes), contrast (no CSS change) and the P03 model checks (model unchanged).

### Open issues and impact

- U-35 (DECISIONS s3): should every delivered mechanism name be locked? As built, only `061`/`062` are locked and other names can be renamed with audit, with the source label kept. The user decides at the U1 repeat; this does not block anything.
- Template-level position editing is in the contract (API s4.13) but not in the prototype.
- The P03 3D page does not show in-memory Admin specification edits made in the P02 page. In production both views read API s4.16.

### Git and boundaries

Branch `main`, HEAD `faf40d0`; repair uncommitted for the orchestrator. `rtg-workbench/` and `RTG drawings/` were not read, edited or included; the pre-existing `rtg-workbench/HANDOVER.md` modification is someone else's work and was left alone. No `documents/`, Portal, deployment, SQL or CMMS contact. The prototype servers on 5312/5313 were down at the start and were started from disk with `serve.mjs`.

### Next prompt

**U1 user checkpoint, repeated**: a walkthrough of round 5 (four EQ Jobs tabs, Add special job / Add spare part, Admin add/adjust) together with the earlier U1 items. The user's decision is recorded in DECISIONS s4 before P04.

---

## R02B independent PASS after round-2 repair - 23 October 2026

### Runtime and outcome

Recommended profile: Codex gpt-6-astra/high or Claude Code claude-opus-5-5/high. Actual client: Codex orchestrator with fresh-context `eq-review-opus-high`; high configured effort, actual runtime model identity not independently exposed. No fallback/escalation. Exact prompt: `docs/runs/R02B-20261023-0950.md`.

**VERDICT: PASS**, reviewed `main` at `0da3bd53ec3fd748b4792e32b4b294873817b855`. Full unchanged report: `docs/evidence/R02B/review-20261023-0957.md`; durable sanitised outputs and inspected screenshots: `docs/evidence/R02B/review-20261023-0957/`. Both previous findings are resolved. Independent browser probes confirm hidden reopened-job history is withheld across equipment/main/sub/part scopes while source history remains intact, and FAC on-time arithmetic reconciles for five filtered populations. No new proven defect or blocking question.

### Fresh verification and limits

Fresh V1/V2 contract coverage 9/9 + 15/15; round-2 VM probes 10/10; affected browser B05/H01/H12 3/3; boundary browser checks B02/B04/F01-F05/G01/G03/H06/H08/H09 12/12; shared-panel checks 8/8 including 21 flat/3D comparisons. Independent browser checks and two visually inspected filtered dashboard screenshots also pass. Existing `tools/p01/check_contract_coverage.py`, `tools/p01b/check_contract_coverage_v2.py`, `tools/p02b/check_r02b_round2.mjs`, `tools/p02b/check_p02b.mjs --only=<affected or boundary IDs>` and `tools/p02b/check_p03_panel.mjs` were used; JSON outputs record the selected checks. The initial independent arithmetic probe had incorrect expected Civil counts; its recorded correction and reference-derived 35/6 counts are preserved together with the initial artifact.

Full P02/P02B/P03 model-browser suites were not rerun. Unchanged model/generator/viewer-core and U1 drill-down/reset/folding evidence remain prior evidence; fresh panel checks cover the affected surfaces. This is local synthetic prototype/contract evidence, not real authentication, database, live CMMS, hardware, target-environment or production acceptance. Formal application acceptance remains NOT RUN. Acceptance IDs evaluated are listed in full in the report (access, CMMS, spare parts, FAC/dashboard, history/jobs, viewer/layout and U1 changes).

### Records, boundaries and next step

Orchestrator changes only: this handover, status ledger, exact prompt, full review report, evidence README and ten allowlisted reviewer artifacts. No implementation, source-authority, Portal, RTG/model or production edits. Pre-existing RTG handover edit remains unstaged with its baseline SHA-256 unchanged. Review records are committed separately after recording; reviewed baseline remains `0da3bd5`. Existing localhost fixture listeners on 5312/5313 were reused.

**Next: U1 user checkpoint** for the combined EQ/FAC prototype and QC model. No U1 approval was given, `docs/DECISIONS.md` is unchanged, and P04 was not started. U-31 (open-only Projects/Special with completed/cancelled counts), U-33 (CMMS spreader-code mapping) and P07B live discovery questions retain their documented impact; no new decision blocks U1.

---

## Repair-R02B round 2 - 23 October 2026

### Runtime record

| Item | Value |
| --- | --- |
| Recommended inherited profile | R02B: Codex gpt-6-astra/high or Claude Code claude-opus-5-5/high |
| Client | Codex subagent eq-build-opus-high; exact prompt `docs/runs/Repair-R02B-20261023-0938.md` (orchestrator-owned) |
| Agent-definition model / effort | Codex-opus-5-5; high (per agent definition). Actual execution model identity was not independently exposed; the configured name is not runtime proof |
| Fallback / escalation | None |

### Outcome and changes

Repair complete for both findings of `docs/evidence/R02B/review-20261023-0933.md`. R02B was not repeated or passed by this run; U1 remains pending. Full reproduction, acceptance matrix and exact changed-file list: `docs/evidence/R02B/repair-round2-20261023/REPAIR_REPORT.md`.

1. Finding 1: `currentSpecial` now projects detached allowlisted current-state job fields and matching position IDs only. Reopened jobs keep their previous completion/events/corrections in the stored record. The shared crane card displays position names rather than historical replacement details. API/DATA define a separate `CurrentSpecialJob` DTO, not `JobSummary` or a full replacement line (D-145). B05 checks a reopened payload and history retention, alongside denied reads and hidden links.
2. Finding 2: the FAC on-time cycle population now uses the same discipline/type/mode/PIC predicates as the board. Electrical returns null, 0/0; Civil inspection returns 71%, 5/7. Existing rolling-date/state eligibility is preserved; KPI focus narrows rows only. API/DATA clarify this (D-146). H12 checks visible results and the VM independently checks numerator/denominator and nonempty mode/PIC combinations.

Requirement/acceptance support: ACC02, S19, S07, HIS06; FDB01, S27; U1-C08/U1-C19 panel parity. All formal application acceptance cases remain NOT RUN.

### Files changed

Prototype: `artifacts/prototypes/p02-ui/js/{store,panel-tabs,fac}.js`. Contracts/records: `docs/{API_CONTRACT,DATA_CONTRACT,DECISIONS,IMPLEMENTATION_STATUS,HANDOVER}.md`. Tests: `tools/p02b/check_p02b.mjs`, new `tools/p02b/check_r02b_round2.mjs`. Evidence: `docs/evidence/R02B/repair-round2-20261023/` (report, six JSON outputs and one inspected screenshot). The exact run prompt is separately maintained by the orchestrator.

### Fresh checks and actual results

| Check | Result |
| --- | --- |
| Focused VM reproduction before edits | Exit 1: 4 pass / 5 fail of 9; both reported defects reproduced |
| Final focused VM regression | Exit 0: 10/10 pass, including detached references, source-history retention, filter arithmetic and zero/nonempty populations |
| `check_p02b.mjs --only=B05,H01,H12` | Exit 0: 3/3 pass, Chrome 155.0.8059.85 |
| `check_p03_panel.mjs` | Exit 0: 8/8 pass, software WebGL; 21 flat/3D comparisons |
| V2 / V1 contract coverage | Exit 0: 15/15 and 9/9 pass |
| Electrical screenshot | Captured without console errors; inspected 18 active jobs and no on-time percentage |
| `git diff --check` | Exit 0; no whitespace errors, LF/CRLF notices only |
| Pre-existing RTG handover SHA-256 | Unchanged: `9F8235251E29FB03D67C615DCF8EC955A3FDF993AF1D19DF9516362CAA7F3226` |

Exact commands and outputs are in the repair report. Evidence is contract/source and synthetic prototype only. No real authentication, database, live CMMS, target-environment or production verification. Full P02/P02B/P03 model-browser suites and model/binding checks were not rerun; their previous results remain prior evidence. Geometry, model assets, generator and viewer core are unchanged by this repair.

### Git, boundaries and open issues

Branch `main`, baseline HEAD `ff6b77c`; repair uncommitted for orchestrator review/commit. Preserved the pre-existing `rtg-workbench/HANDOVER.md` edit. No source-authority, Portal, RTG, other-app or production changes. Healthy existing fixture listeners on ports 5312/5313 reused; no new server started.

No repair blocker or new business question. U-31/U-33 and P07B discovery retain their existing scope/impact. Next prompt: **R02B V2 contracts and prototype review, repeated in a fresh independent context**, then U1 only after PASS. No later phase started.

---

## R02B independent repeat review - 23 October 2026

### Runtime record

| Item | Value |
| --- | --- |
| Recommended profile | Codex gpt-6-astra / high; Claude Code claude-opus-5-5 / high |
| Actual client | Codex orchestrator delegating to fresh-context `eq-review-opus-high`; exact prompt `docs/runs/R02B-20261023-0909.md` |
| Actual model / effort | Not independently exposed by the reviewer runtime; selected agent definition configures high effort. The profile name is not proof of the runtime model |
| Fallback / escalation | None; same prescribed reviewer role |

### Outcome

**VERDICT: NEEDS FIXES.** Reviewed repair commit `e48b38d` on `main`. Full unchanged reviewer report: `docs/evidence/R02B/review-20261023-0933.md`. Durable sanitised outputs: `docs/evidence/R02B/review-20261023-0933/` (README maps original scratch paths). No implementation edits were made by this review.

1. High: `EQ.currentSpecial` returns the raw reopened job, including previous completion fields, events and corrections, while EQ Jobs is disabled. Project an allowlisted current-state summary and test its payload (ACC02, S19, S07, HIS06). Earlier finding 1 is incomplete.
2. Medium: FAC on-time KPI uses all jobs when the dashboard is filtered. Filter its eligible completion population and handle a zero denominator (FDB01, S27).

Previous findings 2-7 are resolved within the reviewed scope. All formal real-application acceptance cases remain NOT RUN. The next step is **repair R02B**, then a fresh R02B review. U1 approval and P04 have not been reached.

### Checks and evidence boundary

Fresh independent checks: V2 coverage 15/15, V1 9/9, model validator 26/26, bindings 11/11, contrast 22/22, P02B 63 unique passing checks across valid runs, stable P02 59/59, P03 four-tab panel 8/8. The initial listeners disappeared during testing: four affected P02B checks were rerun successfully after restart; P02 received a complete stable rerun. Interrupted-run failures are retained and labelled as environmental failures. The full 41-check P03 model browser suite was **not rerun**; earlier results are prior evidence. Model/generator/viewer-core diff from `e5a4eec` is empty, and the live QC overview rendered. No live CMMS, authentication, database, deployment or production acceptance was performed.

Commands: phase prompt extracted with `powershell -NoProfile -ExecutionPolicy Bypass -File tools/extract-phase.ps1 -Phase R02B`; reviewer ran existing `tools/p01[b]/check_contract_coverage[_v2].py`, `tools/model-generator/validate.mjs`, `tools/p03/check_bindings.mjs`, `tools/p02b/check_contrast_v2.py`, `tools/p02b/check_p02b.mjs`, `tools/p02/check_prototype.mjs`, `tools/p02b/check_p03_panel.mjs`, with sanitised outputs in the evidence directory. Two independent unchanged-script probes reproduce the findings. Full evaluated requirement/acceptance IDs are in the report; U1-C01..C19 checks performed found no regressions.

### Records and Git

Changed by the orchestrator: this handover, `docs/IMPLEMENTATION_STATUS.md`, exact run prompt, full review report, evidence README and the nine reviewer-allowlisted JSON outputs. Branch `main`; reviewed HEAD `e48b38d`; review records committed separately after recording. `docs/DECISIONS.md` is unchanged because no new user decision was given. Original source authorities, Portal, runtime implementation and unrelated RTG work were preserved. Pre-existing `rtg-workbench/HANDOVER.md` edit remains unstaged, with its pre-review SHA-256 unchanged.

Reviewer's owned localhost fixture servers: P02 port 5312 (PID 3364, session 14498); P03 port 5313 (PID 10448, session 39276). These are time-specific process references, not deployment state; recheck availability before reuse.

Open business questions U-31/U-33 and P07B CMMS discovery remain documented and do not block the repair. No new business information is needed for either finding.

---

## Repair-R02B Findings 1-7 of the R02B review - 23 October 2026

### Runtime record

| Item | Value |
| --- | --- |
| Recommended profile | Codex gpt-6.1-sol, high; Claude Code claude-opus-5-5, high, adaptive thinking (Repair profile; R02B/P01B profile inherited) |
| Actual client | Claude Code subagent eq-build-opus-high (delegated by the `/eq-phase` orchestrator; prompt in `docs/runs/Repair-R02B-20261023-0600.md`) |
| Actual model / effort | claude-opus-5-5; effort high (per agent definition) |
| Fallback / escalation | None |

### Outcome

Repair complete for findings 1-7 of `docs/evidence/R02B/review-20261023-0157.md` (blocking 1 plus 2-7, user instruction). Contracts and prototype only; synthetic data; no database, CMMS, Portal or deployment action. R02B was not repeated by this run. Details, reproduction and proof: `docs/evidence/R02B/repair-20261023.md`.

### Finding IDs and changes

1. EQ Jobs data (`/jobs`, board counts, job record, attachments, EQ work evidence, position technical sheet) need `eq.jobs.view`; the crane view reads only `current-state/*` (open summaries + counts, `openInJobs` null without Jobs). FAC Jobs list and full cycles need `fac.jobs.view`; the job detail stays readable with the dashboard feature for active jobs only (dashboard row click, route `/fac/dashboard/jobs/{id}`). Prototype gates the same reads on the live matrix; checks B05, B06 (D-139, D-140).
2. Synthetic CMMS fixtures rebuilt on a scheduled-run time model; automatic rows replayed per run with no reason and with causes; RTG06 keeps yesterday's cause; created times in the past; check L04 (D-142).
3. DATA s15.7 step 6: only an evaluation with a computed value is applied, else "awaiting today's CMMS sync"; check F06 (D-141).
4. P02B evidence count corrected (10 adapted assertions); P02 C18 marked and strengthened; C27 asserts the selected part's record (D-144).
5. Stale "not committed / main-fpkbjt" records corrected to `e5a4eec` on `main`.
6. Dashboard: two-line ticker with full names, larger due-load labels, ticker/proof/due load on the first 1920 x 1080 screen (D-143, UX_SPEC s21).
7. FAC export = FAC Jobs only (dashboard Export button only with FAC Jobs); P03 viewer links open P02 as Management (P3-06).

Requirement/acceptance IDs touched (all still NOT RUN; prototype evidence only): ACC02, ACC03, FAC11, FAC12, AUTH03, ZM05, ZM06, HIS06, S07, S19, S21, S27, FDB02-FDB05.

### Files changed

Contracts/docs: `docs/API_CONTRACT.md`, `docs/DATA_CONTRACT.md`, `docs/ARCHITECTURE.md` (route table, D-96), `docs/DECISIONS.md` (D-96 text, D-139..D-144), `docs/UX_SPEC.md` (s21), `docs/evidence/P02B/P02B_EVIDENCE.md` (findings 4, 5), `docs/IMPLEMENTATION_STATUS.md`, `docs/HANDOVER.md` (this entry; P02B entry corrected).
Prototype P02: `artifacts/prototypes/p02-ui/js/store.js`, `panel-tabs.js`, `views-equipment.js`, `views-jobs.js`, `views-eqjobs.js`, `cmms.js`, `fac.js`, `views-fac.js`, `views-facjobs.js`, `app.js`, `css/v2.css`. Prototype P03: `artifacts/prototypes/p03-qc-model/js/app.mjs`.
Checks: `tools/p02b/check_p02b.mjs` (+B05, B06, F06, L04), `tools/p02b/check_p03_panel.mjs` (P3-06), `tools/p02/check_prototype.mjs` (C18, C27).
New evidence: `docs/evidence/R02B/repair-20261023.md`, `docs/evidence/R02B/repair-20261023/` (check JSON, reproduction before/after, contrast, coverage, 6 screenshots).
Untouched: `documents/`, `As-bulit drawing/`, `RTG drawings/` and `rtg-workbench/` (another session's work, not read; its `HANDOVER.md` modification predates this run), the model and its generator, `F:\CODEX\CICT-ENG_MAIN_PAGE` (clean at `47f7bd9`).

### Checks run and results (after the last change unless noted)

| Check | Result |
| --- | --- |
| `node tools/p02b/check_p02b.mjs` | 63/63 PASS |
| `node tools/p02/check_prototype.mjs` | 59/59 PASS (one earlier run 58/59: U1R2-C10-C11 floating-point viewBox after Reset, untouched code; rerun passed) |
| `node tools/p02b/check_p03_panel.mjs` | 8/8 PASS (before the final dashboard-export tweak, which it does not exercise) |
| `node tools/p03/check_model_prototype.mjs --gpu swiftshader` | 41/41 PASS (same note) |
| `python -I tools/p02b/check_contrast_v2.py` | 22 pairs, 0 below threshold |
| `python -I tools/p01b/check_contract_coverage_v2.py` / `tools/p01/check_contract_coverage.py` | 15/15 / 9/9 |
| Reproduction probe on the unrepaired prototype vs the repaired one | findings 1 and 2 reproduced before, absent after (`repro-before-e5a4eec.json`, `repro-after-repair.json`) |

Evidence type: contract review and headless-browser checks of the synthetic prototype. No authenticated, target-environment or production verification.

### Open issues and impact

| ID | Issue | Impact |
| --- | --- | --- |
| U-31, U-33, U-34, UX-4..UX-7 | Unchanged confirmation items | U1 repeat / P07B |
| CMMS export file | R02B unresolved question (download within the read-only boundary; whether the committed export stays tracked) | Owner decision; not blocking |
| U1R2-C10-C11 | Floating-point viewBox comparison can flake | Add a tolerance in P10 |
| D-02 | .NET 10 SDK not installed | Blocks P04 only |

No genuinely missing business information blocks the repeat of R02B.

### Git

Branch `main`, HEAD `ce7fc4d`; all Repair-R02B changes are uncommitted (the orchestrator commits).

### Next prompt

**R02B V2 contracts and prototype review, repeated** (read-only, fresh context; Claude Code claude-opus-5-5, high). Start both servers (`node artifacts/prototypes/p02-ui/serve.mjs 5312`, `node artifacts/prototypes/p03-qc-model/serve.mjs 5313`). The U1 repeat follows a PASS.

---

## P02B V2 prototype - 22 October 2026

### Runtime record

| Item | Value |
| --- | --- |
| Recommended profile | Codex gpt-6.1-sol, high; Claude Code claude-sonnet-5-5, high, adaptive thinking |
| Actual client | Claude Code subagent eq-build-sonnet-high (delegated by the orchestrator; prompt in `docs/runs/P02B-20261022-2202.md`) |
| Actual model / effort | claude-sonnet-5-5; effort high (per agent definition) |
| Fallback / escalation | None. This run resumed a first P02B run on the user's Windows machine that stopped on a usage limit; its partial work (commit 5895126) was inspected, found sound and completed |

### Outcome

P02B complete at prototype level: the P02 prototype and the P03 viewer page now cover SOW V2 and the P01B contracts with **synthetic in-memory data only** (no persistence, no sign-in, no CMMS contact). U1-C19 is built: the crane-view right panel has exactly four tabs (Maintenance, Projects/Special, Technical, Spare parts), no work history, in the flat view and in the 3D viewer, with the same data and text (21 views compared). Evidence level: headless-browser checks on the prototype and screenshots; no acceptance case was executed.

### Requirement IDs addressed (prototype support only)

S02, S03, S07, S08, S16, S18-S29 as UI/behaviour prototypes; supporting evidence for HIS02, HIS05, HIS06, ACC01-ACC05, ZM01-ZM03, ZM05-ZM07, SP01-SP04, FAC01-FAC11 (rules simulated), FDB01-FDB06 (not FDB05's 30 minutes), OPS02. All stay NOT RUN against the real app.

### Files changed (this run; committed afterwards by the orchestrator as `e5a4eec` on `main`)

Prototype P02: `artifacts/prototypes/p02-ui/css/v2.css`, `js/panel-tabs.js` (jobMini moved here, link base), `js/views-equipment.js`, `js/views-fleet.js`, `js/views-fac.js`, `js/views-admin2.js` (import row-by-row table, matrix checkbox fix), `js/cmms.js` (fixture consistency, header), `README.md`.
Prototype P03: `artifacts/prototypes/p03-qc-model/index.html`, `js/app.mjs` (four tabs, shared data layer), `js/data.mjs` (own jobs removed), `serve.mjs` (read-only `/p02/js/` whitelist), `css/p03.css`, new `css/p03-panel.css`, `README.md`.
Tools: `tools/p02/check_prototype.mjs` and `tools/p03/check_model_prototype.mjs` (adapted assertions, hardened waits); new `tools/p02b/check_p02b.mjs`, `check_p03_panel.mjs`, `capture.mjs`, `check_contrast_v2.py`.
Docs: `docs/UX_SPEC.md` (s13-s20), `docs/DECISIONS.md` (D-129..D-138, U-33, U-34), `docs/IMPLEMENTATION_STATUS.md`, `docs/HANDOVER.md`, `docs/evidence/P02B/` (report, JSON results, 48 screenshots). Kept from the first run (commit 5895126): `access.js`, `fac.js`, `fac-ref.js`, `spares.js`, `cmms.js`, `views-eqjobs.js`, `views-facjobs.js`, `app.js` routing and `tools/p02b/{build_fac_ref,dbg,shot,smoke}.mjs`.
Untouched: `documents/`, `As-bulit drawing/`, `RTG drawings/`, `rtg-workbench/` (another session's work, not read), the Portal repository (not available here).

### Checks run and results

| Check | Result |
| --- | --- |
| `node tools/p02b/check_p02b.mjs` | 59/59 PASS |
| `node tools/p02b/check_p03_panel.mjs` (SwiftShader) | 8/8 PASS |
| `node tools/p02/check_prototype.mjs` (regression, 10 adapted assertions; "5" corrected by Repair-R02B) | 59/59 PASS |
| `node tools/p03/check_model_prototype.mjs --gpu swiftshader` (regression) | 41/41 PASS in the final run; two earlier runs after the viewer change failed 3 and 2 timing-sensitive checks (fixed 200 ms waits; the waits now follow the rendered frame); the baseline passed once |
| Contrast: P02 37 pairs; V2 22 token pairs | all at or above threshold |
| Screenshots | 48, no console errors |

Not run or not possible here: real GPU WebGL, a screen reader, a phone camera, .xlsx export (CSV stand-in), 30-minute TV-mode memory run, anything against the real Portal, database or CMMS.

### What is synthetic

Everything except the mechanism catalogue, the source parameters and the FAC job list (114 jobs and issues from the reference JSON). Synthetic: all equipment and codes, positions, special jobs, users, CMMS daily jobs, runs and mappings (shaped like the real export, values invented), spare-part register, commissioning dates, FAC progress, holds, photos, updates, PIC links, Admin-entered due dates and the Access-matrix changes.

### The user's CMMS export (D-134, U-34)

`documents/Daily All Running Jobs_CMMS-LK-2026-10-22.xls` (read only, structure only): 24 named columns plus a blank action column, 48 rows, one job date; job types CM, PM, Defect, BreakDown, WireRope; statuses Initialized, Added To Daily, Re-Added to Daily, Hold, Completed; priorities Low, Medium, High; equipment codes of two letters and three digits (QC, RT, ES, SQ spreaders, SF, SK, WS, RS). The synthetic fixtures use that layout with invented codes, descriptions and numbers. This is file-level evidence; P07B confirms against the live page. The job-type to Breakdown/Maintenance mapping stays an Admin choice (Q11); the mapping shown in Admin is an illustration.

### Open issues and impact

| ID | Issue | Impact |
| --- | --- | --- |
| U-31 | Projects/Special lists open jobs only (counts for the rest) | Confirm at the U1 repeat |
| U-33 | Spreaders (SQ codes) are separate equipment in CMMS but part 061 of a crane here | Left in the unmatched queue in the prototype; Admin or user decides |
| U-34 | The export answers only part of U-29; login, paging, date selection, empty-day marker, rate limits stay for P07B | Parser stays provisional |
| UX-4..UX-7 | Maintenance list is equipment-level; completed jobs not listed; spreader codes; dashboard lists exclude jobs completed and not yet due | For R02B and the U1 repeat |
| P03 flaky waits | Software WebGL frame time varies 100-350 ms | Harden or use a GPU run in P10 |
| D-02 | .NET 10 SDK not installed | Blocks P04 only |

No missing business information blocks R02B.

### Git

Repository `/home/user/EQ_MAINTENANCE` (F:\CODEX\EQ_MAINTENANCE). The run worked on branch `main-fpkbjt` from base 5895126; the orchestrator committed the result on `main` as `e5a4eec` (record corrected by Repair-R02B, finding 5).

### Next prompt

**R02B V2 contracts and prototype review** (read-only, Claude Code claude-opus-5-5 high). Then the U1 repeat (user checkpoint, round 4 and the V2 prototype).

---

## P01B V2 contracts addendum - 22 October 2026

### Runtime record

| Item | Value |
| --- | --- |
| Recommended profile | Codex gpt-6-astra, high; Claude Code claude-opus-5-5, high, adaptive thinking |
| Actual client | Claude Code subagent eq-build-opus-high (delegated by the `/eq-phase` orchestrator; prompt in `docs/runs/P01B-20261022-2120.md`) |
| Actual model / effort | claude-opus-5-5; effort high (per agent definition) |
| Fallback / escalation | None |

### Outcome

P01B complete: the P01 contracts are extended for SOW V2 revision 4 (requirements v2.0, S01-S29). Contract documents only; no application, prototype or Portal implementation was edited, no database or external system (CMMS included) was contacted. Every P01/R01 rule not listed in `docs/DECISIONS.md` "P01B supersessions" still holds. The orchestrator note U1-C19 is built into the crane-view current-state contract (exactly four tabs: Maintenance, Projects/Special, Technical, Spare parts; DATA s18.1, API s4.16, D-122). Details: `docs/evidence/P01B/P01B_EVIDENCE.md`.

### Requirement IDs addressed

S18-S29 specified; S02, S03, S07, S08, S09, S11, S15 updated for V2; all mapped to components and acceptance cases in `docs/ARCHITECTURE.md` s15 (94 cases incl. ACC01-ACC05, ZM01-ZM08, SP01-SP04, FAC01-FAC12, FDB01-FDB06, HIS06). Every acceptance case remains NOT RUN.

### Files changed

Modified:
- `docs/ARCHITECTURE.md` (s1-s7, s9-s16; new s17 CMMS connector runtime)
- `docs/DATA_CONTRACT.md` (s1-s9, s11-s13; new s14-s20)
- `docs/API_CONTRACT.md` (s1-s4.15, s5, s7; new s4.16-s4.27)
- `docs/PORTAL_INTEGRATION_PLAN.md` (fourth role and display name only: s2, s3.1-s3.3, s4, s5.2, s7, s8)
- `docs/DECISIONS.md` (D-89..D-128, P01B supersessions, U-29..U-32)
- `docs/IMPLEMENTATION_STATUS.md`, `docs/HANDOVER.md` (this entry)

New:
- `docs/evidence/P01B/P01B_EVIDENCE.md`, `docs/evidence/P01B/contract-coverage-v2.json`
- `tools/p01b/check_contract_coverage_v2.py`

Untouched: `documents/`, `As-bulit drawing/`, `RTG drawings/`, `rtg-workbench/` (another session's work, not read), `docs/UX_SPEC.md` (P02B updates it), prototypes, `F:\CODEX\CICT-ENG_MAIN_PAGE` (read-only `git log/status` only: `47f7bd9`, clean).

### Checks run and results

| Check | Result |
| --- | --- |
| `python -I tools/p01b/check_contract_coverage_v2.py --root F:/CODEX/EQ_MAINTENANCE --out docs/evidence/P01B/contract-coverage-v2.json` | 15/15 passed (first run 14/15 from a checker defect on the `F:x` notation example, fixed in the checker) |
| `python -I tools/p01/check_contract_coverage.py ... --out tmp/p01-coverage-after-p01b.json` | 9/9 passed |
| Mermaid validator on the 5 new or changed diagrams | 5/5 valid (the s17 sequence first failed on semicolons inside messages; fixed) |

Evidence type: source review and scripted document checks only. No application tests, browser verification, target-environment verification or production acceptance exist.

### Key contract decisions (for R02B)

1. Access matrix (DATA s6, s14): twelve features; only the 13 toggleable cells can be stored; the evaluator ignores anything else, so no ceiling can be widened; enforced on API, exports, files and page routes (the SPA shell returns 403, D-93); propagation within 60 s (D-92); audited.
2. Automatic status (DATA s4.2, s15.7): nothing changes until Admin enables it with every seen value mapped (D-97); a correction holds for its Asia/Colombo day, also against a run that started before midnight, and ends at the first successful sync of a later day (D-95); a failed or partial run changes nothing (one transaction per run, D-99); Back to automatic never invents a value (D-96).
3. CMMS connector (DATA s15, ARCHITECTURE s17): login + daily all-job list only, host allow-list, configuration key names only, no raw page storage, single-run app lock, retry/backoff without lockout-risking login retries; fields provisional until P07B (DATA s20).
4. Spare parts (DATA s16): register is the current view of the one installation history; Replacement completion writes it in the same transaction from the line's fields (D-106); direct entries create `baselineRecorded`/`conditionReplacement` events (D-105); predictions computed, never stored; "Not recorded" until recorded.
5. FAC (DATA s17): rolling and lazily created period cycles; due dates in Asia/Colombo calendar months/days from recorded completion dates; completion confirmation; same-day undo of the author's latest update; job-level hold; staged, re-encoded photos; stateless import preview with a hash, locked by the first progress.
6. Read models (DATA s18): crane four tabs with no history; EQ Jobs tab three parts; FAC Dashboard one ETag-revalidated summary for the 60 s poll.

### Open issues and impact

| ID | Issue | Impact |
| --- | --- | --- |
| U-29 | CMMS page structure unknown (ZQ-01..ZQ-13, DATA s20) | Parser, fields and value vocabularies provisional until P07B; not blocking P02B (synthetic data) |
| U-30 | Facility sheet gaps (rows 21, 55, 57 frequency; 80/82; 12; 14; duplicates) | Imported per DATA s17.9 and shown in the preview; Admin completes after import (Q5); not blocking |
| U-31 | U1-C19 "all the projects" read as all **open** special jobs in scope (history stays in Jobs, S07) | Confirm at the U1 repeat; listing completed jobs in the panel would be a scope change |
| U-32 | Outbound HTTPS from the IIS server to CMMS; always-running app pool (D-103) | P12 prerequisites |
| D-02 | .NET 10 SDK still not installed | Blocks P04 only |
| U-13, U-16..U-18, PI-5 | Unchanged P05 rollout items | As before |

No genuinely missing business information blocks the next phase; U-31 is a confirmation for the U1 walkthrough, not a blocker.

### Git

Repository `F:\CODEX\EQ_MAINTENANCE`, branch `main`, base `c27a474`. P01B files are committed by this run as one commit on `main` (not pushed); `rtg-workbench/` and `RTG drawings/` stay uncommitted and untouched.

### Next prompt

**P02B V2 prototype** (Claude Code profile claude-sonnet-5-5, high). It must implement U1-C19 from DATA s18.1 / API s4.16, then R02B, then the U1 repeat.

---

## Repair-U1 round 3 User changes U1-C17..U1-C18 - 22 October 2026

### Runtime record

| Item | Value |
| --- | --- |
| Recommended profile | Codex gpt-6.1-sol, high; Claude Code claude-opus-5-5, high, adaptive thinking (Repair profile; P03 profile inherited) |
| Actual client | Claude Code subagent eq-build-opus-high (delegated by the orchestrator; prompt in `docs/runs/Repair-U1r3-20261022.md`) |
| Actual model / effort | claude-opus-5-5; effort high (per agent definition) |
| Fallback / escalation | None. Run in a Linux cloud container (`/home/user/EQ_MAINTENANCE`, branch `main-xqosal`), no hardware GPU: all browser checks and renders used SwiftShader; PowerShell absent (node/python used); `F:\CODEX\CICT-ENG_MAIN_PAGE` not available and not needed |

### Outcome

Repair complete for U1-C17 (trolley, sheaves, wheels, rope paths to J526A0200 / J526A2100) and U1-C18 (headblock to J526A1200, spreader remodelled) in the P03 model (draft v1 revision 4) and, where it draws these parts, the P02 flat view. Prototype-only, synthetic data; no production code, database, Portal change or deployment. Not committed (orchestrator instruction). U1 was not repeated by this run. Details and proof: `docs/evidence/U1/repair-r3-20261022.md`.

### Change IDs

- U1-C17: open trolley frame and centre body; 4 wheels (one per corner, dia 630 at 2370 / 2070 on the 6300 rails) instead of 8; four sheave shafts at 900 with two dia 1000 sheaves each (sets A/B per rope side, waterside pair staggered 80); trolley-rope equalizer sheaves at the 2560 / 2260 rope lines (new position, 021 proposed); spreader cable reel (new position, 014); main hoist loops per the drawing (4 ropes, 8 falls) and trolley ropes on the J526A2100 1050 / 950 lanes (tip and tail trolley-rope sheaves moved to 1050). Flat view redrawn to the same proportions with four appended template positions. Checks P03 `u1r3-trolley-spreader-content`, P02 `U1R3-C17-C18`; overlays `repair-r3/comparison/trolley-plan-overlay.png`, `trolley-side-overlay.png`.
- U1-C18: headblock per J526A1200 (1210 beam, 1640 box, 2090 guards, sheaves at 1010 / 970, fence to 1670, twistlocks dia 140 at 950); spreader as an STS45-type telescopic spreader (main frame 1300 beam spacing from DT1500F, landing castings under the headblock twistlocks, arms, end beams, twistlocks at ISO 40 ft corners, flippers, power pack). The STS45 drawing is not in the supplied set, so the spreader body is estimated (U-27). Pairs `headblock-end-pair.png`, `headblock-front-pair.png`, `before-after-15-spreader.png`.

Requirement IDs touched (prototype evidence only; acceptance cases remain NOT RUN): S04, S05, S06, S12 (kept keys; removed nonexistent draft positions, D-84), S14, S16; supports VIS01-VIS06, VIS08-VIS10.

### Files changed

Modified:
- Model source/pipeline: `assets/models/source/cict-j526a-sts/build.mjs`, `params.json` (rev 4, new "U1 round 3" parameters, `trolleyWheelPairPitch` removed), `README.md`; `tools/model-generator/generate.mjs` (colour-factor rounding)
- Generated model: `artifacts/models/cict-j526a-sts-scene/1/` (`scene.glb`, `manifest.json`, `provenance.md`, `landmarks.json`, `checksums.json`)
- P02: `artifacts/prototypes/p02-ui/js/preview.js`, `js/fixtures.js`, `css/app.css`, `README.md`
- P03: `artifacts/prototypes/p03-qc-model/README.md`
- Checks/tools: `tools/p02/cdp.mjs`, `tools/p03/cdp.mjs` (Linux Chromium path, `EQ_CHROME`, `--no-sandbox` on Linux), `tools/p02/check_prototype.mjs` (+`U1R3-C17-C18`), `tools/p03/check_model_prototype.mjs` (+`u1r3-trolley-spreader-content`)
- Records: `docs/DECISIONS.md` (D-83..D-88, U-27, U-28, U1 row), `docs/IMPLEMENTATION_STATUS.md`, `docs/HANDOVER.md`

New:
- `tools/u1/capture_u1r3_model.mjs`, `tools/u1/capture_u1r3_ui.mjs`, `tools/u1/compose_u1r3.py`
- `docs/evidence/U1/repair-r3-20261022.md`; `docs/evidence/U1/repair-r3/` (check JSON, model diff, capture logs, `closeups/` 16, `screenshots/` 10, `comparison/` 6)

Untouched: `documents/`, `As-bulit drawing/`, `RTG drawings/`, `mockups/`, `.claude/`, earlier evidence folders. Scratch outputs in `tmp/u1r3-det-a`, `tmp/u1r3-det-b` (git-ignored).

### Checks run and results (after the last change; SwiftShader only)

| Check | Result |
| --- | --- |
| `generate.mjs` x3 | identical GLB sha256 `af9d1338...f9a369` (2,546,744 bytes) and manifest; 54,146 triangles; draw calls 196 (Overall 147, Technical 195) of 200; no landmark failure |
| `validate.mjs` | 26/26, validated |
| `check_bindings.mjs` | 11/11 |
| `tools/u1/model_diff.mjs` | 2 added, 4 removed (`trolley.wheel.*.2`), 0 identity changes |
| `check_model_prototype.mjs --gpu swiftshader` | 41/41 twice on the final model (one earlier run on an intermediate build had 2 click-timing failures, reruns passed; reported in the evidence) |
| `check_no_webgl.mjs` | pass |
| `tools/p02/check_prototype.mjs` | 59/59 |
| `tools/p02/check_contrast.py` | 37 pairs, 0 below threshold |
| captures and comparisons | 16 + 9 + 6 images, reviewed; no console errors (favicon 404 only) |

Evidence type: drawing reading, scripted model checks and headless SwiftShader browser checks with synthetic data. No hardware-GPU, authenticated, target-environment or production verification. SwiftShader orbit 8.9 fps (software rendering, not the reference device).

### Open issues and impact

| ID | Issue | Impact |
| --- | --- | --- |
| U-27 | STS45 spreader drawing not supplied; spreader body estimated from interfaces | Visual; ask the user at the U1 repeat whether to supply it (not blocking) |
| U-28 | Several trolley readings scaled (equalizer Z, reel, sheave height, buffer Z, body width); rope lane grazes the simplified girder box | Visual only |
| D-84 / D-85 | Four nonexistent draft wheel positions removed; sheave sets stay per rope side, per-shaft split proposed for Admin | P06 Admin review |
| Platform | GLB colour factors now rounded, so this Linux build and a Windows rebuild should give the same bytes; not re-verified on Windows in this run | Re-run `generate.mjs` once on the workstation to confirm |
| Perf | No hardware-GPU measurement in this run | Measure on the reference desktop in P11 |
| Earlier | U-19, U-20..U-26, D-61, D-02 unchanged | As before |

No genuinely missing business information blocks the repeat of U1. Question for the user at the walkthrough (optional): supply the STS45 (Bromma) spreader GA if the spreader must match it exactly (U-27).

### Git

Branch `main-xqosal`, HEAD `fdade57`; all round-3 changes were uncommitted at hand-back. Committed on that branch as `4b336e6`, then merged into local `main` (with round 2 records and the SOW V2 draft) on 22 October 2026.

### Next prompt

**U1 user checkpoint, repeated** (user walkthrough of the P02 prototype on port 5312 and the P03 model on port 5313: `node artifacts/prototypes/p02-ui/serve.mjs 5312`, `node artifacts/prototypes/p03-qc-model/serve.mjs 5313`). The user's approval or further changes are recorded in `docs/DECISIONS.md` s4 before P04 starts.

---

## Repair-U1 round 2 User changes U1-C09..U1-C16 - 22 October 2026

### Runtime record

| Item | Value |
| --- | --- |
| Recommended profile | Codex gpt-6.1-sol, high; Claude Code claude-opus-5-5, high, adaptive thinking (P03 profile inherited) |
| Actual client | Claude Code subagent eq-build-opus-high (delegated by the `/eq-phase` orchestrator; prompt logged in `docs/runs/Repair-U1r2-20261022-1003.md`) |
| Actual model / effort | claude-opus-5-5; effort high (per agent definition) |
| Fallback / escalation | None. The run was interrupted once by an API rate limit; the orchestrator resumed it and the work on disk was checked (the user had meanwhile committed the partial work as `1ff226b "EQ_maintanance"`) and completed |

### Outcome

Repair complete for U1-C09..U1-C16 in both the P02 flat view and the P03 3D model (draft v1 revision 3). Prototype-only, synthetic data; no production code, database, Portal change or deployment. The final edits after `1ff226b` are uncommitted (left for the orchestrator). U1 was not repeated by this run.

### Change IDs (details and proof: `docs/evidence/U1/repair-r2-20261022.md`)

- U1-C09: labels never disappear after a tree selection (fallback to the selection's level or tier 1; edge-pinned labels with arrows); flat view gained parts for 07, 13, 16. Checks P02 `U1R2-C09`, P03 `u1r2-labels-persist-after-tree-selection`.
- U1-C10: Reset = whole equipment, labels on, tree folded back, full view (mode and aligned view kept), both views. Checks P02 `U1R2-C10-C11`, P03 `u1r2-reset-whole-equipment`.
- U1-C11: fold icons work both ways on the selected mechanism (flat ancestors expanded only on selection change). Checks P02 `U1R2-C10-C11`, P03 `u1r2-tree-fold-both-ways`.
- U1-C12: load cells as load pins in the main hoist rope-end anchors at the boom tip (J526A2000 Detail I; user's arrows). Close-up `repair-r2/closeups/c12-loadcell-boom-tip.png`.
- U1-C13: girder-tail upper and lower platforms with centre stair and side flights (J526A5000 item 5); mid-air ladder removed. Close-ups `c13-*`.
- U1-C14: apex platform, stay-pin block, guide sheaves, fall-sheave groups, guard frame (top 83.356 m); boom hoist reeving to two boom blocks at Z2/Z3 (J526A2300). Close-ups `c14-*`, side overlay.
- U1-C15: 20 floodlight fittings under the girder and boom edges. Close-ups `c15-*`.
- U1-C16: elevator outboard of landside leg B along the rail with car, door, drive, mast, ties and landings (J526A5100); every location ball replaced by a simple part (19 hotspots, identities unchanged). Close-ups `c16-*`; P03 `u1r2-model-content`, P02 `U1R2-C12-C16`.

Requirement IDs touched (prototype evidence only; acceptance cases remain NOT RUN): S04, S05, S06, S12 (IDs preserved), S16; supports VIS01-VIS06, VIS08-VIS10.

### Files changed (since `da409ca`; most are inside `1ff226b`)

Modified:
- P02: `artifacts/prototypes/p02-ui/css/app.css`, `js/fixtures.js` (5 positions appended), `js/preview.js`, `js/views-equipment.js`, `README.md`
- P03 prototype: `artifacts/prototypes/p03-qc-model/css/p03.css`, `index.html`, `js/app.mjs`, `js/viewer.mjs`, `README.md`
- Model source and pipeline: `assets/models/source/cict-j526a-sts/build.mjs`, `params.json` (revision 3, new "U1 round 2" parameters), `README.md`; `tools/model-generator/lib/scene-builder.mjs` (hotspot part builder), `lib/kit.mjs` (emissive material option)
- Generated model: `artifacts/models/cict-j526a-sts-scene/1/` (`scene.glb`, `manifest.json`, `provenance.md`, `checksums.json`)
- Checks/tools: `tools/p02/check_prototype.mjs` (C30 updated for the new Reset, +3 round-2 checks, arrow-stripping label reader), `tools/p03/check_model_prototype.mjs` (toolbar check updated for the new Reset, transition-aware settle, +4 round-2 checks), `tools/p03/check_no_webgl.mjs` (optional report path), `tools/u1/model_diff.mjs` (`--out`, modes/representation), `tools/u1/capture_u1.mjs` (`--out`, arrow-tolerant label match)
- Records: `docs/DECISIONS.md` (D-73..D-82, U-23..U-26, U1 row), `docs/IMPLEMENTATION_STATUS.md`, `docs/HANDOVER.md`

New:
- `tools/u1/capture_u1r2_model.mjs`, `tools/u1/capture_u1r2_ui.mjs`, `tools/u1/repro_r2_flat.mjs`, `tools/u1/repro_r2_3d.mjs`
- `artifacts/u1r2-captures/` (33 renders)
- `docs/evidence/U1/repair-r2-20261022.md`, `docs/evidence/U1/repair-r2/` (check JSON, model diff, capture logs, `closeups/` 18, `screenshots/` 15, `screenshots-3d/`, `comparison/` 12)

Untouched: `documents/`, `As-bulit drawing/`, `mockups/`, `RTG drawings/` (appeared during the run; not used), P02/P03 phase evidence and round-1 `docs/evidence/U1/repair/` (one P03 evidence file overwritten by a tool default was restored from Git), `F:\CODEX\CICT-ENG_MAIN_PAGE`.

### Checks run and results (after the last change)

| Check | Result |
| --- | --- |
| `generate.mjs` x3 (artifact + `tmp/u1r2-det-a`, `-b`) | identical GLB sha256 `fe35835e...869b` and manifest `8b0cfe74...7568`; 2,196,484 bytes; 46,522 triangles; draw calls 194 all modes (Overall 145 / Technical 193); no landmark failure |
| `validate.mjs` | 26/26, validated |
| `check_bindings.mjs` | 11/11 |
| `tools/u1/model_diff.mjs --base da409ca` | 0 added, 0 removed, 0 identity changes, 37 geometry/label/representation changes |
| `check_model_prototype.mjs` hardware / SwiftShader | 40/40 / 40/40 |
| `check_no_webgl.mjs` | pass |
| `tools/p02/check_prototype.mjs` | 58/58 |
| `tools/p02/check_contrast.py` | 37 pairs, 0 below threshold (edge arrow 6.73:1 computed separately) |
| close-ups, UI screenshots, aligned captures and comparisons | 18 + 14 + 33 + 12 images, no console errors besides a favicon 404; reviewed |

Evidence type: scripted model checks and headless-browser checks on this workstation with synthetic data. Measured: hardware orbit 60.2 fps, usable 697 ms after navigation; SwiftShader 11.7 fps (software rendering, not the reference device). Test expectations changed only where the user changed the behaviour (Reset clears the selection, U1-C10); stated in the evidence s4.

### Open issues and impact

| ID | Issue | Impact |
| --- | --- | --- |
| U-23 | Load-cell hardware not identified on the sheets; boom-tip anchors chosen from the user's arrows | Visual; confirm at the U1 repeat |
| U-24 | Floodlight count/spacing estimated | Visual |
| U-25 | Elevator side re-read from J526A5100 (differs from P03) | Visual; confirm at the U1 repeat |
| U-26 | Apex guard frame, platform extents and fall counts simplified | Visual |
| Perf | SwiftShader orbit below 30 fps; draw calls 194 of the provisional 200 | Measure on the reference desktop in P11; little headroom for more parts |
| Repository | `1ff226b` (user commit) included `RTG drawings/` PDFs (about 24 MB) and the agent config folders; later edits uncommitted | Orchestrator/user |
| Earlier | U-19..U-22, D-61 proposals, D-02 (.NET 10 SDK) unchanged | As before |

No genuinely missing business information blocks the U1 repeat; the user may confirm U-23 and U-25 during the walkthrough.

### Git

Branch `main`, HEAD `1ff226b` (user commit "EQ_maintanance" containing most of this repair); remaining edits (status, handover, evidence report wording, pinned model diff) uncommitted. This run did not commit.

### Next prompt

**U1 user checkpoint, repeated** (walkthrough of the P02 prototype on port 5312 and the P03 model on port 5313; start both servers). The user's approval or further changes are recorded in `docs/DECISIONS.md` s4 before P04 starts.

---

## Repair-U1 User changes U1-C01..U1-C08 - 22 October 2026

### Runtime record

| Item | Value |
| --- | --- |
| Recommended profile | Codex gpt-6.1-sol, high; Claude Code claude-opus-5-5, high, adaptive thinking (P03 profile inherited) |
| Actual client | Claude Code subagent eq-build-opus-high (delegated by the `/eq-phase` orchestrator; prompt logged in `docs/runs/Repair-U1-20261021-2206.md`) |
| Actual model / effort | claude-opus-5-5; effort high (per agent definition) |
| Fallback / escalation | None. The run was interrupted once by an API rate limit; the orchestrator resumed it and the partial work on disk was checked and completed. The prototype servers had stopped and were restarted |

### Outcome

Repair complete for U1-C01..U1-C08 in both the P02 flat view and the P03 3D model (draft v1, revision 2). Prototype-only, synthetic data; no production code, database, Portal change or deployment. Not committed (orchestrator instruction). U1 was not repeated by this run.

### Change IDs (details and proof: `docs/evidence/U1/repair-20261022.md`)

- U1-C01: new ship-to-shore QC icon (P02). Check P02 `U1-C01`.
- U1-C02: compact fleet; heading block removed, status meaning kept in a compact note; whole synthetic fleet on one 1366 x 768 screen. Check P02 `U1-C02`.
- U1-C03: back-reach area, CICT logo (Portal artwork embedded in the GLB, -Z house end wall, Overall only) and stairs in both views. Checks P03 `u1-model-content`, P02 `U1-C03`, validator `decals-embedded-and-not-identities`.
- U1-C04: reeving paths per the J526A00 diagrams, stair tower re-oriented and aligned to J526A5000 / end views, back-reach equipment, machinery-house layout re-read from J526A3000 (boom-hoist motor side, offsets, A/C units, railings, doors, hatch), recognisable equipment shapes. Overlays `repair/comparison/side-overlay.png`, `end-ls-overlay.png`.
- U1-C05: Isolate (was disabled in Overall), Fit (no-op without selection and in aligned views), aligned views (no pan/zoom, no framing, reset left them) fixed. Check P03 `u1-toolbar-controls-work`.
- U1-C06: cab remodelled from J526A3100 with seat and consoles as new positions. Screenshot `repair/screenshots/p03-05-qc02-cabin-parts.png`, close-up in `repair/comparison/site-photo-closeups.png`.
- U1-C07: tier 1 > 2 > 3 clickable drill-down labels in 3D and flat, QC01 and -02. Checks P03 `u1-label-drilldown-q01/q02`, `u1-label-drag-orbits`; P02 `U1-C07`.
- U1-C08: flat gained Isolate machinery house and Labels; same drill-down, sync and content as 3D. Check P02 `U1-C05-C08`.

Requirement IDs touched (prototype evidence only; acceptance cases remain NOT RUN): S02, S04, S05, S06, S07, S12 (IDs preserved), S16; supports VIS01-VIS06, VIS08-VIS10.

### Files changed

Modified:
- P02: `artifacts/prototypes/p02-ui/css/app.css`, `js/fixtures.js` (9 positions appended), `js/preview.js`, `js/util.js`, `js/views-equipment.js`, `js/views-fleet.js`, `README.md`
- P03 prototype: `artifacts/prototypes/p03-qc-model/css/p03.css`, `index.html`, `js/app.mjs`, `js/viewer.mjs`, `README.md`
- Model source and pipeline: `assets/models/source/cict-j526a-sts/build.mjs`, `params.json`, `README.md`; `tools/model-generator/generate.mjs` (texture embedding, decals, revision, shell-based house-length landmark), `lib/kit.mjs` (`texturedQuad`, `stairFlight`, `railing`, alphaTest/texture), `lib/scene-builder.mjs` (`containerDecal`), `validate.mjs` (decal check)
- Generated model: `artifacts/models/cict-j526a-sts-scene/1/` (`scene.glb`, `manifest.json`, `provenance.md`, `landmarks.json`, `checksums.json`)
- Checks/tools: `tools/p02/check_prototype.mjs` (+5 U1 checks), `tools/p03/check_model_prototype.mjs` (+5 U1 checks), `tools/p03/capture.mjs` and `compose_comparisons.py` (output options, `--u1` / `--site u1`; defaults unchanged)
- Records: `docs/DECISIONS.md` (D-65..D-72, U-20..U-22, U1 row), `docs/IMPLEMENTATION_STATUS.md`, `docs/HANDOVER.md`

New:
- `assets/models/source/cict-j526a-sts/textures/cict-logo.png` and `README.md`; `artifacts/prototypes/p02-ui/img/cict-logo.png` (both copied unchanged from the Portal source, read only)
- `tools/u1/capture_u1.mjs`, `tools/u1/model_diff.mjs`
- `artifacts/u1-captures/` (33 renders)
- `docs/evidence/U1/repair-20261022.md`, `docs/evidence/U1/repair/` (check JSON, model diff, 12 comparison images, `screenshots/` 19, `screenshots-3d/` 19, capture logs)

Untouched: `documents/` (including the new user photos, read only), `As-bulit drawing/`, `mockups/`, `.claude/`, P02/P03 phase evidence folders (outputs written to `docs/evidence/U1/repair/` instead; two P03 evidence files overwritten by tool defaults were restored from Git), `F:\CODEX\CICT-ENG_MAIN_PAGE` (read only; `git status` clean).

### Checks run and results (after the last change)

| Check | Result |
| --- | --- |
| `generate.mjs` x3 (artifact + two scratch folders) | identical GLB sha256 `177f9dad...e01a`, 1,714,480 bytes; 38,318 triangles; draw calls Overall 121 / Technical 176; no landmark failure |
| `validate.mjs` | 26/26, validated |
| `check_bindings.mjs` | 11/11 |
| `tools/u1/model_diff.mjs` | 12 added, 0 removed, 0 identity changes |
| `check_model_prototype.mjs` hardware / SwiftShader | 36/36 / 36/36 |
| `check_no_webgl.mjs` | pass |
| `tools/p02/check_prototype.mjs` | 55/55 |
| `tools/p02/check_contrast.py` | 37 pairs, 0 below threshold |
| captures and comparisons (`capture.mjs --u1`, `compose_comparisons.py --site u1`, `tools/u1/capture_u1.mjs`) | 33 + 12 + 19 images, no console errors; side and landside-end overlays reviewed |

Evidence type: scripted model checks and headless-browser checks on this workstation with synthetic data. Measured: hardware orbit 57 fps, usable 265 ms after navigation; SwiftShader orbit 14.9 fps (was 27.9; software rendering, not the reference device).

### Open issues and impact

| ID | Issue | Impact |
| --- | --- | --- |
| U-20 | Logo only on the -Z house end wall (other wall not photographed) | Visual; confirm at the U1 repeat |
| U-21 | U1 photos are AI-processed; P03 site photos no longer in `documents/` | Appearance only |
| U-22 | Cab floor elevation GA vs J526A0200 | Visual only |
| Perf | SwiftShader orbit below 30 fps | Measure on the reference desktop in P11 |
| Repository | Untracked `documents/ChatGPT Image*.png` (user's), `mockups/`, and the new repair outputs are uncommitted | Orchestrator/user commits |
| Earlier | U-19, D-61 proposals, D-02 (.NET 10 SDK) unchanged | As before |

No genuinely missing business information blocks the repeat of U1; no question for the user is pending beyond confirming U-20 during the walkthrough.

### Git

Branch `main`, HEAD `18f03b0`; all Repair-U1 changes are **uncommitted** (orchestrator instruction: do not commit).

### Next prompt

**U1 user checkpoint, repeated** (user walkthrough of the P02 prototype on port 5312 and the P03 model on port 5313; start both servers). The user's approval or further changes are recorded in `docs/DECISIONS.md` s4 before P04 starts.

---

## P03 QC model prototype from drawings - 21 October 2026

### Runtime record

| Item | Value |
| --- | --- |
| Recommended profile | Codex gpt-6-astra, xhigh; Claude Code claude-opus-5-5, high, adaptive thinking |
| Actual client | Claude Code subagent eq-build-opus-high (delegated by the `/eq-phase` orchestrator; prompt logged in `docs/runs/P03-20261021-1541.md`) |
| Actual model / effort | claude-opus-5-5; effort high (per agent definition) |
| Fallback / escalation | None. The first run was interrupted (API connection error) when it started its final check run; the orchestrator resumed P03 in a new run of the same agent, which inspected the partial work on disk, completed it and ran every check once |

### Outcome

P03 complete. A drawing-derived, interactive CICT-J526A-STS model (version 1, draft, not assigned to any real QC) with editable source, deterministic generator, GLB, node manifest, provenance/dimension table, synthetic equipment bindings, an interactive prototype linked from the P02 review flow, aligned drawing comparisons and a performance/fallback report. No production code, database, Portal change or deployment.

### Requirement IDs addressed (prototype evidence only; acceptance cases remain NOT RUN)

S04, S05, S06, S07 (synthetic history), S12 (separate position IDs per equipment for one template), S14 (source-linked parameters, U-01/U-02 shown as conflicts), S16 (keyboard tree, fallbacks, 1366 and 390 px layouts), S17 (reproducible model, measured counters). Supports VIS01, VIS02, VIS03, VIS04, VIS05, VIS06, VIS08, VIS09, VIS10 at prototype level. VIS07 (RTG/ES and unverified QC) remains covered by the P02 prototype only.

### Files changed

New:
- Model source: `assets/models/source/cict-j526a-sts/` (`params.json`, `build.mjs`, `README.md` with build/export instructions and tool versions)
- Generator and validator: `tools/model-generator/` (`generate.mjs`, `validate.mjs`, `lib/kit.mjs`, `lib/scene-builder.mjs`, `package.json`, `package-lock.json`; `node_modules/` is git-ignored and restored by `npm ci`)
- Generated model: `artifacts/models/cict-j526a-sts-scene/1/` (`scene.glb`, `manifest.json`, `provenance.md`, `landmarks.json`, `checksums.json`)
- Prototype: `artifacts/prototypes/p03-qc-model/` (`index.html`, `capture.html`, `css/p03.css`, `js/app.mjs`, `js/viewer.mjs`, `js/data.mjs`, `serve.mjs`, `README.md`, vendored `vendor/three/` 0.186.1 with licence)
- Check/capture tools: `tools/p03/` (`check_model_prototype.mjs`, `check_bindings.mjs`, `check_no_webgl.mjs`, `capture.mjs`, `cdp.mjs`, `alignment.json`, `compose_comparisons.py`)
- Raw renders: `artifacts/p03-captures/` (9 PNG)
- Evidence: `docs/evidence/P03/P03_EVIDENCE.md`, `registration-validation.json`, `binding-validation.json`, `browser-checks-hardware.json`, `browser-checks-swiftshader.json`, `no-webgl-check.json`, `p02-regression-checks.json`, `capture-log.json`, `comparison/` (12 PNG), `screenshots/` (19 PNG)

Modified: `artifacts/prototypes/p02-ui/js/views-equipment.js` ("Open 3D model (P03)" link on QC01/02 detail), `docs/DECISIONS.md` (D-55 to D-64, U-19, notes on U-04/U-05/U-06/U-11), `docs/IMPLEMENTATION_STATUS.md`, `docs/HANDOVER.md`.

Untouched: `documents/` (including the ten new site photos, read only), `As-bulit drawing/`, `mockups/` (not P03 output; not used), `.claude/`, `F:\CODEX\CICT-ENG_MAIN_PAGE`.

### Checks run and results (resumed run, after the last change)

| Check | Result |
| --- | --- |
| `npm ci` in `tools/model-generator` | three 0.186.1 installed from the lockfile |
| `node tools/model-generator/generate.mjs` (plus two runs into scratch folders) | `scene.glb` sha256 `3a4d0ee4...7ce4` and `manifest.json` sha256 `e957d867...44fe` identical in all three outputs; 662,784 bytes |
| `node tools/model-generator/validate.mjs` | 25/25 pass, status `validated`, exit 0 (includes gauge 30 m, overall height 83.356 m and not 63 m, landmarks within 1 %, budgets) |
| `node tools/p03/check_bindings.mjs` | 11/11 pass, exit 0 |
| `node tools/p03/capture.mjs` (Intel UHD 630, headless Chrome 155) | 27 captures, then `python -I -X utf8 tools/p03/compose_comparisons.py` wrote 12 comparison images |
| `node tools/p03/check_model_prototype.mjs --gpu hardware` | 31/31 pass, exit 0 |
| `node tools/p03/check_model_prototype.mjs --gpu swiftshader` | 31/31 pass, exit 0 |
| `node tools/p03/check_no_webgl.mjs` (Chrome with WebGL disabled) | pass, 0 canvases, tree selection works, exit 0 |
| `node tools/p02/check_prototype.mjs http://127.0.0.1:5312/ docs/evidence/P03/p02-regression-checks.json` | 50/50 pass, exit 0 |
| Visual review in the resumed run of the regenerated side, end-ws and top overlays, model close-ups and site-photo close-ups | Linework still coincides (the resumed run changed colours only); end-ls reviewed in the first run only |

Evidence type: source review, scripted model checks and headless-browser checks on this workstation, with synthetic bindings. No authenticated, target-environment or production verification. Performance figures are workstation measurements, not the agreed office reference desktop/LAN.

Measured: 13,656 triangles / 91 draw calls (Overall), 18,384 / 134 (Technical); GLB 647 KiB; 10 s orbit 60.1 fps hardware, 27.9 fps SwiftShader; model usable 301 ms after navigation (hardware, loopback). All within the provisional budgets except that SwiftShader software rendering is below 30 fps (not the reference device).

### Site photos

Ten photos `documents/Image_20261021165608.jpg` to `Image_20261021170007.jpg` appeared during the first run. The resumed run used them for appearance only (D-62): headblock and spreader yellow, walkways/stairs/platforms red, light house on a red deck; `comparison/site-photo-closeups.png` pairs two of them with model close-ups. They were not used for dimensions and were not modified or moved.

### Approximations (summary; full list in evidence s7)

Girder elevation interpretation (U-19); fixed display pose; house position/roof and internal equipment positions scaled, simple shapes; electrical cabinets not identified (U-11); several hotspots with unestablished locations; trolley wheel count and sheave sizes estimated; simplified reeving; lacing pattern and member sections simplified; gantry drive shapes generic; access simplified; spreader from ISO dimensions (U-10); classification proposals for Admin review (D-61); logos, hazard striping and small fittings omitted.

### Open issues and impact

| ID | Issue | Impact |
| --- | --- | --- |
| U-19 | Girder/trolley-rail elevation interpretation (about 1.9 m alternative) | Visual only; labelled; confirm technically when convenient |
| U-10, U-11 | Missing spreader/slip-contact drawings; electrical cabinet identities | Positions stay approximate hotspots |
| D-61 | Classification proposals (012/032 drum brakes, sheaves, 046, 151, 121) | Admin confirms in P06 |
| D-02 | .NET 10 SDK not installed | Blocks P04 only |
| Repository | Untracked `documents/Image_20261021*.jpg` (about 45 MB) and `mockups/` are not P03 output; a blanket `git add -A` would commit them | Orchestrator/user decides whether to track them |

No genuinely missing business information blocks R02; no question for the user is pending.

### Git

Repository `F:\CODEX\EQ_MAINTENANCE`, branch `main`, HEAD `0dbb1c8`; P03 changes are **uncommitted** (left for the orchestrator to commit). Regenerating the model after a commit changes only the manifest's `generator.sourceCommit`/`sourceDirty` fields; `scene.glb` is unaffected.

### Next prompt

**R02 UX and model fidelity review** (read-only, fresh context; Claude Code claude-opus-5-5, high). Start both servers (`node artifacts/prototypes/p03-qc-model/serve.mjs`, `node artifacts/prototypes/p02-ui/serve.mjs`); read `docs/evidence/P03/P03_EVIDENCE.md` first. U1 follows a PASS.

---

## P02 Reviewable UI prototype - 21 October 2026

### Runtime record

| Item | Value |
| --- | --- |
| Recommended profile | Codex gpt-6.1-sol, high; Claude Code claude-sonnet-5-5, high, adaptive thinking |
| Actual client | Claude Code subagent eq-build-sonnet-high (delegated by the `/eq-phase` orchestrator; prompt logged in `docs/runs/P02-20261021-1419.md`) |
| Actual model / effort | claude-sonnet-5-5; effort high (per agent definition) |
| Fallback / escalation | None. The run was interrupted once by an API rate limit and resumed by the orchestrator; the partial work on disk was checked and completed |

### Outcome

P02 complete. A runnable, clearly synthetic interface prototype with connected fleet, QC/RTG/ES equipment, jobs, job record and Admin screens; `docs/UX_SPEC.md`; evidence under `docs/evidence/P02/`. No production code, no Portal or other repository change, no database, no deployment.

### Requirement IDs addressed (design and prototype evidence only; acceptance cases remain NOT RUN)

S02, S03, S05-S09 and S16 as UX; S10 and S11 as screens and permission states; S12 (separate per-equipment positions, shown with two QCs sharing a template); S13 (conflict, atomic completion and retry behaviour demonstrated in simulated rules); S14 (parameter conflicts, protected-drawing wording). Supports VIS06, VIS07, VIS08, OPS01, OPS02, HIS01, HIS02, HIS04, HIS05, JOB03, JOB12, JOB13 at prototype level only.

### Files changed

New: `docs/UX_SPEC.md`; `docs/evidence/P02/P02_EVIDENCE.md`, `automated-checks.json`, `contrast-report.json`, `screenshots/` (70 PNG); `artifacts/prototypes/p02-ui/` (`index.html`, `README.md`, `serve.mjs`, `css/app.css`, `js/*.js` including generated `catalog.js` and `params.js`); `tools/p02/` (`build_catalog.py`, `check_prototype.mjs`, `check_contrast.py`, `cdp.mjs`, `capture.mjs`).
Modified: `docs/DECISIONS.md` (D-45 to D-54), `docs/IMPLEMENTATION_STATUS.md`, `docs/HANDOVER.md`.
Untouched: `documents/`, `As-bulit drawing/`, `tmp/`, `.claude/`, `F:\CODEX\CICT-ENG_MAIN_PAGE` (read only for design tokens). An untracked `mockups/eq-maintenance-demo-20261021/` folder appeared in the workspace during the run; it was not created by P02 (only its folder listing was seen), and was not modified or relied on.

### Checks run and results

| Check | Result |
| --- | --- |
| `python -I tools/p02/build_catalog.py` (asserts 16 main, 43 sub, 41 active, 048/063 inactive, no main 10, 061 Spreader, 062 Headblock, both gantry observations, no overall-height parameter) | passed |
| `node tools/p02/check_prototype.mjs` (Chrome 155 headless, 50 checks) | 50 PASS, 0 FAIL at the last run (after fixing 7 failures found in the first full run: a missing icon text alternative, SVG click in the test driver, dialog Escape handling, focus trap, a duplicate id, skip-link focus and the focus-ring test) |
| `python -I tools/p02/check_contrast.py` | 37 pairs, 0 below threshold (two defects fixed first, see evidence s4) |
| `node tools/p02/capture.mjs` | 70 screenshots, no console errors |

Evidence type: automated checks of a prototype in a real headless browser plus visual review. No target-environment, authenticated, database or production verification exists. Not tested: real devices, touch, screen readers, performance.

### What works in the prototype

Fleet with QC/RTG/ES groups, status counts and filters, search, freshness, table/card layouts; QC detail with ARIA tree, URL-driven selection shared by tree, breadcrumb, assembly buttons and scene, Overall/Technical, fit/reset, work markers, legend, history/technical panel with scoped history and the stale-response guard; RTG/ES and unverified-model states; jobs board and tabs; add/edit/complete/cancel/status forms with validation, conflict and unsaved-changes handling; replacement-position selection; Admin equipment, applicability, catalogue, positions, specifications, bindings preview; Management read-only and EQ Team writer states; loading, empty, invalid, conflict, stale/error, Unreported, non-WebGL states; desktop, tablet and phone layouts.

### Still synthetic or unproven

All data and rules are fixtures held in memory (reload resets); the model area is an SVG placeholder (illustrative heights); no authentication, persistence, protected files, polling, WebGL, performance or device testing.

### Open issues and impact

| ID | Issue | Impact |
| --- | --- | --- |
| UX-1 | `JobSummary` lacks `reopenCount`/`committedLineCount` for explaining the cancel rule before a request | P07 contract note; not blocking |
| D-02 | .NET 10 SDK not installed | Blocks P04 only |
| U1 prompts | Four review questions in UX_SPEC s12 (placeholder acceptability, Management view of Admin, cancelled-work placement, fleet density) | Answer at the U1 checkpoint after R02 |
| Others | Unchanged from P01 (U-01..U-18, PI-5) | none new |

No genuinely missing business information blocks P03; no question for the user is pending.

### Git

Repository `F:\CODEX\EQ_MAINTENANCE`, branch `main`, HEAD `2db3653`; P02 changes are **uncommitted** (left for the orchestrator/user to commit).

### Next prompt

**P03 QC model prototype** (Claude Code claude-opus-5-5, high), then R02 and the U1 checkpoint. Integrate the P03 model into the P02 review flow where practical by replacing `js/preview.js` behind the same selection contract (UX_SPEC s10).

---

## Repair-R01 Contract repair after R01 NEEDS FIXES - 21 October 2026

### Runtime record

| Item | Value |
| --- | --- |
| Recommended profile | Codex gpt-6.1-sol, high; Claude Code claude-opus-5-5, high, adaptive thinking (R01 profile inherited) |
| Actual client | Claude Code subagent eq-build-opus-high (delegated by the `/eq-phase` orchestrator; prompt logged in `docs/runs/Repair-R01-20261021-1403.md`) |
| Actual model / effort | claude-opus-5-5; effort high (per agent definition) |
| Fallback / escalation | None |

### Outcome

Repair complete for all findings of `docs/evidence/R01/review-20261021-1357.md` (blocking F1, plus F2, F3, F4 and the F5 nits, per the user instruction). Documents-only; no application code, Portal file or other repository was changed. R01 was not re-run by this repair.

### Finding IDs and changes

- F1: invariant J6 and reopened-job rules (no EQ Team cancel; Admin cancel only after voiding committed lines; no kind change to repair; no target excluding committed lines; re-completion with zero new lines; CompletedOn vs committed ReplacedOn; `duplicate_position` for a committed position); test cases DATA s5.5; D-43.
- F2: idempotency record re-checked under the job lock before the version check (DATA s5.1 step 3, s8; API s1.5); D-44.
- F3: back-entry limit and Admin date-order re-entry procedure (DATA I2, s5.4); D-42.
- F4: PORTAL_INTEGRATION_PLAN R-3 generalised, R-6 added for `scripts/final-identity-live-deploy.ps1` l.71-74; PI-2, U-17, ARCHITECTURE P-02 updated.
- F5: semantic key frozen from confirmation (DATA and API aligned, 409 `position_key_frozen`); alternate keys declared for every composite FK, SceneBindingEntry tied to its equipment; SOURCE_MAP D-17 -> D-11; stale P01 Git note annotated.

Requirement/acceptance IDs touched (design only, all still NOT RUN): JOB03, JOB05, JOB06, JOB09, JOB12, HIS03, ADM03, VIS05; Portal deployment risk PI-2 (no acceptance ID).

### Files changed

Modified: `docs/DATA_CONTRACT.md`, `docs/API_CONTRACT.md`, `docs/PORTAL_INTEGRATION_PLAN.md`, `docs/ARCHITECTURE.md` (s13 D-42..D-44, s16 P-02), `docs/DECISIONS.md` (D-42..D-44, U-17), `docs/SOURCE_MAP.md` (s5 reference), `tools/p01/check_contract_coverage.py` (decision range D-19..D-44), `docs/IMPLEMENTATION_STATUS.md`, `docs/HANDOVER.md`.
New: `docs/evidence/R01/repair-20261021-1403.md`, `docs/evidence/R01/repair-contract-coverage.json`.
Untouched: `documents/`, `As-bulit drawing/`, `tmp/`, `.claude/`, `F:\CODEX\CICT-ENG_MAIN_PAGE` (read-only, clean at `47f7bd9`).

### Checks run and results

| Check | Result |
| --- | --- |
| `python -I tools/p01/check_contract_coverage.py --root F:/CODEX/EQ_MAINTENANCE --out docs/evidence/R01/repair-contract-coverage.json` | 9/9 passed, exit 0 |
| `python -I tools/p00/validate_mechanisms.py` (regression) | 215/215 passed |
| Mermaid validation of the edited DATA s4.1 diagram | valid |
| Portal `git status --short` | clean |

Evidence type: source review and scripted document checks only. No automated application tests, browser, target-environment or production verification exist.

### Open issues and impact

No new blocking issue. Open items from P01 (D-02, U-13, U-16, U-17, U-18, PI-5, U-01..U-03, U-07, U-08) are unchanged in impact. No question for the user is pending.

### Git

Branch `main`, HEAD `e21e90a`; Repair-R01 changes are uncommitted (left for the orchestrator/user to commit).

### Next prompt

**R01 Scope and architecture review, repeated** (read-only, fresh context; Claude Code claude-opus-5-5, high). P02 follows only after PASS.

---

## P01 Architecture, data, API and authorization contracts - 21 October 2026

### Runtime record

| Item | Value |
| --- | --- |
| Recommended profile | Codex gpt-6-astra, high; Claude Code claude-opus-5-5, high, adaptive thinking |
| Actual client | Claude Code subagent eq-build-opus-high (delegated by the `/eq-phase` orchestrator; prompt logged in `docs/runs/P01-20261021-1314.md`) |
| Actual model / effort | claude-opus-5-5; effort high (per agent definition) |
| Fallback / escalation | None |

### Outcome

P01 complete: four reviewable contract documents plus evidence. No application, Portal or other-repository implementation was edited, as the phase requires.

### Requirement IDs addressed

S01-S17 specified and mapped to owning components and acceptance cases (`docs/ARCHITECTURE.md` s15; all 58 acceptance IDs mapped). No acceptance case executed; all remain NOT RUN.

### Files changed

New:
- `docs/ARCHITECTURE.md`
- `docs/DATA_CONTRACT.md`
- `docs/API_CONTRACT.md`
- `docs/PORTAL_INTEGRATION_PLAN.md`
- `docs/evidence/P01/P01_EVIDENCE.md`
- `docs/evidence/P01/contract-coverage.json`
- `tools/p01/check_contract_coverage.py`

Modified:
- `docs/DECISIONS.md` (D-19 to D-41 added; U-16 to U-18 added; header note)
- `docs/IMPLEMENTATION_STATUS.md` (P01 complete, R01 next, requirement/open-issue notes)
- `docs/HANDOVER.md` (this entry)

Untouched: `documents/`, `As-bulit drawing/`, `tmp/`, `.claude/`, `F:\CODEX\CICT-ENG_MAIN_PAGE` (still `feature/option-b-provisioning-and-login-redesign` / `47f7bd9`), UMMS, PayPrep, Safety repositories (read only).

### Checks run and results

| Check | Result |
| --- | --- |
| `python -I tools/p01/check_contract_coverage.py --root F:/CODEX/EQ_MAINTENANCE --out docs/evidence/P01/contract-coverage.json` | 9/9 passed (first run found VIS05 unmapped; fixed) |
| Mermaid validation of all 7 diagrams | 7/7 valid |
| `dotnet --list-sdks` | 8.0.426 only (.NET 10 SDK still required before P04) |
| Portal and consumer source inspection (read-only) | Recorded in `docs/PORTAL_INTEGRATION_PLAN.md` s1 and s5.1 |

Evidence type: source review and scripted document checks only. No automated application tests, browser verification, target-environment verification or production acceptance exist.

### Key contract decisions (for R01)

1. One ASP.NET Core 10 host serves SPA, `/eq-maintenance/api/v1`, protected files/models and `/eq-maintenance/internal/provisioning`; separate EQ SQL Server database; protected file store outside web roots.
2. Equipment-specific instances and positions with composite foreign keys that include `EquipmentId`, so cross-equipment relationships are impossible in the database.
3. Two position kinds (`serialized`, `quantityLot` with lots); append-only installation events with per-position sequence; corrections may void only the latest event at a position, and new events cannot be inserted before a later one.
4. Completion is one transaction with an idempotency record, row-version checks and `UPDLOCK` on the job and positions.
5. Model contract: semantic node keys, manifest schema, exact-key equipment bindings with explicit Admin remapping, containers separated from coded mechanisms, union-bounds focus, overall/technical modes, fallbacks.
6. Portal onboarding: CictEng.Auth 0.3.0, a disabled registry row delivered by a new Identity migration, gate G1 (every validating consumer on 0.3.0) before enablement, reverse-order rollback, and regression cases RC-1 to RC-17.

### Open issues and impact

| ID | Issue | Impact |
| --- | --- | --- |
| D-02 | .NET 10 SDK not installed | Blocks P04 only |
| U-13 | Deployed `CictEng.Auth` versions unknown | Gate G1 before EQ enablement; not blocking local work |
| U-16 | No path to add a new app to an existing Identity database | P05 item I-5 |
| U-17 | Portal root deploy would delete an EQ child folder | P05 items R-1/R-2 |
| U-18 | access-status ignores the application enabled flag | P05 item PI-6 |
| PI-5 | Safety package bump is outside P05's write boundary | Patch proposal; AUTH07 rollout exit stays unmet until its owner applies it |
| U-01 to U-03, U-07, U-08 | Source conflicts and unknown fleet/applicability | Modelled as data; not blocking |

No genuinely missing business information blocks the next phase; no question for the user is pending. Optional later user decision: enable delegated EQ role administration (D-37, off by default).

### Git

Repository `F:\CODEX\EQ_MAINTENANCE`, branch `main`, HEAD `c326b62`. P01 changes are **uncommitted** (left for the orchestrator/user to commit). (Later note, Repair-R01: P01 was committed as `14e86d1`; this line was accurate when written.)

### Next prompt

**R01 Scope and architecture review** (read-only, fresh context; Claude Code profile claude-opus-5-5, high). If PASS, P02 follows; if NEEDS FIXES, Repair then repeat R01.

---

## P00 Source discovery and implementation plan - 21 October 2026

### Runtime record

| Item | Value |
| --- | --- |
| Recommended profile | Codex gpt-6.1-sol, high; Claude Code claude-opus-5-5, high, adaptive thinking |
| Actual client | Claude Code subagent eq-build-opus-high (delegated by the `/eq-phase` orchestrator; prompt logged in `docs/runs/P00-20261021-1248.md`) |
| Actual model / effort | claude-opus-5-5; effort high (per agent definition) |
| Fallback / escalation | None |

### Outcome

P00 complete. The workspace is documents-only (no app, no Git). No application code or scaffold was created, as the phase requires.

### Requirement IDs addressed

Planning coverage for S01-S17 (`docs/IMPLEMENTATION_PLAN.md` s2). Source validation supporting SRC01-SRC03, SRC05, VIS02 inputs. No acceptance case executed.

### Files created (all new; nothing existing was modified)

- `docs/IMPLEMENTATION_PLAN.md`
- `docs/DECISIONS.md`
- `docs/SOURCE_MAP.md`
- `docs/IMPLEMENTATION_STATUS.md`
- `docs/HANDOVER.md`
- `docs/evidence/P00/P00_EVIDENCE.md`
- `docs/evidence/P00/taxonomy-validation.json`
- `docs/evidence/P00/drawing-register-check.json`
- `tools/p00/validate_mechanisms.py`
- `tools/p00/verify_drawing_register.py`
- `tools/p00/render_drawing_page.py`
- `artifacts/p00-drawing-crops/` (7 PNG crops of drawing pages, about 1.3 MB)

No file in `documents/`, `As-bulit drawing/`, `tmp/`, `.claude/` or the Portal repository was changed.

### Checks run and results

| Check | Result |
| --- | --- |
| `python -I tools/p00/validate_mechanisms.py --out ...` | 215/215 passed, exit 0 |
| `python -I tools/p00/verify_drawing_register.py --out ...` | 38/38 PDFs, 162/162 pages, 0 checksum or page-count mismatches, exit 0 |
| Visual review of 13 key drawing pages and 2 photos | Done; two new source discrepancies (U-02, U-03) |
| Toolchain inventory (dotnet, node, npm, git, sqlcmd, SQL Express, Python libs, Blender) | Recorded in evidence s5 |
| Version facts from Microsoft support policy, NuGet and npm | Recorded in evidence s6 |
| Portal read-only inspection | Shared contract 0.2.1, validator, issuer, registry, provisioning; analysis in plan s5 |

Evidence type: source review and scripted source validation only. No automated application tests, browser verification, target-environment verification or production acceptance exist.

### Key conclusions for P01

1. Runtime: new EQ app on .NET 10 LTS (support to Nov 2028); .NET 8 ends 10 Nov 2026. A .NET 10 SDK must be installed before P04 (only SDK 8.0.426 is present).
2. Frontend: React 19.3 / Fiber 9.8.1 / drei 10.7.9 / three 0.186.1 / Vite 8.3.3 / TypeScript 6.0.3 (TypeScript 7 is incompatible with typescript-eslint).
3. Model pipeline: deterministic TypeScript procedural generator -> GLB + manifest (no Blender/CAD available).
4. Shared token: one multi-audience token; any consumer with an older contract rejects the whole token of a user holding an EQ role. All consumers must accept the new contract before the issuer is allowed to emit EQ claims (plan s5).
5. Taxonomy reference data is correct as supplied. Two parameter conflicts (gantry speed, trolley motor rating) and several interpretation items remain open (DECISIONS s3).

### Open issues and impact

| ID | Issue | Impact |
| --- | --- | --- |
| U-01, U-02, U-03 | Source parameter conflicts | Displayed as conflicts; not blocking |
| U-07, U-08 | Real fleet identifiers and applicability unknown | Admin inputs; synthetic fixtures for development |
| U-13 | Deployed `CictEng.Auth` versions unknown | P05/P12 compatibility matrix; target check needed before rollout |
| U-14 | ASP.NET Core 10 Hosting Bundle on target unverified | P12 prerequisite |
| U-15 | Neighbouring apps on .NET 8 (EOL 10 Nov 2026) | Outside EQ scope; reported to the user |

No genuinely missing business information blocks the next phase; no question for the user is pending.

### Git

The EQ workspace is not a Git repository (no branch/commit). Recommendation D-17: initialise Git at P04 start. Portal repo observed at `feature/option-b-provisioning-and-login-redesign` / `47f7bd9`, unchanged.

### Next prompt

**P01 Architecture and contract design** (Claude Code profile: claude-opus-5-5, high), followed by R01.
