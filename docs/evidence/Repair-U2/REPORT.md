# Repair-U2 report (U2 change requests round 1)

**Outcome: repair completed locally — builder evidence only. U2 remains NOT APPROVED. Nothing committed; P12 not started.** An independent read-only parity review follows; then the user repeats U2. This report does not pass its own work.

Run prompt: [Repair-U2-20261123-1437.md](../../runs/Repair-U2-20261123-1437.md) (continuations: [Codex](../../runs/Repair-U2-resume-codex-20261123.md), [Claude](../../runs/Repair-U2-resume-claude-20261123.md)). Requests: DECISIONS "U2 checkpoint - 23 November 2026", U2-C01..U2-C04. Decisions D-352..D-364.

## Runtime record

| Stage | Client | Model / effort | Notes |
| --- | --- | --- | --- |
| Sessions 1-2 (23 Nov, from 14:37) | Claude Code CLI | `claude-opus-5-5` / xhigh (user choice; pack recommends high) | Stopped twice at the usage limit; clean handover |
| Continuation (16:30-16:53) | Codex CLI | `gpt-6.2-sol` / xhigh | Paused at the user's request ([PROGRESS](PROGRESS.md)) |
| Final continuation (from 20:10) | Claude Code CLI | `claude-opus-5-5` / xhigh | Client restarted the session twice (hung model request); task resources cleaned each time |

## U2 items

| Item | Outcome | Evidence |
| --- | --- | --- |
| U2-C01 working app matches the U1 look | Prototype stylesheets, icons, fleet art and markup ported to every working-app screen (shell, Fleet + TV + phone, equipment page and viewer, EQ Jobs four tabs, FAC Jobs, FAC Dashboard + TV, Admin). Behaviour, API, permissions and URLs kept (D-354, D-355, D-358). | [screens/prototype](screens/prototype) vs [screens/app](screens/app) (same names); [parity-audit.md](parity-audit.md) |
| U2-C02 Technical data in EQ Jobs | Implemented: read/record endpoints, `recordedValue` basis (migration `20261123101518_TechnicalDataRecordedValues`, check constraint only), audit, conflict and version guards; Technical data tab with Adjust value dialog and earlier values (D-353, D-363). | `TechnicalDataTests` (SQL) in [validate-final](logs/validate-final.log); `repairU2.test.tsx`; `jobs-technical.png` |
| U2-C03 projects cannot be added | Not reproducible; creation works for the approved roles. New U1-C51 dialog: Admin, EQ Team and EQ+FAC created a type-wide and a single-equipment Project each (EQJ-2026-000005..10, read back via `/jobs?kind=project` and opened on their record page); Management and FAC Team see no add action, a Read-only mark, and a direct POST is refused 403 `forbidden_role` (D-362). | [u2c03-repro-after.json](u2c03-repro-after.json), [u2c03-repro-before.json](u2c03-repro-before.json) (pre-repair inline form) |
| U2-C04 full U1 parity | Feature-by-feature audit written and every gap found fixed, accepted differences and open questions listed (D-356..D-361). | [parity-audit.md](parity-audit.md) |

## Checks (actual results)

All runs used isolated outputs (D-352): backend `--artifacts-path` and SPA `--outDir` under the task scratch folder, task-owned LocalDB instance `EqU2RepairCodex`, one marked `EqMaintenanceDisposable_*` database per run (dropped afterwards), task ports only, headless Chrome resolving loopback only.

| Check | Result |
| --- | --- |
| Isolated validation ([log](logs/validate-final.log), [step logs](logs/validate-final)) | **VALIDATION PASSED**: build 0 warnings / 0 errors; Domain 58/58, Application 35/35, SharedAuthCompatibility 14 + 1 optional live-issuer skip, Architecture 10/10, API/SQL integration 273/273 (`EQ_REQUIRE_SQL=1`); web typecheck, lint, 157/157 unit tests, build and bundle guard clean. Final run on the final source (24 Nov 01:13); earlier passing runs kept in [validate-attempt1.log](logs/validate-attempt1.log) |
| U2-C03 browser reproduction | PASS for all five roles (above) |
| Walkthroughs, first attempt ([walkthroughs](walkthroughs)) | admin 23/23, manual-status 30/30, files-history 28/28, fac-repairs 8/8, guard-repairs 6/6 PASS. eq-work, fac, dashboards, qc-viewer and history-race aborted on driver selectors/expectations written for the P11 markup (kept as evidence) |
| Walkthrough reruns after driver updates (`*-rerun`) | eq-work 27/27, history-race 8/8, fac 33/33, dashboards 48/48, qc-viewer **72/72** (including the ported R04 workbook checks at desktop and phone width). Final reruns of qc-viewer and dashboards were on the final build |
| Accessibility audit ([a11y](a11y/result.json), final build; first run [a11y-attempt1](a11y-attempt1/result.json) also 18/18) | **18/18 PASS**, including A7 (visible focus: date inputs now show the focus ring, `compat.css`), A3b (no nested controls) and K3/K7 (U1 tree keyboard and AX tree) |
| Role sweep ([roles](roles/result.json)) | 10/10 PASS after updating the shell selectors; first attempt 6/10 ([roles-attempt1](roles-attempt1/result.json)) failed only on the P11 selectors (its R7 had passed vacuously because the old selector matched nothing) |
| Performance ([perf](perf/result.json)) | **17/18**: B1-B5 budgets (cold load 858-1210 ms, orbit 56.8 FPS, idle demand rendering), API p95, 304 revalidation, same-origin and model failure cases PASS; N1 PASS (40 navigations: 40 created / 40 disposed, flat 183 geometries / 5 textures / 7 programs, 6 viewer listeners, 201 JS listeners vs 578 at P11). **N2 FAIL (borderline)**: back on Fleet the heap is 8.55 MB, equal to, not below, the first in-route sample (8.55 MB); 0 canvases, 0 live viewers, 0 listeners. First attempt ([perf-attempt1](perf-attempt1/result.json)) also failed N1 because the driver sampled before the new viewer loaded (fixed). |
| FAC Dashboard TV soak, 1920 s ([attempt 1](tv-soak-attempt1/result.json), [rerun](tv-soak/result.json)) | Attempt 1: **8/10**. PASS: T1 TV mode, T2 duration, T3 no memory growth (heap 5.0 → 7.8 MB warm, nodes/listeners bounded), T5 lanes kept moving, T6 refresh 200/304 every ~60 s, T8 session refresh, Z1 no browser exceptions (P11 failed Z1). T7 failed because the driver looked for the P11 `.lane-copy` wrapper (fixed to `.lane-list`). Rerun: **9/10** — T7 PASS (all five live FAC updates shown within one refresh cycle), T1-T3, T5, T6, T8, Z1 PASS. **T4 FAIL in both runs (measured regression):** median 47.6 fps, minimum window 38 fps, 32-40 long frames of ~3,700-3,800 (P11: 60 fps, 0 long frames). See open question 5. |
| Acceptance matrix ([acceptance-matrix.md](acceptance-matrix.md)) | 97 permanent cases: **87 PASS, 6 BLOCKED, 2 NOT RUN** (same BLOCKED/NOT RUN cases as P11) and **2 FAIL**: VIS10 (perf N2) and FDB05 (soak T4); P11 was 89 PASS. The release scan (OPS05) is P11 evidence, not rerun |
| Visual comparison | Prototype and app screenshots per screen at the same viewport; reviewed for Fleet, equipment page (desktop and phone incl. the Details drawer), EQ Jobs (all tabs), FAC Dashboard + TV, FAC Jobs, Admin, phone Fleet |

### Product defects found by the reruns and fixed

- **Crane-panel search shared across tabs.** The first port kept one search term for all tabs and selections, so switching tab kept filtering by the previous tab's term. Now one term per selection and tab, as the prototype's `panelSearch` (`fleet/EquipmentPage.tsx`).
- **Crane panel unreachable on phones/tablets.** The U1 stylesheet turns the panel into an off-canvas drawer below 1280 px (`.side-panel:not(.open)` hidden), but the prototype's "Details" button was not ported. Added the Details button, Close details, scrim and Escape with focus return; unit test in `qc.test.tsx`; screenshot `equipment-qc-phone-details.png`.
- **Viewer toolbar, FAC icons, Admin header and top bar** (visual comparison): see D-359 and D-361.

### Driver and harness updates (D-364)

Changed only where the approved UI changed; no assertion on permissions, history, identity, retry or focus was removed.
- P07 eq-work: four EQ Jobs tabs with U1 labels; readable history label "Progress updated · 40 %" plus the note; Replacement dialog pre-adds line 1 (add a line only if none).
- P08B fac: status chip inside the job h1 (prefix match), Add one-time job dialog with required-field labels, Hold dialog textarea, header `.actions`, U1 search placeholder.
- P09 dashboards: Pause keeps the pulse paused (`animation-play-state`), the scoped Jobs link is read on the Spare part status tab and Management has none (D-357), exact part selection opens its spare row (D-243), writer affordance in the equipment header, segmented type filter.
- P10 viewer: Open work on by default, "View in Jobs" wording on the Projects/Special tab, Technical pick point not under a (clickable) label, wait for "Add special job here", scoped link read on the Spare part status tab, folded tree in the no-WebGL case. The R04 workbook module (`tools/p10/workbook-checks.mjs`) is ported to the U1 rail and tree (expand folded groups before counting, Enter on the tree item, U1 breadcrumb and filter, the phone overlay closed before using the panel); Management's missing Jobs links are asserted and the group/part history links are checked as EQ Team (D-357).
- R04 history-race probe copy: per-QC Open in Jobs links read as EQ Team (Management has none, D-357); recorded in `probe-provenance.json`.
- P11 roles sweep: U1 shell selectors. P11 perf: wait for the navigated equipment before sampling. Acceptance-matrix generator: `EQ_MATRIX_DIR` option.

## Open questions (with recommendation)

1. **U2-C03 original failure** — not reproducible. Recommendation: if it recurs on the refreshed preview, note the role chip text, the page address (`127.0.0.1:5174` vs `localhost`) and the error text before any policy change.
2. **Technical data conflict rule** — keep the Admin rule (recommended): observations with the same value but different condition text count as a conflict for Admin (D-363).
3. **Sample population** — keep the `SYN-*` fixtures for walkthroughs (recommended).
4. **Perf N2 (VIS10)** — the heap after leaving the viewer equals the first in-route sample. No viewer, canvas or listener is retained, and the restyle made Fleet heavier and the equipment page lighter. Recommendation: the reviewer judges it; a Fleet-before heap sample or heap snapshot comparison would settle it.

5. **FAC Dashboard TV smoothness (soak T4).** Probes on a task-owned environment (`tools/repair-u2/probe-lanes*.mjs` via `probe-session.sh`; results in [probes](probes)): 5-second windows as-is 41.7 fps / 4 frames > 50 ms, ticker off 42.0 / 4, lanes paused 56.5 / 0, no shadows 46.0 / 3, no row icons 42.3 / 4; main-thread work is light (220-240 ms busy per 5 s) and the ~350 ms frames disappear when the lanes are paused, so the cost is raster/compositing while the restyled lanes scroll (`scrollTop` per frame on the U1 `overflow: hidden` lane). Making the scroller or the lists composited, containment, removing shadows or row icons did not remove the hitches. Recommendation: port the prototype's transform-based lane track (`.lane-track`, `will-change: transform`) in a follow-up repair if the reviewer or user requires it, and measure on the wall-display PC (OPS03 hardware is still BLOCKED, D-349). Motion stays correct (T5) and Static view / Pause remain available.
6. **Workbook group framing (observation).** Selecting the "M House (Machinery House)" workbook group frames all 55 of its keys, including rope reeving along the boom, so the camera moves out (distance 276 vs 159 for the whole crane). The fit logic is unchanged from P10; the reviewer may compare it with the prototype.

## Steps for the user's running preview (not executed)

The preview's EQ host runs from this repository. After the orchestrator commits:
1. `cd F:\CODEX\CICT-ENG_MAIN_PAGE` and run `./scripts/portal-local.ps1 stop`.
2. `cd F:\CODEX\EQ_MAINTENANCE\src\eq-web` and run `npm run build:host` (rebuilds the SPA into the host `wwwroot`).
3. Back in the Portal repository run `./scripts/portal-local.ps1 start -WithEq`. It runs the EQ AdminCli `migrate`, which applies `20261123101518_TechnicalDataRecordedValues` to `EqMaintenanceDisposable_Local`, and rebuilds the EQ host.
4. The Identity seed sets EQ to disabled on every start: enable it again under Portal Admin > Applications (roles are kept).
5. Sign in at `http://127.0.0.1:5174` and repeat the U2 walkthrough.

## Resources

Task-owned only: LocalDB instance `EqU2RepairCodex` (every run's database dropped; instance stopped and left empty), scratch `%TEMP%\EqRepairU2-Codex-20261123` (isolated builds and logs; contains no secret but runtime configuration — do not commit), `tmp/repair-u2/` (gitignored helper scripts and state). Never touched: the user's Portal preview ports 5174/5180/5310 (not running during this continuation), prototype port 5312, `EqMaintenanceDisposable_Local` and its storage, the repository API `bin/obj/wwwroot`, the Portal repository, `documents/`, `As-bulit drawing/`, the prototype.
