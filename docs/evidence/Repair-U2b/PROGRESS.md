# Repair-U2b progress log (FAC Dashboard TV smoothness)

Run prompt: [Repair-U2b-tv-smoothness-20261124-0226.md](../../runs/Repair-U2b-tv-smoothness-20261124-0226.md). Runtime: Claude Code CLI `claude-opus-5-5` / xhigh.

Task-owned resources (cleanup at the end): LocalDB instance `EqU2bRepair` (created 24 Nov 2026 02:34), scratch `tmp/repair-u2b/` (gitignored; isolated backend artifacts and SPA builds), disposable `EqMaintenanceDisposable_*` databases created and dropped by the P11 harness, harness storage under `%TEMP%\eq-p11-*` (removed by the harness).

| Time (Colombo) | Step |
| --- | --- |
| 24 Nov 02:34 | Read run prompt, Repair-U2 REPORT/probes, FAC Dashboard source and prototype motion. Created `EqU2bRepair` and `tmp/repair-u2b/`. |
| 02:36 | Isolated backend build (`tmp/repair-u2b/out/backend`, 0 warnings) and baseline SPA (`webroot-baseline`, HEAD `fda093c`). |
| 02:39 | Baseline probe `tools/repair-u2b/probe-tv.mjs` reproduced FDB05: TV median 45.6 fps, 19 frames > 50 ms (~350 ms) in 6 windows; paused 56.5 fps / 0. Trace: GPU `DXGISwapChainImageBacking::Present` up to 358 ms, Paint every frame, script 310 ms / 5 s. |
| 02:45 | Ported the prototype transform track into `MovingLane` (`fac/FacDashboardPage.tsx`, `styles/compat.css`). Candidate probe: TV 56.7 fps, 0 long frames (= paused ceiling); normal 1920/1440 56.8 / 0; no Paint per frame. |
| 02:50 | Drivers: P09 dashboard walkthrough and P11 soak read the visible lane offset (scrollTop + track translate); new P09 checks D8b-D8d (wheel, boundary, keyboard focus). Unit tests `fac/laneMotion.test.ts`. P09 dashboards on candidate 51/51. |
| 02:55 | Started a11y audit (candidate) and the N2 heap probe `tools/repair-u2b/probe-n2.mjs` in the background. |
| 02:57 | Prototype screenshots (task server on 5362, stopped after). Behaviour probe `tools/repair-u2b/probe-behaviour.mjs`: candidate 2 6/6; baseline 3/6 (B3 duplicate rows in a short lane, B4 reduced-motion wheel 120 px, B1 TV switch shifts the top row by 0.2 row). Anchor made proportional (candidate 2). |
| 03:00 | a11y on candidate 1: 18/18, but cleanup hung (Chrome exited on `Browser.close` without replying). Stopped the task's own driver/host/browser (ports 5440/5441/9401), dropped `EqMaintenanceDisposable_P11A11y_20261123211958` with AdminCli `drop`, removed its storage and two task Chrome profiles. `tools/p03/cdp.mjs` close made robust (D-367). |
| 03:02 | N2 probe: Fleet before 2.42 MB, first in-route 8.61, last 10.87, Fleet after 8.90, after 5.5 min 8.82. Snapshot diff: 40 sets of three.js `WebGLState` closures retained. Retainer probe: shared `DFG_LUT` DataTexture `dispose` listeners (one per renderer). Fix in `QcViewer.dispose()` (D-368); after fix 0 retained (candidate 3). |
| 03:07 | Isolated validation on the final source: VALIDATION PASSED (backend 390 + 1 optional skip; web 167 incl. 10 new; typecheck, lint, build, bundle guard). Final outputs `tmp/repair-u2b/out/final`. |
| 03:10 | Full 1,920 s TV soak started on the final build (alone). |
| 03:16 | Queued `tmp/repair-u2b/final-runs.sh` (starts when the soak log shows its exit): perf and the final TV probe alone, then a11y + app screenshots, P09 dashboards + behaviour probe, and the N2 heap probe in parallel, then the P10 viewer walkthrough alone. Status lines in `tmp/repair-u2b/final-runs.log`. |
| 03:42 | Soak finished: **10/10 PASS** (1,920 s; T4 median 57.1 fps, min window 52.1, 2 long frames of 4,519; heap 7.42 -> 7.80 MB warm; 31 refreshes, 25 x 304; 6/6 live updates shown). Database dropped, storage removed. |
| 03:45 | Perf (final build) **18/18 PASS**: N2 back on Fleet 7.77 MB < first in-route 8.47 MB (Repair-U2: 8.55 = 8.55); N1 flat (40 created / 39 disposed + 1 live, 183 geometries / 5 textures / 7 programs, 204 JS listeners), in-route slope 41.8 KB/nav (Repair-U2 63.8); B3 cold 0.85-1.31 s, B4 orbit 57.1 fps. |
| 03:47 | Final TV probe: TV median 57.0 / min 55.7 fps, 0 frames > 50 ms (1,706), worst 18.9 ms; paused 57.1; normal 1920 and 1440 57.1 / 0; no per-frame Paint; 286 presents in 5 s, at most 0.6 ms. |
| 03:48 | Claude Code stopped the queue script (system critically low on memory; about 1 GB free of 16 GB, mostly other applications). Not restarted, per the notice. Its running children continued: P09 dashboards **51/51 PASS** (its DB drop failed with 0xC0000142 under memory pressure; dropped by hand with AdminCli). Stopped the optional N2 re-measurement (task ports 5383/5384/9412) during its 5.5-minute wait and dropped its DB; its log already shows Fleet after 8.20 MB < first in-route 8.50 MB (kept as probes/n2-heap-after-partial.log). Only the script's task wrapper had stopped: the script itself survived and later ran its last step (see 03:58). |
| 03:51 | Behaviour probe (final) **6/6 PASS**; a11y (final) **18/18 PASS** (DB drop failed under memory pressure, dropped by hand); app screenshots captured. |
| 03:58 | P10 viewer walkthrough (final) **72/72 PASS** (started by the surviving queue script at 03:52 with ~3.7 GB free). |
| 04:00 | Acceptance matrix regenerated (`EQ_MATRIX_DIR=Repair-U2b EQ_MATRIX_FALLBACK=Repair-U2,P11`): 89 PASS / 6 BLOCKED / 2 NOT RUN / 0 FAIL. Cleanup: 0 databases on `EqU2bRepair`; instance stopped and deleted; task Chrome profiles and storage removed; no task listener. Records updated (REPORT, DECISIONS, HANDOVER, IMPLEMENTATION_STATUS, CLAUDE.md, AGENTS.md). |
