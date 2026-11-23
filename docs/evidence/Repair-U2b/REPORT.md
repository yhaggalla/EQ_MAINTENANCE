# Repair-U2b report (FAC Dashboard TV smoothness, perf N2)

**Outcome: repair completed locally - builder evidence only. FDB05 and VIS10 now PASS; acceptance matrix 89 PASS / 6 BLOCKED / 2 NOT RUN / 0 FAIL (Repair-U2: 87 / 6 / 2 / 2 FAIL). U2 remains NOT APPROVED. Nothing committed; P12 not started.** The independent read-only parity review follows; then the user repeats U2. This report does not pass its own work.

Run prompt: [Repair-U2b-tv-smoothness-20261124-0226.md](../../runs/Repair-U2b-tv-smoothness-20261124-0226.md). Failed report repaired: [Repair-U2 REPORT](../Repair-U2/REPORT.md) and [acceptance matrix](../Repair-U2/acceptance-matrix.md) (FAIL FDB05, VIS10). Decisions D-365..D-368. Progress log: [PROGRESS.md](PROGRESS.md). Acceptance matrix: [acceptance-matrix.md](acceptance-matrix.md).

## Runtime record

| Stage | Client | Model / effort | Notes |
| --- | --- | --- | --- |
| 24 Nov 2026, 02:26-04:10 Colombo | Claude Code CLI (terminal session started by the orchestrator) | `claude-opus-5-5` / xhigh (stated by the user for this session; pack Repair default high) | Single session; no subagent, fallback or escalation. At 03:48 Claude Code stopped the queued final-run script for low system memory (see Checks) |

## Items

| Item | Outcome | Evidence |
| --- | --- | --- |
| FDB05 (soak T4, required) | **Fixed.** Cause: per-frame repaint of the restyled lanes scrolled by `scrollTop` and slow GPU presents. The prototype's transform track is ported (D-365); behaviours kept and aligned with D-188 (D-366). Final soak 10/10: T4 median 57.1 fps, minimum window 52.1 fps, 2 long frames of 4,519 (Repair-U2: 47.6 / 38 / 32-40) | [tv-soak/result.json](tv-soak/result.json), [probes](probes) |
| VIS10 (perf N2, investigate) | **Real cause found and fixed (D-368)**: each disposed QC viewer stayed reachable through three.js's shared `DFG_LUT` texture. N2 check unchanged; final perf 18/18 with N2 7.77 MB back on Fleet < 8.47 MB first in-route (Repair-U2: 8.55 = 8.55) | [perf/result.json](perf/result.json), [probes/n2-heap.json](probes/n2-heap.json), [probes/n2-retainers-before.json](probes/n2-retainers-before.json), [probes/n2-retainers-after.json](probes/n2-retainers-after.json), [probes/n2-heap-after-partial.log](probes/n2-heap-after-partial.log) |

## FDB05: cause and fix

**Reproduced** on a task-owned environment with the Repair-U2 build (HEAD `fda093c`), hardware-GPU headless Chrome at 1920x1080, using the soak's own 5-second frame window ([probes/baseline-tv.json](probes/baseline-tv.json), `tools/repair-u2b/probe-tv.mjs`; six TV windows, three per normal width, two paused):

| Build | TV median / min fps | Frames > 50 ms (frames) | Worst frame | Normal 1920 / 1440 median fps | Paused (control) |
| --- | --- | --- | --- | --- | --- |
| Baseline `fda093c` | 45.6 / 41.7 | 19 (1,354) | 372 ms | 45.1 / 42.2 | 56.5 fps, 0 |
| Transform track (candidate 1) | 56.7 / 56.6 | 0 (1,703) | 19.2 ms | 56.8 / 56.8 | 56.8 fps, 0 |
| Final build ([probes/final-tv.json](probes/final-tv.json)) | 57.0 / 55.7 | 0 (1,706) | 18.9 ms | 57.1 / 57.1 | 57.1 fps, 0 |

The paused control runs at 56.5-57.1 fps with 0 long frames in every build on this machine today (P11 measured 60 fps), so about 57 fps is this headless display's ceiling, not a limit of the app.

**Cause.** 5-second Chrome traces of the moving TV board: with the restyled lanes scrolled by `scrollTop` on the U1 `overflow: hidden` lane (not a composited scroller), every frame repainted and re-layerized each lane (Paint 164 times in 5 s; 311 ms of script in rAF callbacks, mostly the per-frame row-anchor scan), and the GPU process presented only 82 frames in 5 s (`DXGISwapChainImageBacking::Present` 1,083 ms in total, up to 358 ms each), which are the ~350 ms frames the soak counted. Main-thread work stayed light, confirming Repair-U2's open question 5 (raster/compositing, not script). Paused: 4 paints, no slow presents.

**Fix (D-365).** The prototype's track is ported into the React `MovingLane` (`src/eq-web/src/fac/FacDashboardPage.tsx`): the `.lane-track` (list plus inert loop copy; `will-change: transform` from the U1 stylesheet) moves with `translateY`; the lane viewport no longer scrolls while the board moves. Geometry (row tops, loop period, view height) is measured after a commit and on resize (ResizeObserver), never per frame, so a frame only writes the transform. Same trace on the final build: no per-frame paint, 286 presents in 5 s at most 0.6 ms each, 28 ms of script in rAF callbacks.

**Behaviours kept or aligned (D-366, UX_SPEC s63).**

| Behaviour | Evidence on the final build |
| --- | --- |
| Lane order, continuous movement, Pause freezes, conditional refresh (304) keeps positions and layout, ETag 304 without body | P09 dashboards D3, D5, D6, D7, D8 |
| Wheel moves only the hovered lane while paused and the page does not scroll with it; stops at the lane top; keyboard focus brings a hidden row fully into view | P09 D8b, D8c, D8d (new) |
| Static view removes the moving copy and scrolls natively; filters, KPI focus, deep links and Escape; reduced-motion note and 8-second page flip; phone combined list without auto-scroll; TV mode; stale warning on a failed refresh | P09 D9, D10, D11, D11a, D12, D13, R2, T1 |
| A TV switch and a refresh with changed data keep each lane's top-edge row; a short filtered lane shows each job once and does not move; reduced-motion wheel moves a whole page; hover pauses and leaving resumes | Behaviour probe 6/6 ([probes/behaviour-final](probes/behaviour-final/result.json), `tools/repair-u2b/probe-behaviour.mjs`); the baseline build failed B3 (job shown twice in a short lane), B4 (wheel moved 120 px instead of a page) and B1 (top row shifted by 0.2 of its height) ([probes/behaviour-baseline](probes/behaviour-baseline/result.json)) |
| Live updates within one refresh, no memory growth, 200/304 refresh, session refresh, no exceptions over 32 minutes | Soak T3, T5-T8, Z1 |
| Accessibility: static accessible list, visible focus in view, reduced motion | a11y K5, A1-A7 (FAC Dashboard 0 issues at 1920, 1366, tablet and phone widths) |
| Look unchanged against the prototype | [screens/app](screens/app) vs [screens/prototype](screens/prototype) (`fac-dashboard.png` 1440x900, `fac-dashboard-tv.png` 1920x1080; app data are the synthetic fixtures, so counts differ by design) |

## VIS10 / perf N2: investigation and fix

N2 requires that, after 40 in-app QC navigations, the heap back on Fleet is **below the first in-route sample** (equipment page after five navigations). Repair-U2 measured 8.55 MB = 8.55 MB.

1. **Basis** ([probes/n2-heap.json](probes/n2-heap.json), `tools/repair-u2b/probe-n2.mjs`: the perf driver's navigation sequence plus Fleet samples before and after, candidate 1): Fleet before any navigation 2.42 MB (the lazy viewer chunk not yet loaded), first in-route 8.61 MB, last in-route 10.87 MB, Fleet after 8.90 MB, Fleet 5.5 minutes later (TanStack Query default cache lifetime) 8.82 MB. 0 canvases in the DOM, 0 live viewers, 0 viewer listeners, 40 created / 40 disposed, no detached DOM nodes.
2. **Snapshot diff (Fleet before -> after).** Besides the loaded viewer code, 40 sets of three.js `WebGLState` buffer closures (`setMask` / `setLocked` / `setClear` x 120) and 40 closure scopes were still reachable, one per visited viewer, also after the cache lifetime: a real per-visit retention, not a measurement artefact.
3. **Retaining path** ([probes/n2-retainers-before.json](probes/n2-retainers-before.json), `tools/repair-u2b/probe-n2-retainers.mjs`, 10 visits): GC root -> lazy viewer module scope -> three.js `DataTexture` named `DFG_LUT` -> `_listeners.dispose[i]` -> a renderer's texture-dispose closure -> that renderer's `WebGLState` and `WebGL2RenderingContext`. three.js 0.186 keeps one module-level DFG LUT for all renderers (`getDFGLUT()`); every renderer that uploads it subscribes a `dispose` listener that `renderer.dispose()` never removes.
4. **Fix (D-368).** `QcViewer.dispose()` (`src/eq-web/src/qc/viewerCore.ts`) collects the shared texture through its renderer's material uniforms (`sharedRendererTextures`) before releasing the materials and dispatches `dispose` on it after `renderer.dispose()`. Every subscribed renderer drops its copy and unsubscribes; a live renderer re-uploads the 16x16 table on its next frame. After the fix ([probes/n2-retainers-after.json](probes/n2-retainers-after.json), 10 visits): 0 `WebGLState` closures (was 30), no texture holding renderer dispose listeners (was 10 on `DFG_LUT`), no `WebGL2RenderingContext` instance retained.
5. **After the fix (final build).** Perf driver 18/18: N2 back on Fleet 7.77 MB < first in-route 8.47 MB; N1 flat (183 geometries, 5 textures, 7 programs, 6 viewer listeners, 204 JS listeners; 40 created / 39 disposed + 1 live); in-route slope 41.8 KB per navigation (Repair-U2: 63.8, still released on leaving). The re-run of the N2 probe on the final build ([probes/n2-heap-after-partial.log](probes/n2-heap-after-partial.log)) reached Fleet after 8.20 MB < first in-route 8.50 MB (before the fix 8.90 > 8.61) before I stopped it during its 5.5-minute wait to relieve memory pressure (see Checks). The N2 criterion is unchanged.

## Checks (actual results, final build)

All final runs used isolated outputs (D-352) under `tmp/repair-u2b/out/final` (backend `--artifacts-path`, SPA `--outDir`), the task-owned LocalDB instance `EqU2bRepair`, one marked `EqMaintenanceDisposable_*` database per run, task ports only, headless Chrome resolving loopback only.

| Check | Result |
| --- | --- |
| Isolated validation ([log](logs/validate-final.log)) | **VALIDATION PASSED**: build 0 warnings / 0 errors; Domain 58/58, Application 35/35, SharedAuthCompatibility 14 + 1 optional live-issuer skip, Architecture 10/10, API/SQL integration 273/273 (`EQ_REQUIRE_SQL=1`); web typecheck, lint, **167/167** unit tests (157 + 10 new: `fac/laneMotion.test.ts` 8, `qc/sharedTextures.test.ts` 2), build and bundle guard (5 files, 0 failures) |
| FAC Dashboard TV soak, 1,920 s actual ([result](tv-soak/result.json), [log](tv-soak.log)) | **10/10 PASS.** T4: 16 windows, median 57.1 fps, minimum window 52.1 fps, worst p95 18.3 ms, 2 long frames of 4,519 (0.04 %; single frames of 456 ms at 973 s and 369 ms at 1,694 s). T3: heap 4.99 MB at start, 7.42 -> 7.80 MB warm (11.2 KB/min), DOM nodes <= 10,172, listeners <= 541. T5: lanes moved between all 61 consecutive samples, no stale warning. T6: 31 refreshes (6 x 200, 25 x 304; 304 median 344 bytes on the wire), median 3.6 ms. T7: 6/6 live FAC updates shown 35-65 s after the write. T8: 5 session refreshes, all 204, no foreign request. Z1: no browser exceptions |
| P09 FAC dashboard walkthrough ([result](walkthroughs/dashboards/result.json), [log](walkthroughs/dashboards.log)) | **51/51 PASS** (48 earlier checks + D8b-D8d). Its database drop failed under memory pressure (AdminCli exit 0xC0000142) and was dropped by hand with AdminCli `drop` |
| Behaviour probe ([final](probes/behaviour-final/result.json)) | **6/6 PASS** (baseline build 3/6) |
| Final TV probe ([final-tv.json](probes/final-tv.json)) | TV 57.0 fps median, 0 long frames, worst 18.9 ms; normal 1920/1440 57.1 fps |
| Performance driver ([result](perf/result.json), [log](perf.log)) | **18/18 PASS**: representative set 62 equipment / 1,860 jobs / 120 replacements; read models p95 within budget; 304 revalidation; Overall scene within triangle/draw-call budgets; cold usable model 0.85-1.31 s; ten-second orbit 57.1 fps; idle 0 frames; N1/N2 as above; missing/corrupt model handled; same-origin only |
| Accessibility audit ([result](a11y/result.json), [log](a11y.log)) | **18/18 PASS** on 48 page/viewport combinations including the FAC Dashboard at four widths (0 issues, 0/721 contrast failures, Tab walk 30 steps with visible in-view focus). Its database drop also failed under memory pressure and was dropped by hand. A first run on candidate 1 also passed 18/18 but hung in cleanup (D-367 tooling fix) |
| P10 QC viewer walkthrough ([result](walkthroughs/qc-viewer/result.json)) | **72/72 PASS** (regression for the viewer dispose change: Overall/Technical, selection, labels, tree, workbook checks at desktop and phone width, WebGL-disabled, context loss, hardware GPU) |
| Acceptance matrix ([acceptance-matrix.md](acceptance-matrix.md)) | 97 permanent cases: **89 PASS, 6 BLOCKED, 2 NOT RUN, 0 FAIL** (same BLOCKED/NOT RUN cases as P11 and Repair-U2). Unchanged walkthroughs are read from Repair-U2 (67 references marked "Repair-U2, not rerun"); the release scan (OPS05) from P11 |
| Visual comparison | App and prototype FAC Dashboard normal (1440x900) and TV (1920x1080) captured on the final build and a task-served prototype (port 5362); same layout, KPI order, lanes, ticker and bottom cards |

**Memory-pressure stop.** At 03:48 Claude Code stopped the queued final-run script because the machine was critically low on memory (about 1 GB free of 16 GB, mostly other applications). I did not restart it. Its already-running children finished (P09 dashboards, behaviour probe, a11y, screenshots, and the last queued step, the P10 viewer walkthrough, which the surviving script started at 03:52 with about 3.7 GB free). Two AdminCli database drops failed with 0xC0000142 during that window and were completed by hand. I stopped the optional N2 re-measurement (its partial log is kept). An optional extra probe for the two isolated soak frames was not run.

## Driver and harness updates (D-367)

- `tools/p11/tv-soak.mjs`: only the T5 lane sample changed, to the visible lane offset (viewport `scrollTop` minus the track's `translateY`; equal to `scrollTop` on the earlier build). With a `scrollTop`-only read a moving transform lane reads as frozen. T4 (frame window, median >= 50 fps, every window >= 30 fps, long frames < 2 %), its 2-minute cadence, the hardware GPU and the 1920x1080 TV viewport are unchanged.
- `tools/p09/dashboard-walkthrough.mjs`: D5, D6, D7, D12 and D13 read the same visible offset; new D8b-D8d (wheel, top boundary, keyboard focus). No assertion removed.
- `tools/p03/cdp.mjs`: pending calls fail when the browser connection closes, and `close()` waits at most 3 s for `Browser.close`. The first a11y run passed 18/18 but hung in cleanup because Chrome exited without answering; that run's processes, database, storage and browser profile were then cleaned by hand (PROGRESS).
- `tools/p11/acceptance-matrix.mjs`: `EQ_MATRIX_FALLBACK` (ordered evidence folders for result files not rerun), `EQ_MATRIX_DATE`, `EQ_MATRIX_LOCALDB`, per-folder failure and remaining-issue notes; with the defaults the Repair-U2 matrix regenerates byte-identically (checked after every change).
- New task probes `tools/repair-u2b/probe-tv.mjs`, `probe-behaviour.mjs`, `probe-n2.mjs`, `probe-n2-retainers.mjs`.

## Open questions (with recommendation)

1. **Wall-display PC (OPS03 hardware).** All smoothness numbers are from the development laptop's headless Chrome (ceiling about 57 fps today). Recommendation: during P12, run the FAC TV board for 30 minutes on the wall-display PC and browser (or `tools/repair-u2b/probe-tv.mjs` against a local host there); OPS03 stays BLOCKED until then.
2. **Two isolated long frames in the soak** (456 ms and 369 ms, 2 of 4,519; T4 passes). Not seen in 60 seconds of moving-board probe windows on the final build; the 973 s window followed a live-update refresh. Recommendation: watch for a visible hitch on data refreshes on the wall-display PC; if one shows, skip re-rendering unchanged rows (memoised rows) in a later repair.
3. **FAC lane keyboard model (parity observation, not changed).** The prototype gives each lane one roving Tab stop with Up/Down/Home/End (`views-fac.js` `laneKey`/`setRoving`; UX_SPEC s38 "keep keyboard roving focus"); the working app keeps every row in the Tab order, as before this repair. The Repair-U2 parity audit does not list it. Recommendation: the parity reviewer confirms; if required, port it in a follow-up repair (affects the a11y Tab walk and P09 drivers).
4. **three.js workaround.** The D-368 release relies on three.js internals (the `dfgLUT` material uniform). Recommendation: on any three.js upgrade, rerun `tools/repair-u2b/probe-n2-retainers.mjs` (expects 0 retained `WebGLState` closures); no upstream report was made (no external contact).
5. **N2 basis.** N2 now passes with a 0.70 MB margin, but compares two different pages (Fleet after vs equipment page). Recommendation: keep N2 unchanged; a later P11-style run may add a Fleet-before / Fleet-after comparison as an extra check (not added here).
6. Repair-U2 open questions 1-3 and 6 (original U2-C03 failure, Technical data conflict rule, sample population, workbook-group framing) are unchanged.

## Steps for the user's running preview (not executed)

The preview's EQ host runs from this repository. After the orchestrator commits:
1. `cd F:\CODEX\CICT-ENG_MAIN_PAGE` and run `./scripts/portal-local.ps1 stop`.
2. `cd F:\CODEX\EQ_MAINTENANCE\src\eq-web` and run `npm run build:host` (rebuilds the SPA into the host `wwwroot`).
3. Back in the Portal repository run `./scripts/portal-local.ps1 start -WithEq` (rebuilds the EQ host; Repair-U2b adds no migration; Repair-U2's `20261123101518_TechnicalDataRecordedValues` is applied if the preview has not been refreshed since Repair-U2).
4. The Identity seed sets EQ to disabled on every start: enable it again under Portal Admin > Applications (roles are kept).
5. Sign in at `http://127.0.0.1:5174`, open FAC Dashboard and TV mode, and repeat the U2 walkthrough.

## Resources

Task-owned only: LocalDB instance `EqU2bRepair` (created 02:34; every run's database dropped, three of them by hand with AdminCli `drop` after a hung cleanup or a memory-pressure failure; instance stopped and deleted at 04:00, 0 databases before deletion), scratch `tmp/repair-u2b/` (gitignored: isolated builds about 880 MB, logs, state; contains no secret but runtime configuration - do not commit), harness storage under `%TEMP%\eq-p11-*` / `eq-p09-*` / `eq-p10-*` (removed), task Chrome profiles created today (removed; older `eq-p03-chrome-*` folders from 19-22 November sessions left untouched), prototype task server on 5362 (stopped). No task listener or process remains. Never touched: the user's Portal preview ports 5174/5180/5310 (not running), prototype port 5312, `EqMaintenanceDisposable_Local` and its storage, the repository API `bin/obj/wwwroot` (no file newer than the run prompt), Repair-U2's `EqU2RepairCodex` instance, the Portal repository, `documents/`, `As-bulit drawing/`, `artifacts/prototypes/p02-ui` (served read-only). No commit, push, deployment, IIS change, package publication, shared/production SQL or external request.
