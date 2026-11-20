# U1-T01 REMOVE - removal and TD07 / TD08 report

Date: 21 November 2026 (runs logged in UTC on 20 November 18:3x-18:5x). Task: U1-T01 REMOVE only, under the affected P02/P02B Repair profile. Exact prompt: `docs/runs/U1-T01-REMOVE-20261121.md`. The user's instruction was "Yes, start removal" (21 November 2026). That instruction is **not U1 approval**.

Starting point: `main` at `e2b07f0`, clean except the orchestrator's DECISIONS note and the run record. Cleaned tree: **working tree on top of `e2b07f0`** (the orchestrator fills in the commit id). Initial baseline: `8303f8b8a55f41983bdcc77363ddbf13d2892383`.

## 1. What was removed or undone

The patch hunks listed in the manifest (`BASELINE.json`, `TOUCHED_FILES.json`, `patches/`) were reversed. No whole file was restored from `8303f8b`, and no reset or clean was run.

| Path | Action | Manifest reference |
| --- | --- | --- |
| `artifacts/prototypes/p02-ui/serve.mjs` | Applied `patches/serve.mjs.patch` in reverse with `git apply -R`. Both hunks are undone: the `.jpg` MIME entry and the `/` -> `/temp-management/index.html` mapping. Line endings were then set back to LF. | The file is now byte-identical to the baseline: git blob `03f2ba9`, SHA-256 `9d4faf21...96d1`. No accepted change had touched it. |
| `artifacts/prototypes/p02-ui/temp-management/index.html` | Deleted | Wrapper-owned. It also held the C63 launcher-label edit and the `83548c5` card reorder, both of which apply only to the wrapper. |
| `.../temp-management/walkthrough.js`, `walkthrough.css`, `portal-source.css` | Deleted | Wrapper-owned |
| `.../temp-management/assets/cict-logo.png`, `cict-umms-background.jpg` | Deleted | Wrapper-owned copies. The app's own `img/cict-logo.png` has the same bytes but predates the wrapper (it is in `8303f8b`) and is used by `preview.js` and the model. It is a **shared asset and is retained unchanged**. |
| `tools/u1/check_temp_management.mjs` | Deleted | `temporaryToolsToRemoveBeforeU1`. The BUILD version stays in `patches/` and git history. |
| `tools/start-demo.ps1` (from `8682da0`, local startup helper) | Text only: the help and menu no longer mention the Portal login/launcher step | Launch-helper description of the wrapper. The URL logic (`/`) is unchanged. |
| `.github/workflows/deploy-demo.yml` (Pages packaging, manual dispatch only; not run) | The block that reproduced the Portal entry (`temp-management` copy, `app.html` rename, script rewrites) is replaced by copying `index.html` as the site root | Temporary wiring outside the manifest. Without this change the next manual run would fail on the missing folder. A local packaging dry run into the scratchpad produced `index.html` byte-identical to the app, with no `temp-management/` or `app.html`. **Nothing was deployed.** |
| `artifacts/prototypes/p02-ui/README.md` | The run line now says the root opens the app directly. The BUILD paragraph is marked historical. | Documentation |

Retained on purpose: all of `docs/evidence/U1/temp-management-walkthrough/` (BUILD TD01-TD06 evidence, reference snapshots, patches), `docs/runs/U1-T01-BUILD-20261024.md`, `artifacts/ci-fixes/pages-run-40298900238/` (a historical CI record that contains a copy of the old workflow), SOW and prompt-pack text, and every accepted EQ/FAC change. The protected `TEMP_MANAGEMENT_WALKTHROUGH.md` still shows TD07/TD08 as NOT RUN, because `documents/` is not edited without the user's instruction. The results are recorded here and in the project records.

Pre/post hashes: `removal-pre-state.json` and `removal-post-state.json`.

## 2. TD07 - removal proof and reconciliation

Command: `node tools/u1/check_u1_t01_remove_td07.mjs docs/evidence/U1/temp-management-walkthrough/td07-reconciliation.json`
Result: **16/18 passed, 2 failed.** Evidence: `td07-reconciliation.json`.

The removal itself passed. TD07-01 to TD07-14, TD07-17 and TD07-18 passed:

- No wrapper file, copied asset or helper tool remains.
- `serve.mjs` equals the baseline.
- None of these tokens appear in the runtime roots (`p02-ui`, `p03-qc-model`, `artifacts/models`), `start-demo.*`, `.claude/launch.json`, the Pages workflow or the P03 server: `temp-management`, `walkthrough.*`, `portal-source`, `cict-umms`, `U1-T01`, `data-enter-eq`, `data-placeholder`, `login-submit`, `app-tile`, `tile-grid`, `placeholder-status`, the JPEG MIME entry.
- The `p02-ui` entry in `launch.json` matches the baseline.
- BUILD declared no storage keys, cookies or bypass flags. The only storage accessors added since the baseline belong to accepted changes: the C63 manual-status store, and the C79 `jobsDefault` wrapper around the existing last-route keys.
- Accepted-change markers survive in their mixed files (C59, C60 -> C63, C61, C63, C64, C69, C70/C80, C79, C80-C83, C84).
- The served model is revision 20 (C85).

The reconciliation **did not fully pass**. TD07-15 and TD07-16 failed. Each runtime difference from `8303f8b` was traced through the commits that touch it (`git log 8303f8b..HEAD -- <file>`). Every commit is in the register, and none is owned only by the wrapper (TD07-13 and TD07-14 passed). However, four commits change the runtime but have **no U1-C ID, DECISIONS entry or MANAGEMENT_FEEDBACK row**:

| Commit | Date | Runtime change still present at HEAD | Files |
| --- | --- | --- | --- |
| `9e455f4` | 28 Oct | "Overdue n" spare-part tag on EQ Fleet cards | `css/eq-fleet.css`, `js/views-fleet.js` |
| `7fdf70d` | 28 Oct | Fifth Fleet KPI "Spare parts overdue" (filters to equipment with overdue parts). RTG group renamed "Rubber-tyred gantry cranes (RTG)". **The fifth KPI conflicts with the recorded C63 / revision 7 rule of four Fleet KPIs.** | same files |
| `4218b3d` | 28 Oct | FAC Dashboard "Completed" KPI card removed | `css/fac-dashboard.css` (no other change touches it), `js/views-fac.js` |
| `cb0fc59` | 11 Nov | "Equipment page update": QC opens directly in 3D, Mechanisms panel collapsed, "Excel items only" checked by default, Specs/History on spare cards. Documented only in the p02-ui README and `tools/p02b/REGRESSION_README.md`. | `css/equipment-dashboard.css`, `js/app.js`, `js/panel-tabs.js`, `js/qc-viewer.mjs`, `js/views-equipment.js` |

One record gap remains: **U1-C78** (crane-view panel lines and compact header, in `c459c63`). It is recorded only in the commit message and `tools/p02b/check_u1_c78.mjs` (10/10 below). DECISIONS has no C78 / D-228 entry.

Commits whose messages do not name their change were matched from the decisions and evidence they contain:

- `89a08b6`: C60/C61
- `9038b68`: C64
- `b328635`: C68 (adds D-217)
- `7608d7a`: C71-C75 (adds D-221 to D-225)

Unrelated work preserved: the RTG workbench (`7cfad2d`, `82e0207`) and its `launch.json` entry. It is not part of the EQ/FAC runtime.

None of the above was reverted, because the cleanup rules forbid overwriting unexplained edits. **The user decides** whether to accept them as U1 refinements (register IDs and decisions, and update the four-KPI rule if the fifth KPI stays) or to revert them through a normal Repair.

## 3. TD08 - fresh-context direct entry

Server: `node artifacts/prototypes/p02-ui/serve.mjs 5341`, loopback only, started for this run and stopped afterwards. Port 5312 was in use by another process (see section 5).
Command: `node tools/u1/check_u1_t01_remove_td08.mjs http://127.0.0.1:5341/ docs/evidence/U1/temp-management-walkthrough/td08`
Result: **23/23 passed.** Evidence: `td08/td08-direct-entry.json` and screenshots `td08/td08-root-{1920,1366,375}.png`, `td08-equipment-3d-1366.png`, `td08-fac-dashboard-1366.png`. Run in a fresh throwaway headless Chrome 158 profile (CDP, SwiftShader).

- At 1920x1080, 1366x768 and 375x812, a fresh root `/` opens EQ Fleet directly. Path `/`, persona `eqTeam`, 67 cards, title "EQ & FAC Asset Management prototype - Fleet".
- No login form, password field, launcher, placeholder cards or wrapper reference appears.
- 42 requests per load, all same-origin. No 4xx, failed load or console error. No external or wrapper request.
- Storage holds only app keys (`eq-maintenance:last-route:*`). No sessionStorage and no cookies. No overflow at 375 px.
- `/` and `/index.html` return the identical document. All six former wrapper paths return 404. (Those six probe 404s are the only network/console errors in the run, and they are expected.)
- A saved root-hash link, an explicit `index.html` link and a legacy `#/equipment/...` link open the app directly.
- The first Tab press focuses the app's "Skip to content" link.
- Browsing from direct entry worked:
  - EQ Jobs opens with EQ Team writer access.
  - QC01 loads the checksum-verified shared 3D model with the C84 full-screen control.
  - FAC Dashboard shows the 114-job register, KPIs and TV control.
  - FAC Jobs opens.
  - The browse produced no errors.
- Portal `F:\CODEX\CICT-ENG_MAIN_PAGE` was at `47f7bd9`, clean, before and after. `serve.mjs` binds 127.0.0.1 and maps `/` to `/index.html`.

### Affected EQ/FAC/viewer and accepted-change checks

Run one at a time against `http://127.0.0.1:5341`. Command log: `td08-regression/run-log.txt`; outputs are in `td08-regression/<name>/` and `<name>.stdout.txt`.

| Runner (`tools/p02b/`) | Result |
| --- | --- |
| `check_u1_c63_browser.mjs` | 68/68 |
| `check_u1_c63_tabs.mjs` | 20/20 |
| `check_u1_c64_browser.mjs` | 63/63 |
| `check_r02b_round2.mjs` | 10/10 |
| `check_u1_c50.mjs` | 49/49 |
| `check_u1_c50_browser.mjs` (root base) | 23/23 |
| `check_u1_c51_browser.mjs` (root base) | 20/20 |
| `check_u1_c57.mjs` FAC charts/proof/TV (root base) | 34/34 |
| `check_u1_c35.mjs` (root base) | 11/11 |
| `check_u1_c66.mjs` | 14/14 |
| `check_u1_c68.mjs` | 13/13 |
| `check_u1_c69.mjs` | 17/17 |
| `check_u1_c78.mjs` | 10/10 |
| `check_u1_c80.mjs` | 10/10 |
| `check_u1_c84.mjs` | 5/5 |
| `check_unified_viewer.mjs` (root base) | **10/11 - FAIL step 01** |
| `check_u1_c63_model.mjs` | **did not run** (harness crash at boot) |
| `check_u1_c51.mjs` | **did not run** (harness crash at boot) |

Total: 377 of 378 assertions passed across 16 runners. Two runners could not start.

- **`check_unified_viewer` step 01 fails deterministically.** A direct probe found that 12 of the 388 position nodes in model revision 20 are missing from QC01's shared tree:
  - `trolley.rail.short-rail.left`, `trolley.rail.long-rail.right`, `trolley.rail.short-rail.right`
  - `hoist.loadcell.1` to `.4`
  - `headblock.twistlocks.2` to `.4`
  - `reeving.tls-cylinder.snag-manifold`, `reeving.tls-cylinder.check-valve-manifold`

  These are the U1-C85 placement keys from `e2b07f0`. The assertion reads only the model manifest and fixtures, and `artifacts/models` and `p02-ui/js` are unchanged from HEAD. The failure therefore **predates the removal and is not caused by it**. The C85 evidence did not run this check. A C85 follow-up (fix or a recorded check update) is needed before U1 approval.
- **`check_u1_c63_model.mjs` and `check_u1_c51.mjs` cannot start.** The Node VM harness stops at `views-jobs.js:86` (`document is not defined`). That line was added in C79 (`c459c63`). The C80 report already records the same failure on `c459c63`. It is unrelated to the removal.

## 4. Verdict and gate

- **TD07:** temporary-layer removal is complete and proven. Reconciliation is **not complete**: four unregistered runtime changes and the C78 record gap need the user's decision.
- **TD08:** fresh-context direct entry **PASS (23/23)**. The affected-check rerun shows one failure (the C85 shared-tree gap) and two harness crashes. All three predate the removal.

No R verdict is issued here. **U1 remains IN PROGRESS / NOT APPROVED. P04 remains gated** until explicit user U1 approval is recorded against the cleaned app plus the accepted refinements.

## 5. Notes

- The long-running demo server on 127.0.0.1:5312 (PID 8400, `serve.mjs 5312`) was not started by this run, so it was left running. It still holds the old root mapping in memory, so `/` returns 404 there now (`/index.html` returns 200). Restart it to serve the cleaned root.
- The only network activity was local loopback, plus read-only `git` on the Portal repository. Nothing was deployed and no Pages workflow was dispatched.
