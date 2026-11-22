# P10 Production QC viewer and current-state drill-down — evidence report

22 November 2026 · builder evidence only (R04 pending) · Claude Code CLI, model `claude-opus-5-5`, effort high · exact prompt `docs/runs/P10-20261122-2009.md`

**Outcome:** complete locally. The reviewed P03/U1 model (`cict-j526a-sts-scene` version 1, manifest revision 20, unchanged) is promoted into protected storage and shown in the real equipment page, bound per equipment through the persisted Admin binding. Verification reached: source review, unit tests, SQL-backed integration tests through the real host pipeline, and an authenticated local browser walkthrough against the real host and a marked disposable LocalDB database. **Not reached:** independent review (R04), target environment, production, engineering certification, a recorded office PC. Nothing committed, pushed, published or deployed.

## 1 What was built

| Area | Delivered | Files |
| --- | --- | --- |
| Protected model asset | AdminCli `promote-scene-assets` copies a **registered, validated** version's GLB and manifest into protected storage as `modelAsset` documents, only when both files have exactly the checksums recorded at registration; content-addressed, repeat = no-op (D-333) | `Infrastructure/Files/SceneAssets.cs` (`SceneAssetPromoter`), `AdminCli/Program.cs` |
| Viewer API (API s4.11) | `GET /equipment/{id}/scene` (binding entries node key → this equipment's position / sub instance, no-visual list, issues: assets promoted, unbound/inactive positions, newer version); `GET /scene-model-versions/{id}/asset` and `/manifest`: `eq.fleet.view`, strong sha256 ETag, `private, no-cache`, 304, stored bytes re-hashed before serving (damaged → 404 `file_unavailable`), draft/unknown → 404 (D-334) | `SceneAssets.cs` (`SceneRead`), `Endpoints/DashboardEndpoints.cs`, `Program.cs` |
| Viewer core | Typed port of the reviewed P03 `QcViewer`: on-demand rendering, Overall/Technical, enclosure ghosting, container isolation, union-bounds focus with 0.5 m minimum extent and clamped distance, unoccluded fit direction, picking policy, instanced lookup through the versioned instance map, priority/declutter labels with leaders and edge arrows, reset/zoom, reduced motion, context-loss callback, full disposal of geometries/materials/textures/helpers/listeners/renderer, read-only diagnostics probe (D-335, D-340) | `eq-web/src/qc/viewerCore.ts` |
| Identity mapping | Pure functions: binding + manifest + real tree → index; part/sub/main focus keys; pick resolution; container contents; open-work markers; label candidates (three label modes); geometry qualification; manifest/version/checksum check (D-335) | `eq-web/src/qc/sceneIndex.ts` |
| Equipment page | Lazy-loaded `QcView` (separate chunk); selection, mode, area and container in the URL shared by tree, picks, labels and breadcrumbs; clickable main → sub → part breadcrumb; status badge outside the geometry; legend; container card; representation line; Add special job for writers with the selected target only (D-337, D-338) | `qc/QcView.tsx`, `fleet/EquipmentPage.tsx`, `jobs/SpecialJobsPart.tsx`, `styles/app.css` |
| Protected file reads | Model bytes through the API client (`getBytes`: Portal 401 refresh once, CSRF-free GET, `cache: no-cache` so the browser revalidates by ETag) (D-339) | `api/client.ts`, `api/dataSource.ts` |
| Fixes found by the walkthrough | CSP `connect-src 'self' blob:` so the GLB's embedded decal images (CICT logo, portal markings, ZPMC plate) decode — they were silently blocked (D-336); OrbitControls document `keydown` listener leak per viewer (D-341) | `Http/Middleware.cs`, `viewerCore.ts` |

No schema change (`has-pending-model-changes`: none). The model asset, generator and manifest are unchanged from P03/U1 (manifest sha256 `d6ffea7d…`, GLB `42c80699…`, 4,195,796 bytes).

## 2 Narrated interaction walkthrough

Tool `tools/p10/viewer-walkthrough.mjs`; result `browser/result.json` (51/51 PASS); log `walkthrough.log`. Real EQ host on 5417 behind a test-only issuer stand-in/fault proxy on 5416 (shared HttpOnly cookie, CSRF, Origin; 5-minute tokens with Portal refresh). Database `EqMaintenanceDisposable_P10Walk_<run>` (dropped), protected store in `%TEMP%` (removed). Headless Chrome 158 with SwiftShader WebGL (main session), WebGL disabled (VIS08) and the hardware GPU (FPS). Synthetic fixtures SYN-QC01/02/03, SYN-RTG01, SYN-ES01 only.

1. **Promotion and binding.** AdminCli registered version 1 (validated) and promoted the GLB (4,195,796 bytes) and manifest; a second promotion changed nothing (S1). Admin validated and activated bindings for SYN-QC01 and SYN-QC02 through the Admin API: 388 exact-key position bindings and 12 hotspot bindings each, no no-visual entries. All 388 shared node keys resolve to different position IDs on the two cranes (B1).
2. **Management opens SYN-QC01.** The model was usable after 1.46 s (SwiftShader, local host) with one canvas; the only model requests were `/eq-maintenance/api/v1/scene-model-versions/{id}/manifest` and `/asset` (V1). The status badge sits outside the geometry; the legend separates red paint (not a status), blue selection and purple open-work numbers; no health score or live/telemetry wording (V2). Embedded decal textures decode under the CSP (5 textures, no CSP errors) (V4). Management has no add-job action (V3). Screenshot `01`.
3. **Pointer pick → tree equivalence.** A real mouse click hit `structure.backstay.a`; the binding resolved it to SYN-QC01's position (SYN-QC02 has a different ID for the same node), the panel and `data-target-id` followed, and the breadcrumb reads `EQ Fleet › SYN-QC01 › 15 Auxiliary system › 151 Auxiliary equipment › Backstay A` (P1, P2, `02`). Selecting the same part from the Mechanisms tree with the keyboard (focus + Enter) produced the same URL, highlight and camera distance (P3).
4. **Group selections.** The sub breadcrumb narrowed the selection to `151` without keeping the part; the highlight is the union of 42 bound positions (G1, `03`). Open in Jobs carried `scope=sub&target=<sub>` and opened the EQ Jobs scoped history (G2, G3, `04`); browser Back restored the selection in the viewer (G4).
5. **Transparent enclosure picking and areas.** At a screen point over the machinery house, Overall mode hits the opaque house shell: the click selects the area only (`container=machinery-house`), with no part, and the card lists its positions grouped by their own mechanisms (T1, T2, `05`). In Technical mode the shell is transparent and not pickable; the same click selects `hoist.drive.drum.b` (T3, `06`) and the panel line states how its geometry is qualified (T4). Area isolation shows only the house in Technical mode with 27 decluttered labels; no two placed labels overlap (T5, L1, `07`).
6. **Deep links and awkward bounds.** Reloading `?mode=technical&area=machinery-house&part=…` reproduced the same isolation, highlight and panel (D1). The same internal part opened in Overall mode keeps a finite camera and offers Show in Technical mode, which reveals and focuses it (D2, D3). A thin rope set fits at a finite clamped distance (194.7 m for the full boom rope set) and stays on screen (D4). An empty group leaves a finite camera and a records-available notice (D5, `08`).
7. **Camera behaviour.** A drag during a running focus transition cancelled it and the camera stayed where the drag left it (C1). With `prefers-reduced-motion: reduce` a new selection focused instantly (C2). Reset returned to a finite full-crane view (C3, `09`).
8. **Real work changes the installed part, per equipment.** EQ Team created a pending replacement job at that SYN-QC01 position; the Open work overlay showed `1` on its label (W1, `10`). Add special job for this part carried the target (W2). Completing the job through the real API installed "P10 walkthrough replacement item (synthetic)", serial P10-WALK-001; after reload the Technical tab showed it and the marker disappeared (W3, `11`). SYN-QC02 at the same visual position shows its own position without that record (W4, `12`); the exact-position history API returns the job for SYN-QC01 only (W5). Add special job from a sub selection opened the form with a sub-level target and no part (W6, `13`).
9. **Stale and out-of-order responses.** A current-state answer for SYN-QC01 delayed 2.5 s arrived after the user had moved to SYN-QC02 and never appeared (R1). With the model asset delayed, four quick equipment switches aborted the superseded downloads (5 aborted requests); exactly one viewer and one canvas remained, on the last equipment (R2).
10. **Repeated navigation resources (VIS10).** Sixty alternating in-app navigations between SYN-QC01 and SYN-QC02: each ended with one live viewer and one canvas; 61 created / 60 disposed; viewer-owned listeners constant (6); per-viewer GPU geometries 181 and textures 5 constant; page JS listeners flat at 650 after GC (control loop without a viewer: flat at 165). Heap slope 77.9 KB per navigation over the first 30 and 34.8 KB over the last 30; after leaving to Fleet the heap after GC was 8.25 MB, below the first QC page (8.43 MB), and Fleet had zero canvases and zero live viewers (M1, M2).
11. **Failures and fallbacks.** A failed model request names the equipment, keeps the tree and panel and offers Retry, which loads the model (F1, F2, `14`). WebGL context loss shows a records-available message; Retry recreates one viewer (F3, F4, `15`). SYN-RTG01 and SYN-QC03 (no verified model) show 3D unavailable with no canvas and no model request (F5). With WebGL disabled the page shows the reason and no model controls; a tree selection still opens the current record and Open in Jobs (N1, `19`).
12. **Layouts.** 1366×768, tablet and phone have no horizontal overflow (O2-O4, `16`-`18`).

Earlier runs of the same script exposed two product defects that are fixed above (D-336, D-341) and several harness defects (token lifetime, DOM element returned by value, timing of screenshots). Their logs were overwritten; the defects and fixes are recorded here and in the decisions.

## 3 Counters (OPS03 inputs, not office-PC acceptance)

| Measure | SwiftShader (software) | Hardware GPU (headless, Intel UHD Graphics 630, D3D11) | Brief budget |
| --- | --- | --- | --- |
| Usable model after navigation (local host, cached HTTP revalidation) | 1.46 s | 1.71 s | ≤ 5 s on the office/LAN setup |
| Overall mode: draw calls / triangles | 181 / 80,662 | 180 / 80,650 | 200 / 150,000 (U1-C76: user raised draw calls to 350) |
| Technical mode: draw calls / triangles | 245 / 96,300 | 245 / 96,300 | within the user's 350 |
| Ten-second orbit | 10.0 fps (software rasteriser) | 60.1 fps | ≥ 30 fps on the reference desktop |
| GPU resources per viewer | 181 geometries, 5 textures, 6 programs | same | constant across navigation |
| Overview asset | 4.0 MiB GLB + 614 KiB manifest | — | ≤ 8 MiB |
| JS chunks | main 618.6 kB (unchanged), viewer chunk 673.6 kB loaded only on a QC with an active binding | — | — |

The hardware figures come from a headless Chrome on this development laptop, not the agreed office PC. P11 owns the recorded office-PC measurement.

## 4 Automated checks (actual results)

| Check | Result | Log |
| --- | --- | --- |
| `dotnet build Cict.EqMaintenance.sln` (warnings as errors) | 0 warnings, 0 errors | `dotnet-build.log` |
| `dotnet test --solution Cict.EqMaintenance.sln --no-build` | 381 total, 380 passed, 1 skipped (existing live-issuer test without its supplied tokens) | `dotnet-test.log` |
| P10 integration (`IntegrationTests/P10`, disposable LocalDB) | 5/5: promotion checksum binding and repeat, tampered GLB refused, asset/manifest bytes, ETag/304, `private, no-cache`, CSP, 401/403/404 and static-path denial; per-equipment binding identity and VIS07 reasons; real completion changes only that equipment's position and never the binding; damaged/missing stored file → `file_unavailable` without a path; reordered version 2 keeps every identity, a renamed-key version 3 stays draft and cannot be bound | `dotnet-test.log` |
| `dotnet ef migrations has-pending-model-changes` | No changes since the last migration | `ef-pending.log` |
| Web typecheck / lint / vitest / build:host / check:bundle | PASS / PASS / 149 passed (13 new: 12 in `qc/qc.test.tsx`, 1 in `api/client.test.ts`) / PASS / 0 failures | `web-checks.log` |
| Browser walkthrough | 51/51 PASS, database dropped, store removed | `browser/result.json`, `walkthrough.log` |

`tools/validate.ps1` was not run as a script; each of its steps was run individually above.

## 5 Cleanup

No `EqMaintenanceDisposable_*` database remains on LocalDB; ports 5416/5417/9376-9378 are free; walkthrough and test stores were removed. The user's prototype server on 5312 was not touched.

## 6 Open issues for R04 / P11

1. **Excel items only / workbook groups (AM08).** The reviewed prototype's crane tree and labels used the U1 QC component-workbook grouping (mechanisms > major assemblies > sub assemblies, "Excel items only" checked by default). The real app has no workbook grouping data; P10 labels and the tree use the persisted catalogue tree (main > sub > position). Nothing here invents that data; it needs a decision on importing the workbook grouping (P09/P11 scope).
2. The prototype's full-screen viewer toggle was not ported.
3. The diagnostics probe (`globalThis.__EQ_QC_DIAG__`) ships in the production bundle (read-only geometry and counters; D-340). R04/P11 can decide whether to strip it from release builds.
4. Heap rises by about 35-78 KB per navigation while the user stays on the equipment route and is released on leaving it. A heap-snapshot soak belongs in P11.
5. Browser-side checksum verification needs a secure context (`crypto.subtle`). On plain HTTP intranet hosting only the server-side re-hash applies.
6. On a phone the viewer (360 px) sits above the record panel. Making 3D collapsed-by-default there is a P11 accessibility/layout decision.
7. No screen-reader run; Vite still warns about chunks over 500 kB (both chunks are lazy-split by route/viewer).
8. Fixture seeding does not bind models; the Admin binding step (API or Admin > Equipment > 3D model binding) is required after `promote-scene-assets` in local setups (documented in `LOCAL_DEVELOPMENT.md`).
