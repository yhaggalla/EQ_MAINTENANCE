# P11 Acceptance, accessibility and measured performance — 23 November 2026

**Outcome: COMPLETE locally (builder verification only).** Required local behaviour works on the evaluated candidate. All 97 permanent acceptance cases are mapped in the [acceptance matrix](acceptance-matrix.md) with actual evidence: **89 PASS (local case), 6 BLOCKED, 2 NOT RUN, 0 FAIL**; wider target/manual portions stay BLOCKED or NOT RUN and are not converted into passes. No independent review, target-environment, production or user acceptance is claimed. **Next: U2 user checkpoint** (the user walks through the minimum demonstration script), then P12.

**Runtime:** Claude Code CLI, model `claude-opus-5-5`, effort high (as stated by the user in the session's first message; exact prompt `docs/runs/P11-20261123-1016.md`). Pack recommendation for P11: Codex `gpt-6.1-sol` high / Claude Code `claude-opus-5-5` high — matches. No fallback, escalation or subagent.

**Candidate:** `main` at `cfb8918` plus the uncommitted P11 changes listed in [changed-files.txt](changed-files.txt). The orchestrator commits.

## 1 Environment and a deviation that matters

| Item | Value |
| --- | --- |
| Machine | Development laptop: Intel Core i7-8750H (12 logical cores), 15.8 GB RAM, Intel UHD Graphics 630, Windows 11 (NT 10.0.26300). **Not** the agreed office desktop. |
| Browser | Chrome 158.0.8127.36, headless=new; ANGLE Direct3D11 hardware GPU for the viewer budgets and the TV soak; SwiftShader / WebGL-disabled profiles for fallback and accessibility runs |
| App | Real EQ host (Debug build) on loopback, unchanged authentication pipeline; shared HttpOnly cookie signed by a **local test issuer stand-in**, real CSRF and Origin; real provisioning endpoint |
| SQL | Task-owned LocalDB instance `EqP11Probe` (SQL Server 2016 LocalDB 13.0.1601), one marked `EqMaintenanceDisposable_*` database per run, dropped by each run; instance deleted at the end |
| Data | Synthetic only: AdminCli `seed-fixtures` (SYN-*), the supplied 114-job FAC list through Admin preview/confirm, and the P11 representative set below |

**Deviation (D-346):** the user's own `MSSQLLocalDB` process was serving their running local Portal/EQ environment (ports 5174/5310) and was not reachable from this agent session (`sqlcmd`/AdminCli login timeout; `sqllocaldb` reported it Stopped while the process ran). Stopping it would have disrupted the user's environment, so the fixtures and drivers gained an optional `EQ_LOCALDB_INSTANCE` (LocalDB names only, default unchanged, disposable guard unchanged) and every SQL suite ran with `EQ_REQUIRE_SQL=1`, which turns an unavailable database into a failure instead of a skip. The user's environment, port 5312 and the Portal repository were not touched.

## 2 Commands and results

All commands from the repository root with `EQ_LOCALDB_INSTANCE=EqP11Probe`.

| # | Command | Result |
| --- | --- | --- |
| 1 | `EQ_REQUIRE_SQL=1 tools/validate.ps1` (baseline, before changes) | PASS: build 0 warnings; **388 passed / 1 skipped** (optional live-issuer test, `EQ_P05_LIVE_TOKENS` absent) of 389; web 151 tests; typecheck/lint/build:host/bundle guard PASS. [log](logs/validate-baseline.log) |
| 2 | `tools/validate.ps1 -SkipBackend` (after D-347) | PASS: **152** web tests (1 new). [log](logs/validate-web-1.log) |
| 3 | `EQ_REQUIRE_SQL=1 tools/validate.ps1` (final) | PASS: **388 passed / 1 skipped** of 389; **152** web tests; all web checks. [log](logs/validate-final.log) |
| 4 | `node tools/p11/run-suite.mjs docs/evidence/P11/walkthroughs` | 8 of 10 drivers fully passed on the first pass; admin and qc-viewer re-run alone (below). [exits](walkthroughs/walkthrough-exits.json) |
| 5 | `P11_ONLY=admin,qc-viewer node tools/p11/run-suite.mjs …` | admin **23/23**, qc-viewer **71/71**. [exits](walkthroughs/walkthrough-exits-rerun.json) |
| 6 | `node tools/p11/roles-sweep.mjs docs/evidence/P11/roles` | **10/10** [result](roles/result.json) |
| 7 | `node tools/p11/a11y-audit.mjs docs/evidence/P11/a11y` | **17/18** — the one FAIL is the known nested tree pattern (§4). [result](a11y/result.json) |
| 8 | `node tools/p11/perf-profile.mjs docs/evidence/P11/perf` | **18/18** [result](perf/result.json) |
| 9 | `P11_SOAK_SECONDS=1920 node tools/p11/tv-soak.mjs docs/evidence/P11/tv-soak` | **1,920 s actual**; 9/10 — Z1 is the expected-401 filter issue (§6). [result](tv-soak/result.json) |
| 10 | `dotnet publish src/Cict.EqMaintenance.Api -c Release -o tmp/p11/publish-release` + `node tools/p11/release-scan.mjs …` | publish PASS; scan **8/10**, two P12 packaging findings (§7). [scan](release-scan.json) |
| 11 | `node tools/model-generator/generate.mjs --out tmp/p11/model-rebuild` + `validate.mjs` | 26 PASS / 0 FAIL; GLB and landmarks byte-identical to the registered v1; manifest differs only in provenance (commit/dirty). [validation](model-validation.json), [comparison](model-comparison.json) |
| 12 | `python -I tools/p00/validate_mechanisms.py` | PASS (16 main / 43 sub, 43/43 descriptions identical). [result](taxonomy-validation.json) |
| 13 | `node tools/p11/acceptance-matrix.mjs` | 97 cases generated from the result files. [matrix](acceptance-matrix.md) |
| 14 | `node tools/p11/cleanup-check.mjs` | see §9 |

### Authenticated browser walkthroughs (roles, two-QC isolation, AM01–AM11, manual status/restart, replacement/history, FAC)

| Driver | First pass | Re-run | Scope |
| --- | ---: | ---: | --- |
| admin (P06) | native crash, see below | **23/23** | catalogue, explicit initial status, two QCs from one template, Access matrix ceilings/toggle |
| eq-work (P07) | **27/27** | — | jobs, replacements, retry, conflicts, cancellation, corrections, Management/FAC denials |
| manual-status (P07B) | **30/30** | — | persistent Ready/Isolated, **real host restart**, removed CMMS/daily routes/APIs, no external requests |
| files-history (P08) | **28/28** | — | protected drawings/evidence, hostile uploads, ranges, missing files, scoped history |
| fac (P08B) | **33/33** | — | 114-job import, cycles, progress, undo, hold, phone photos, exports, role denials |
| dashboards (P09) | **47/47** | — | Fleet KPIs, Isolated pulse/Pause/reduced motion, FAC lanes, stale refresh, TV, phone |
| qc-viewer (P10) | 52/53 (driver abort) | **71/71** | real WebGL picking, workbook tree, two-crane identity, failures, 60 switches |
| fac-repairs (R04 probe) | **8/8** | — | FAC date/due repairs, restart |
| guard-repairs (R04 probe) | **6/6** | — | stale binding activation, due ordering |
| history-race (R04 probe) | **8/8** | — | two-QC exact history, 2.5-s delayed request |
| roles sweep (P11) | **10/10** | — | 4 roles + EQ/FAC dual user shells, single-section switch hiding, server write matrix |

Total final assertions: 23+27+30+28+33+47+71+8+6+8+10 = **291/291** (harness assertions, not distinct requirements). The R04 probes were copied from the R04 archive with only DB/store prefixes and the instance changed ([provenance](walkthroughs/probe-provenance.json)).

**First-pass incidents, stated honestly.** (1) The admin driver's Node process ended with Windows status `0xC0000409` right after provisioning (no app assertion had failed); it wrote no result and left its database/store, which were dropped/removed by hand (`EqMaintenanceDisposable_P06Walk_20261123052420`, `tmp/p06-walk-storage-20261123052420`). (2) qc-viewer aborted when the P10 workbook helper read the "Excel items only" checkbox before it re-rendered after a phone-viewport reload (`Cannot read properties of null (reading 'checked')`); 52 earlier checks had passed. Both runs overlapped with the concurrent accessibility audit. Run alone, both passed fully. The driver helper should wait for the checkbox (low, tooling). Neither is an application defect.

## 3 Representative data set and API profile

Built through the real API in 48 s: **62 equipment** (12 QC, 40 RTG, 10 ES; mixed Ready/Isolated), **1,860 special jobs** (1,240 completed with past business dates), **248 manual status changes**, **120 replacements** on 40 QC01 positions (3 each), the **114 FAC jobs** with 112 progress updates (1 refused by a business rule). Warm, sequential, 20 samples per endpoint after 3 warm-ups, through the local proxy (loopback; no network latency):

| Read | p50 ms | p95 ms | Bytes |
| --- | ---: | ---: | ---: |
| `GET /fleet` | 9.2 | 11.0 | 27,253 |
| `GET /equipment/{id}/hierarchy` (QC01, 388 positions) | 33.2 | 39.9 | 269,317 |
| `GET /equipment/{id}/scene` | 6.7 | 9.2 | 55,779 |
| current-state summary / spare / special / technical | 29.0 / 12.9 / 45.6 / 21.3 | 31.4 / 15.4 / 52.6 / 27.9 | 475 / 146 / 28,966 / 102,332 |
| equipment history, limit 50 (QC01 / RTG) | 79.8 / 86.2 | 82.5 / 88.1 | 231,618 / 62,263 |
| exact part history | 47.4 | 53.6 | 22,677 |
| `GET /jobs` limit 50 | 15.8 | 17.3 | 71,942 |
| `GET /fac/dashboard` | 16.9 | 22.2 | 161,643 |
| `GET /fac/jobs?view=all&limit=200` | 10.8 | 12.6 | 139,651 |
| unchanged FAC refresh (If-None-Match) | 2.1 | 7.5 | **0 (304 × 20/20)** |
| `/exports/eq-special-jobs.xlsx` (1,860 jobs) | 366.4 | 398.1 | 136,333 |
| protected GLB asset | 43.8 | 49.3 | 4,195,796 |

No interactive read exceeded the 300 ms screen (slowest 88 ms p95); the only sub-second-but-slow item is the full special-jobs Excel export (~0.4 s), acceptable for a download. **No tuning change was made** because no bottleneck was observed; responses are served uncompressed (`identity`) — IIS dynamic compression for JSON is a P12 hosting option, not a P11 code change.

*Note added 4 December 2026 (Repair-U2ab, D-516 / D-517; appended, the P11 figures above are unchanged):* the table above was measured before the full QC / RTG registers (12,318 parts, D-504). With them, the full pre-U2 review measured `GET /fleet` p50 427 ms (the Fleet Overdue count built every register row). Repair-U2ab takes that count from the Jobs register SQL; re-measured on a freshly seeded task database (15 samples after 2 warm-ups): `GET /fleet` p50 101 ms (97-119 ms, 28.8 KB), `GET /fleet?type=QC` p50 44 ms. The type-only register reads are unchanged by design (no list behaviour change): `GET /spare-parts?type=QC` 6.9 MB p50 375 ms, `?type=RTG` 10.4 MB p50 461 ms (5 samples). The unfiltered spare-part export now returns all 12,318 rows in one file (974 KB, p50 1.5 s, 3 samples; bound 25,000 rows). Evidence `docs/evidence/Repair-U2ab/probe.json`.

## 4 Accessibility review (OPS02 local part)

Method (D-348): in-repository rule subset run in the authenticated browser on **42 page/viewport combinations** (16 pages across Management, EQ Team, FAC Team and Admin; Fleet, QC 3D, FAC Dashboard, FAC job and EQ job at 1920×1080, 1366×768, tablet 820×1180 and phone 390×844; the rest at 1366 and phone), real Tab-key traversal on 32 of them (816 focus steps), Chrome accessibility-tree checks and a positive control (planted unlabeled input, unnamed button, missing alt, low contrast and nested control were all detected — so a clean page result is meaningful). 7,272 text elements were contrast-checked on solid backgrounds.

| Result | Detail |
| --- | --- |
| PASS | Every visible control and button/link/tab named; images have alt; no duplicate ids; ARIA references resolve; tabs inside tablists; one h1 + main landmark; no skipped headings; **0 contrast failures**; **no horizontal overflow at any of the four widths**; every Tab step showed a visible focus indicator, in view, with no trap |
| PASS | Fleet cards carry status as text and icon (not colour alone); reduced motion stops the Isolated pulse and switches the FAC lanes to 8-second paging with a static accessible list; WebGL disabled keeps notice, tree and tabs keyboard-operable; the mechanisms tree is operable by keyboard alone and selects the same persisted record |
| **Fixed (D-347)** | EQ Status and Spare-parts row panels opened above the table while focus stayed on the row button below, so keyboard/screen-reader users were not taken to the form/history. Focus now moves to the panel heading and returns to the opener on Close. Verified in the browser (K2) and by a new web test that fails without the fix. |
| FAIL (known, D-350) | Tree groups nest a `<button>` inside `<summary>` (12 instances in the open QC mechanisms drawer; also the catalogue tree). Chrome exposes the inner control as a named, non-ignored button and the keyboard path works (K3/K7), but it is an invalid authoring pattern. Remedy recorded for Repair/P13. |
| Not done | No screen-reader session (NVDA/JAWS/Narrator) and no manual WCAG review; OPS02 stays BLOCKED for that part. |

## 5 QC viewer budgets (OPS03 local part)

Hardware GPU (Intel UHD 630, ANGLE D3D11), headless Chrome 158, 1920×1080, DPR 1, local host:

| Budget (brief §6, unchanged) | Measured | Result |
| --- | --- | --- |
| ≤150,000 triangles, ≤200 draw calls (normal scene) | Overall **80,650 triangles / 180 calls**; Technical 96,300 / 245 (Technical exceeds 200 calls; it is the opt-in internals view, not the normal scene) | PASS (Overall) |
| Overview GLB ≤8 MiB | **4,195,796 bytes (4.0 MiB)** | PASS |
| Usable model ≤5 s | cold cache: **1,307 / 871 / 870 ms** | PASS (local host, not LAN) |
| ≥30 FPS ten-second orbit | **60.2 FPS** (602 frames / 10.0 s) | PASS on this machine |
| Render on demand while idle | **0 frames in 5 s idle** | PASS |
| Repeated navigation | 40 in-app QC01/QC02 switches: one live viewer each time, 40 created / 39 disposed, viewer listeners 6→6, page listeners 578→578, GPU geometries 180→180, textures 5, programs 6; in-route heap 8.91→11.05 MB (62.6 KB/navigation), released to **8.39 MB** on Fleet with 0 canvases / 0 viewers | PASS |
| Fallbacks | WebGL disabled (a11y K6, P10 N1); context loss (P10); model 404 → message naming SYN-QC01 + Retry recovers; corrupt bytes → **checksum mismatch detected before parsing**, honest message without Retry, records usable, reload after repair recovers | PASS |
| Same-origin | every request of the profiling session on the app origin; no `@font-face`; shell CSP `default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; connect-src 'self' blob:; worker-src 'self' blob:; object-src 'none'; frame-ancestors 'self'; base-uri 'self'` | PASS |

These are development-laptop values; the office desktop/browser was not available, so OPS03 is BLOCKED rather than PASS (D-349).

## 6 FAC Dashboard TV soak (FDB05)

Signed-in synthetic Management user, `/fac/dashboard?tv=1`, 1920×1080, hardware GPU, started 11:32 and ended 12:04 Colombo; **1,920 s actually run** (no anonymous URL; the app renewed its 300-second test access cookie itself 5 times, all 204). A real FAC progress update was posted through the API every 5 minutes.

| Measure | Result |
| --- | --- |
| Memory (forced GC, every ~30 s) | heap 4.22 MB at start, **6.31 MB at 5 min (warm) → 6.67 MB at 32 min**; slope after warm-up **10.4 KB/min**; DOM nodes 7,720 → 7,804; JS listeners 407 → 419; one document throughout |
| Smoothness (16 five-second rAF windows) | **60 fps median and minimum**, worst p95 frame 16.9 ms, **0 long frames (>50 ms) of 4,800** |
| Motion | lane scroll positions changed between samples throughout; no stale warning |
| Refresh cost | **31 refreshes** ≈ every 60 s: 6 × 200 (≈159 KB encoded, after real changes) and 25 × 304 (≈344 bytes of headers, empty body); median 6.5 ms, max 314 ms |
| Live updates | all 6 posted updates (e.g. *Caisson joint Inspection* 0/3 → 1/3, Pending → In progress) appeared on the TV board within 35–65 s (next refresh plus sampling interval) |
| Requests | none outside the app origin |

[Result](tv-soak/result.json) · [samples](tv-soak/samples.json) · [start](tv-soak/tv-start.png) / [end](tv-soak/tv-end.png) screenshots. Checks 9/10: **Z1 recorded FAIL** because the soak's filter did not exclude Chrome's `Failed to load resource: 401` console lines; there were exactly 5, one before each session refresh, which is the designed client path (one shared Portal refresh after a 401, then retry; `src/eq-web/src/api/client.ts`). No exception, no stale state and no user-visible effect ([classification](tv-soak/z1-classification.json)). The filter was aligned with the P09 walkthrough for future runs; the 32-minute run was not repeated to change only the filter. Wall-display PC not used.

## 7 Production build exclusion (local Release publish; OPS05 remains P12)

`dotnet publish -c Release` succeeded (94 MB folder, not packaged, not deployed). Scan: no test assemblies/xUnit/MVC testing host/AdminCli; no test authentication handler or scheme strings; runtime `appsettings.json` has no credential/connection string and no insecure-HTTP switch; SPA has no prototype banner/user or SYN-* data; no external script/style/image/font reference; no `zmms.lk`; `wwwroot/index.html` under `/eq-maintenance/assets/`. **Two P12 findings (D-351):** the placeholder `appsettings.Example.json` (no secret) is copied into the publish output, and the development `FixtureSeeder` class ships inside `Cict.EqMaintenance.Infrastructure.dll` (no host endpoint or registration; reachable only from AdminCli).

## 8 Tests added and final validation

* `SqlTestServer` (test-only): instance override + `EQ_REQUIRE_SQL` strict mode used by both disposable-database fixtures (D-346).
* Web test *moves focus into a status panel opened from its row and returns it to that row button on Close* (D-347), proven to fail against the unfixed component.
* Coverage review: existing suites already cover the named P11 areas (retry/parallel same-key completion, injected rollback, competing editors, two-QC history scoping, delayed/out-of-order responses, protected/guessed file URLs, subpath assets, Colombo midnight with an injected clock). No duplicate tests were written to inflate counts. New browser evidence drivers: `tools/p11/` (harness, a11y audit, perf profile, TV soak, roles sweep, suite runner, release scan, matrix, cleanup check).

Final `EQ_REQUIRE_SQL=1 EQ_LOCALDB_INSTANCE=EqP11Probe tools/validate.ps1` after all changes: **PASS** — build 0 warnings/errors; **388 passed / 1 skipped of 389** (the skip is the optional `LiveIssuerTokenTests` without `EQ_P05_LIVE_TOKENS`; every SQL suite ran against real disposable databases); web typecheck, lint, **152 tests**, host build and bundle guard PASS. [log](logs/validate-final.log)

## 9 Cleanup

[cleanup.json](cleanup.json): **no** `EqMaintenanceDisposable_*` database left on `EqP11Probe`, no task listener, no temp store, no probe browser profile; protected sources (`documents/`, `Drawings and manuals/`) unchanged. `EqP11Probe` was then stopped and deleted; the user's `MSSQLLocalDB` and their environment on 5174/5310 were never touched (5310 still healthy afterwards); port 5312 was not listening before or after and was not used. Resources cleaned by hand during the run (all task-owned): the first audit's database/store after my 15-minute `timeout` killed it, the crashed admin run's database/store, five of my headless-Chrome profiles and the scratch Release publish folder. No commit, push, deployment, IIS change, package publication or shared/production SQL.

## 10 Prioritized remaining issues

| # | Priority | Issue | Impact / next step |
| --- | --- | --- | --- |
| 1 | High (gate) | Actual Portal sign-in/out, must-change-password, live-issuer tokens and the deployed consumer matrix (AUTH01/05/07, OPS04 part) were not run in P11 | Deployed G1 is P12/R05 (D-269); shared EQ stays disabled |
| 2 | High (gate) | Release package from a clean restore and isolated release/rollback rehearsal (OPS05/OPS06) | P12/R05 |
| 3 | Medium | Office-desktop/browser measurement of the QC budgets and TV PC soak not done (OPS03, FDB05 device part) | Repeat `perf-profile.mjs` / `tv-soak.mjs` on the agreed office PC and wall-display PC |
| 4 | Medium | No screen-reader or manual WCAG review (OPS02) | Run NVDA/Narrator over the U2 script screens |
| 5 | Low–Medium | Tree groups nest a button inside `<summary>` (D-350) | Repair/P13: one disclosure button per group with `aria-expanded` |
| 6 | Low | P12 packaging: exclude `appsettings.Example.json`; decide on `FixtureSeeder` assembly placement (D-351) | P12 |
| 7 | Low | Technical mode uses 245 draw calls (opt-in internals view) | Optional merge/instancing if the office PC struggles |
| 8 | Low | Browser checksum verification needs a secure context; on plain-HTTP intranet hosts other than localhost, corrupt GLBs are caught by the parser (Retry offered) instead | HTTPS in production (P12) |
| 9 | Low (tooling) | P10 workbook helper reads the Excel checkbox without waiting; admin driver hit a native Node crash once under concurrency | Add a wait in `tools/p10/workbook-checks.mjs`; run drivers sequentially |
| 10 | Info | API JSON is uncompressed; heap rises ~63 KB per in-route QC switch and is released on leaving the route | Optional IIS compression (P12); no growth beyond the route observed |
| 11 | Info | Day change was proven by the SQL test with an injected Colombo clock, not by crossing a real midnight in a browser (no runtime clock override exists by design) | — |
| 12 | Info | Phone checks used browser viewports, not a physical phone camera | U2 on a real phone if desired |
