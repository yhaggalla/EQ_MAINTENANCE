# P09 report - real-data Fleet, equipment detail and FAC Dashboard

22 November 2026. **Outcome: COMPLETE locally, builder verification only.** No independent review (R04 pending), no target-environment or production acceptance. All changes are **uncommitted** on `main` at base `9038dbf`.

## Runtime record

- Main work: separate Codex CLI, runner-declared `gpt-6.1-sol`, effort high (prompt `docs/runs/P09-cli-20261122-153954.md`, started 15:39 Colombo). It stopped changing files at about 16:07 without records or a final report; its third browser run (10:36 UTC) was cut off after E2 and left database `EqMaintenanceDisposable_P09Walk_20261122103642` and its temp store, both removed in this completion run.
- Completion: Claude Code CLI, `claude-opus-5-5`, effort high (prompt `docs/runs/P09-complete-20261122-1845.md`). Pack recommendation for P09: Codex `gpt-6.1-sol` high / Claude Code `claude-sonnet-5-5` medium. No fallback or escalation.

## What P09 delivers

- **Fleet** (`src/eq-web/src/fleet/FleetPage.tsx`, `FleetRead`): QC/RTG/ES groups, five KPIs (Active, Ready %, Ready count, Long term isolated EQ, Spare parts overdue with type breakdown), type/status/register(active, retired lookup, include retired)/search filters in the URL, Cards/Table, manual status badge with icon, legend, recorded duration and since time, reason, Overdue n tag, open special jobs, synthetic-fixture tag, freshness/stale state, 60 s refresh (setting), Pause, active-Isolated 2.5 s pulse only, Fleet TV mode (added in completion, D-330). SVG type silhouettes, no canvases.
- **Equipment detail** (`EquipmentPage.tsx`): real mechanism tree (collapsed drawer, search, open-job counts), equipment-specific positions, record-first 3D-unavailable view, right panel with Spare part status (default) / Projects/Special / Technical, current installation, specifications with source observations and protected source documents, Open in Jobs to the scoped history, Update status / Update condition links for writers. URL selection contract for P10 (D-326/D-327).
- **FAC Dashboard** (`FacDashboardPage.tsx`, `FacDashboardRead`): seven KPI cards without Completed (status cards filter via `focus`), three discipline lanes with completion rings moving continuously, ticker, latest-proof carousel with protected thumbnails, 8-week due load and 4-week completion trend with data tables, TV mode, Pause, reduced-motion page flip, static accessible list, URL filters, phone combined list, 60 s refresh with ETag revalidation and visible stale state, read-only dashboard job detail route.
- Status and spare-part lists now take filters from the URL so the Fleet/equipment links deep-link.

## Completion run: findings and fixes

1. **Fleet TV mode missing** (accepted U1-C28; AM11, MANAGEMENT_SCOPE request 8). Added (D-330) with unit tests and browser T3/T4.
2. **Filter change replaced the whole Fleet/FAC page with a loading state**, so the filter toolbar disappeared mid-change (browser S2 aborted with "No field Equipment type"). Fixed with `keepPreviousData` (D-331) plus a unit regression.
3. **Ticker showed raw kind codes** (`progress`, `hold`) and had no new-entry highlight. Labels and a 4 s highlight added (D-329); the hh:mm extraction from `colombo()` uses characters 11-16.
4. FAC TV mode now also exits on Escape. Walkthrough header comment corrected; FAC TV (T1) kept immediately before the optional soak, and T2 asserts it is on the FAC Dashboard in TV mode.
5. Recorded, not changed: `GET /fleet` has no ETag (D-332); fixtures have no active scene binding so every QC shows the honest fallback until P10.

Codex work verified as correct and kept: read models, endpoints, policies, ETag for the dashboard, lanes/motion, stale handling, selection contract, tests.

## Checks (actual results)

| Check | Result |
| --- | --- |
| `tools/validate.ps1` | Refused by the permission system (PowerShell with ExecutionPolicy Bypass); every step run individually below |
| `dotnet build Cict.EqMaintenance.sln --nologo -v q` | PASS, 0 warnings, 0 errors (`final-build.log`) |
| `dotnet test --solution Cict.EqMaintenance.sln --no-build` | 376 total, 375 passed, 1 skipped (existing live-issuer skip), 0 failed (`final-backend-tests.log`) |
| P09 integration tests (`--filter-namespace ...P09`) | 15/15 passed (`final-p09-integration.log`): FleetReadTests 10 (incl. theory rows), FacDashboardTests 5 |
| Web typecheck / lint / vitest / build:host / check:bundle | PASS / PASS / 136/136 / PASS / PASS (`final-web.log`) |
| `node tools/p09/dashboard-walkthrough.mjs docs/evidence/P09/browser` | **47/47 PASS** (`browser/result.json`, `browser-final.log`, 24 screenshots); database dropped, storage removed. One earlier completion-run attempt stopped at S2 (24/25) and led to fix 2 |
| TV soak (`P09_SOAK_SECONDS=1800`, `browser-soak/`) | 48/48 PASS with the final script, including T2 FAC TV 30 minutes with bounded heap/listeners/DOM (see below) |
| Codex runs (kept) | `backend-full.log` 375/1 skip, `web-tests-third.log` 132/132, browser attempts 1-2 aborted on 201-vs-200 expectations (script fixed by Codex), attempt-2 failure files renamed `browser-attempt-2-*` |

## TV soak

Final script with `P09_SOAK_SECONDS=1800` (`browser-soak/result.json`, `browser-soak.log`): **48/48 PASS**, all 47 checks again plus T2. T2 ran 30 minutes on `/eq-maintenance/fac/dashboard?tv=1` with the TV body class at 1920x1080, with 60 s refreshes running. From 60 s to 1774 s: JS event listeners 414 -> 414, DOM nodes 7744 -> 7744, documents 1 -> 1, JS heap used 6.40 MB -> 6.77 MB (+5.8 %, within the 25 % + 2 MB bound). Database dropped and storage removed.

The first soak in this run (`browser-soak-misplaced/`, 48/48) is **not** FDB05 evidence: the Fleet TV checks I added came before it, so it measured the normal Fleet page (386 nodes). I reordered the script so FAC TV (T1) runs immediately before the soak, made T2 assert the page, and ran it again.

## Open issues and limits

- R04 independent review not done; no target-environment, IIS, shared SQL or production check.
- QC 3D viewer, scene picking and renderer counts on detail are P10; fixtures have no active scene binding.
- `GET /fleet` ETag deferred (D-332). FAC status-change glow and hover/focus pause are code-reviewed, not browser-asserted. No screen-reader run. Vite chunk-size / Three CJS warnings remain.
- Development fixtures are clearly synthetic; the supplied FAC list is the only real data used.

## Cleanup

All four disposable walkthrough databases of this run (two walkthroughs, two soak runs) dropped by the script, plus the leftover Codex database; temporary storage removed; ports 5406/5407/9366 free afterwards; port 5312 (user prototype) untouched. No secrets in evidence.

## Next prompt

**P10** (QC viewer and drill-down), after parent verification and commit of P09. Do not self-pass R04.
