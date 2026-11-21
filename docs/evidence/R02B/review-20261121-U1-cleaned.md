# R02B independent review of the cleaned U1 app, 21 November 2026

Reviewer: eq-review-opus-high (Opus 5.5, high), fresh context, read-only. Exact prompt: `docs/runs/R02B-U1-cleaned-20261121.md`. Evidence: `docs/evidence/R02B/u1-cleaned-20261121/`. Full report as returned:

Candidate: main at HEAD a529aa6. The runtime tree equals cleaned commit 4ae5e85 (tree 1b3406293370; `git diff 4ae5e85..HEAD -- artifacts` is empty). I reviewed `git diff 83548c5..HEAD` (runtime in artifacts/prototypes/p02-ui and artifacts/models; checks in tools/) and ran everything myself on my own server, 127.0.0.1:5387, with CDP ports 9380-9394. The server and all headless Chrome instances are stopped. I made no source, tool, record or documents/ edits and contacted nothing external. The pre-existing `M docs/runs/R02B-U1-cleaned-20261121.md` is not mine.

Evidence I wrote: docs/evidence/R02B/u1-cleaned-20261121/ (td07.json, td08/td08-direct-entry.json, probe/*.json plus 15 screenshots, runners/*.json). Scratch copies of the runners are in tmp/r02b-cleaned-20261121/.

## Findings, by severity

### F1 - MEDIUM, proven defect (AM08 / S07 / SOW V2 rev 8 section 4.1): no Specs action, and the floating card does not show current specs

- **What the authority says:** Pack 2.4 and SOW rev 8 require that each Spare part status card offers Specs for an original part or History for a replaced part, and that the floating card shows the current specifications. Sources: ACCEPTANCE_CHECKLIST.md:137, APPROVED_REQUIREMENTS.md:68, SOW_V2.md:106, prompt-pack README.md:12, D-240.
- **What the runtime does:**
  - artifacts/prototypes/p02-ui/js/panel-tabs.js:204 shows a button only when `r.condition === 'replaced'` (History). Original parts get no Specs action.
  - `P.spareHistory` (panel-tabs.js:244-276) renders only a "Previous spares" section (line 273). It has no current Brand / Model / Serial block.
- **Probe evidence (probe/probe1.json):**
  - Original rows' actions = ["Update condition"]; replaced rows' = ["Update condition|History"]; `specsBtn: false`.
  - History card text is limited to the header plus "Previous spares Removed 12 Aug 2026 ..." (screenshot probe/qc01-spare-history.png).
- **Origin:** The Specs button existed in cb0fc59 and was removed in 18573dc. That commit is labelled U1-C76/C77 (model work) and says it "also includes the other pending working-tree changes". No decision records the removal. D-240 and SOW rev 8 were written on 21 November from cb0fc59's description, not from the current runtime.
- **Trigger:** Open any QC Spare part status card for an Original part, or open History on a Replaced part.
- **Consequence:** AM08 fails as written, and the authority text the user would approve U1 against does not match the app. Impact is limited: current specs are still visible when a row is expanded (C78 one-line detail).
- **Needed correction (either):** (a) restore a Specs action on Original rows that opens the floating card with current specs, and add current specs to the History card; or (b) get the user's explicit decision that the C78 inline detail replaces Specs, record it, and amend S07/AM08/SOW section 4.1/README/D-240 on that instruction. In both cases, add an assertion: check_u1_c69 currently passes 17/17 without testing Specs.

### F2 - LOW, test-harness defect, not a product bug: the C63 model and C51 runners do not run as committed

- **Cause:** views-jobs.js:86 registers `document.addEventListener` when the script loads. The Node VM harness provides no `document`, so both runners stop there. check_u1_c51.mjs also has no localStorage stub, so after a `document` stub is added, `createEquipment` returns 503 `local_status_storage_failed`. REGRESSION_README says this is a "409 local_status_changed", which is inaccurate.
- **Why it is the harness:** In the browser the listener is correct, and the browser suites pass (C63 browser 68/68, tabs 20/20).
- **Results with stubs (scratch copies):** with a `document` stub present only while scripts load, plus a Map-backed localStorage stub: C63 model 55/55, C51 41/41. A `document` stub that stays in place makes manual-status.js:155 (`M.sessionOnly = !!window.document && !locks()?.request`) switch to session-only mode, which falsely fails the AM06 reload check, so any fix must stub only during load.
- **Consequence:** The committed AM05/AM06/C51 regression coverage is silently unusable.
- **Correction:** Fix the harnesses (stub during load, or guard the listener with `typeof document`), add a storage stub to C51, and correct the README. Not blocking.

### F3 - LOW, regression-suite drift

- REGRESSION_README.md lines 25 and 36 still name check_u1_c70.mjs as current coverage for the collapsed Mechanisms panel and the Excel filter. It fails 2/12 because C80 replaced the C70 tree (docs/evidence/U1/qc-list-c80/REPORT.md:92). No passing active runner asserts AM08's collapsed/Excel defaults.
- Verified independently: tree `hidden`, toggle `aria-expanded=false`, `excel-only` checked, "400 of 583" (probe1.json, qc01-tree-open.png).
- **Correction:** Retire or update C70, move those assertions into C80, and update the README.

### F4 - LOW, flaky runners

- check_u1_c64_browser: first run 58/59 (TV single page `pages:3` at 586 ms, stale `fleetTvState`); rerun 63/63.
- check_u1_c80 L7 ("Loading Technical..."): failed while another browser was running; 10/10 alone.
- **Correction:** Wait on state instead of fixed delays.

## Unresolved question / record issue

The scope cites a prior independent PASS at docs/evidence/R02B/review-20261028-U1-C64.md. That file does not exist. The only 28 October PASS is review-20261028-U1-C63.md, and HANDOVER.md:133 lists the C64 recheck as pending. So U1-C64 (9038b68) had no earlier independent review. This review covers it: C64 runner 63/63, and the probe shows the pulse running on exactly the 6 Isolated cards, 0 under reduced motion and motion=off, and Ready cards static. The record should be corrected.

## Checks actually run (all against the reviewer's own server)

Wrapper removal: TD07 18/18. TD08 23/23: root opens the app directly at 1920/1366/375; no wrapper requests, storage keys or console errors; every former wrapper path returns 404; curl probes returned 403 for serve.mjs and 404 for traversal attempts.

| Runner | Result |
|---|---|
| check_unified_viewer | 11/11 |
| C63 browser | 68/68 |
| C63 tabs | 20/20 |
| C64 | 63/63 (rerun) |
| C66 | 14/14 |
| C68 | 13/13 |
| C69 | 17/17 |
| C78 | 10/10 |
| C80 | 10/10 (rerun alone) |
| C84 | 5/5 |
| C35 | 11/11 |
| C57 (FAC charts, TV, phone) | 34/34 |
| C50 model | 49/49 |
| C50 browser | 23/23 |
| C51 browser | 20/20 |
| r02b_round2 | all PASS |
| C63 model / C51 model (stubbed copies) | 55/55 and 41/41 |
| C70 | 2/12 (superseded, see F3) |
| model validate.mjs | validated (423 nodes) |
| check_bindings (written to tmp) | 11/11 |

Identity check: all 170 position IDs from 83548c5 retained with unchanged key, sub and equipment (0 missing); new rows get fresh `pp-`/`mp-` IDs; equipment, job IDs and statuses identical; no orphaned events or lines.

Independent probes:
- AM10: exactly 5 KPIs (Active, Ready %, Ready, Long term isolated EQ, Spare parts overdue); 61 + 6 = 67; overdue KPI (2) matches the spare register; Overdue n tags match per equipment (0 mismatches); the filter shows only the 1 equipment with overdue parts, combines with type QC and excludes retired; TV renders the 5 KPIs as static divs.
- AM11: no horizontal overflow or clipping at 1920/1366/tablet/375/TV; no Maintenance/Unreported/CMMS/Daily text.
- AM08/AM09: QC01 3D renders at 1920/1366/375; tabs Spare part status (default), Projects/Special, Technical; a saved `?view=flat&panel=maintenance` link opens 3D on Spare part status; RTG and ES show "3D view not available in stage 1" with the three tabs and no leaks; a stale group link shows a 422 notice.
- FDB01: no Completed card in normal or TV view; KPIs Active, In progress, On hold, Overdue, Due in 7 d, On time, Today's checks.
- AM05: status dialog offers exactly Ready for OPS / Isolated, nothing preselected, reason required for Isolated.
- Role ceilings: Management and FAC Team setStatus/createEquipment/job progress 403 with state unchanged; noAccess reads/exports 403; Management with export off 403 on both exports; Admin routes 403 for Management and FAC Team; Management sees "Read-only" and no Open in Jobs.
- Network: zero external requests, no HTTP failures, no console errors.
- AM02/AM07: /eq/jobs/daily resolves to Special with a "removed" notice; /admin/eq/cmms resolves to Equipment with `removed=integration`.

Acceptance IDs evaluated: AM01-AM11 (AM08 fails on the Specs clause, F1), FDB01, TD07, TD08.

PASS on everything except F1. F1 needs either a repair or a user-authorized requirement amendment, followed by a focused repeat of this review. This verdict approves nothing for U1 and does not advance any phase.

VERDICT: NEEDS FIXES
