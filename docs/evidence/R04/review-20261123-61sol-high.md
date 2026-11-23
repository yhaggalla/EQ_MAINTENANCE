# R04 independent repeat — 23 November 2026

**VERDICT: PASS** for the local R04 review of `main` at `4abd4cf37846fbf8302758b232022ea55431dbd2`. All four original findings are closed on the evaluated candidate. No new actionable defect was found in the reviewed source or exercised workflows. This verdict does not complete P11, Stage 1 acceptance, deployed G1 or production acceptance.

The requested fresh Codex CLI profile was **gpt-6.1-sol / high**, overriding R04's recommended **gpt-6-astra / xhigh**. The supplied run instruction declares that requested profile; actual runtime model/effort cannot be independently introspected here and are recorded as **Unverified**, rather than inferred from the prompt. No fallback, model switch or delegated agent was used. The existing run prompt `docs/runs/R04-61sol-20261123-093839.md` was preserved.

The initial tracked tree was clean. Its one untracked run prompt was present before this review. Application source, existing tests, protected authorities, Portal, other applications and project ledgers were not edited. No commit, deployment, IIS change, package publication or shared/production SQL operation was performed. Port 5312 was not used or stopped.

## Findings and closure of the original R04 findings

There are **no open proven findings** to order by severity. The original report remains historical evidence; these closures use fresh execution and inspected source/tests, rather than the repair builder's results.

| Original finding | Fresh verification and result | Source and acceptance IDs |
|---|---|---|
| High — daily correction moves work outside its recorded period | `fac-repairs` reproduced the original daily correction request against new SQL records. It returned **422 `date_outside_cycle`**; today's completion and quantity remained intact and no correction entry appeared. Full SQL tests independently exercised daily and weekly work/completion dates, atomic refusals, valid in-period changes, prior values, same-key replay and stale versions. **Closed.** | `FacAdmin.cs:71,93,123`; `FacWork.cs:382`; `FacCompletionRegressionTests.cs:38`. **FAC03, FAC05, FAC07, FDB01**. [Daily probe](repeat-20261123-61sol-093839/fac-repairs/daily-correction.json) |
| High — running-hours completion omits or misorders next due | Both ordinary progress and Admin correction refused missing due dates with **422 `next_due_required`**, preserving partial progress. A backdated final update could not use a due date on the effective latest work date. A valid later date succeeded through the Admin UI and ordinary API path; successor basis/date, audit and completion survived a real host restart. SQL tests covered both paths, refusal rollback and concurrent same-key replies. The interval-date regression also passed. **Closed.** | `FacWork.cs:348,393`; `FacAdmin.cs:93`; `FacCompletionRegressionTests.cs:10,80`. **FAC03, FAC04, FAC07**. [Admin correction](repeat-20261123-61sol-093839/fac-repairs/running-hours-correction.json), [date ordering](repeat-20261123-61sol-093839/guard-repairs/running-hours-effective-completion.json), [restart](repeat-20261123-61sol-093839/fac-repairs/after-host-restart.json) |
| Medium — activate a stale binding after removing the verified association | Fresh API validation and activation both refused the stale draft with **422 `model_not_verified`**. The baseline remained active; the draft remained unchanged. Restoring the reviewed family enabled activation and its duplicate request, superseding the baseline once. SQL tests additionally exercised a different family and activation waiting on a real association-writer lock; refusal retained binding/audit state. **Closed.** | `SceneBindingAdmin.cs:158,173`; `AdminEndpoints.cs:96,115`; `SceneViewerTests.cs:113`. **VIS05**, binding rule **B1**. [Fresh probe](repeat-20261123-61sol-093839/guard-repairs/stale-model-binding.json) |
| Medium — missing approved QC workbook grouping and panel searches | The bound-QC run passed **71/71**, including the original 51 viewer checks and 20 workbook checks across **1920×1080** and **390×844**. It verified a collapsed drawer, checked Excel filter, all 400 source rows with honest reference-only rows, grouped selection/highlights, exact-position drill-down, all three scoped searches and no-match states, saved links and actual Jobs navigation. Group links intentionally use equipment history under D-345; part links use exact history. **Closed.** | `ReadModels/QcWorkbook.cs`; `ReadModels/FleetRead.cs`; web `fleet/EquipmentPage.tsx`, `WorkbookTree.tsx`, `CurrentPanel.tsx`, `qc/workbookScene.ts`. **AM08, AM09, HIS05, HIS06**. [Results](repeat-20261123-61sol-093839/qc-viewer/result.json), [desktop](repeat-20261123-61sol-093839/qc-viewer/r04-desktop-group.png), [phone](repeat-20261123-61sol-093839/qc-viewer/r04-phone-group.png) |

Infrastructure source locations above are under `src/Cict.EqMaintenance.Infrastructure/`; API locations under `src/Cict.EqMaintenance.Api/Endpoints/`; SQL tests under `tests/Cict.EqMaintenance.Api.IntegrationTests/`. See [source review](repeat-20261123-61sol-093839/SOURCE_REVIEW.md) and [verified source-location search](repeat-20261123-61sol-093839/reviewed-source-locations.txt) for the wider source inspection.

## Executed checks and full local R04 scope

`tools/validate.ps1` passed: **388 backend tests passed / 1 skipped**, zero build warnings/errors; **151 web tests passed**, plus typecheck, lint, host build and bundle guard. The one skip was the explicitly optional live-issuer token test because `EQ_P05_LIVE_TOKENS` was absent. The log contains actual command steps and results. [Validation](repeat-20261123-61sol-093839/validation.log)

The browser runs used the current EQ host, real dedicated **marked SQL Server LocalDB databases**, protected stores, real profile provisioning and authenticated shared cookies signed by a **local test issuer stand-in**. Records and users were explicitly synthetic. Test-host SQL suites use their isolated test authentication. None of this is represented as actual fleet facts or a production Portal sign-in.

| Fresh run | Result | Scope and evidence |
|---|---:|---|
| FAC repair probes | 8/8 | Original date/due requests, valid Admin UI correction, restart persistence. [Results](repeat-20261123-61sol-093839/fac-repairs/result.json) |
| Binding and due-order probes | 6/6 | Stale activation refusal, restored activation/replay and effective completion ordering. [Results](repeat-20261123-61sol-093839/guard-repairs/result.json) |
| Admin | 23/23 | Catalogue, explicit initial status/model registration, two independent installed sets, template changes/deactivation, parameter source conflicts and Access ceilings. [Results](repeat-20261123-61sol-093839/admin/result.json) |
| EQ work | 27/27 | Writer creation/completion, distinct replacement records, original/unknown states, condition history, cancellation, Admin reopen, protection of later installations and Management/FAC write denials. [Results](repeat-20261123-61sol-093839/eq-work/result.json) |
| Manual status/removal | 30/30 | Persistent explicit Isolated/Ready, actor/reason/audit, real host restart, equipment independence, removed APIs/controls and no external browser requests. SQL tests separately simulate Colombo midnight and work/FAC/due events. [Results](repeat-20261123-61sol-093839/manual-status/result.json) |
| Protected files and scoped history | 28/28 | Import/repeat of 47 references, protected evidence, invalid/traversal uploads, anonymous/guessed URLs, foreign targets, PDF ranges, unavailable-file recovery, deep links and exact/descendant history. [Results](repeat-20261123-61sol-093839/files-history/result.json) |
| FAC | 33/33 | Preview/confirmation of 114 jobs, blank/split/hold rules, safe import conflict resolution and lock after progress, phone photo uploads, partial/full/next-cycle progress, same-day undo, corrections, hold/release, role denials and filtered exports. [Results](repeat-20261123-61sol-093839/fac/result.json) |
| Fleet/FAC dashboards | 47/47 | Five reconciled Fleet KPIs; active-Isolated-only pulse, Pause and reduced motion; FAC KPIs without Completed, lane order/motion, 8-second reduced-motion paging, stale refresh, filters, TV and phone/proof access. [Results](repeat-20261123-61sol-093839/dashboards/result.json) |
| Bound QC | 71/71 | Real picking and keyboard identity, workbook/current-state navigation, two-crane isolation, delayed current-state results, cancelled model loads, model/WebGL/context failures, 60 equipment switches and disposal. [Results](repeat-20261123-61sol-093839/qc-viewer/result.json) |
| Separate two-QC/history probe | 8/8 | Different replacement serials at the same model node on both QCs; exact Jobs links/history; a **2.5-second delayed QC01 history request** never rendered in QC02; replacements preserved status and only explicit authorized Ready changed it. [Results](repeat-20261123-61sol-093839/history-race/result.json), [screenshot](repeat-20261123-61sol-093839/history-race/exact-history-qc02-after-delay.png) |

These are **281/281 harness assertions**, including setup assertions, not 281 distinct acceptance requirements. The full SQL run also exercised injected completion failures with persisted rollback assertions, same-key concurrent replay, competing edits, multi-line atomicity, corrections/reopen after a later replacement, quantity/serialized positions, unknown initial values, business dates, model-version reordering/orphan refusals, Access revocation, direct payload/route/file/export denials and immutable prior/audit records.

AM01–AM11 and retained EQ/FAC behavior were evaluated. All **97 permanent acceptance IDs** are mapped in the [acceptance matrix](repeat-20261123-61sol-093839/acceptance-matrix.md): **88 PASS for the evaluated local case, 7 BLOCKED for the stated wider environment/manual portions, 2 NOT RUN release cases**. There are no FAIL rows. These case-level limits are not silently converted into complete Stage 1 acceptance.

The fresh source/host-web removal scan passed all five checks. Taxonomy re-parsing passed **215/215** comparisons against the original pasted source. All 38 drawing PDFs and the FAC workbook match their recorded source hashes. The old top-level drawing path is absent; the verified sources are under `Drawings and manuals/As-bulit drawing`. [Removal scan](repeat-20261123-61sol-093839/removal-source-scan.json), [taxonomy](repeat-20261123-61sol-093839/taxonomy-validation.json), [source integrity](repeat-20261123-61sol-093839/source-integrity.json)

The model was rebuilt into scratch and validated without overwriting registered assets. Its GLB and landmarks are byte-identical; the manifest differs only in generator commit/clean-tree provenance. The current authenticated model was visually compared with the J526A00 raster and supplied photos. Its qualified drawing-family geometry is recognizable; no fleet applicability or vendor internals were invented. [Model validation](repeat-20261123-61sol-093839/model-validation.json), [comparison](repeat-20261123-61sol-093839/model-comparison.json), [source/model review](repeat-20261123-61sol-093839/SOURCE_REVIEW.md)

## Commands, driver behavior and limits

Commands executed from the repository root:

```powershell
& tools/validate.ps1
node tmp/r04-repeat-20261123-093839/run-suite.mjs
node tmp/r04-repeat-20261123-093839/history-race.mjs docs/evidence/R04/repeat-20261123-61sol-093839/history-race
python -I tools/p00/validate_mechanisms.py --out docs/evidence/R04/repeat-20261123-61sol-093839/taxonomy-validation.json
node tools/model-generator/generate.mjs --out tmp/r04-repeat-20261123-093839/model-rebuild
node tools/model-generator/validate.mjs --dir tmp/r04-repeat-20261123-093839/model-rebuild --out docs/evidence/R04/repeat-20261123-61sol-093839/model-validation.json
node tmp/r04-repeat-20261123-093839/source-audit.mjs
node tmp/r04-repeat-20261123-093839/coverage.mjs
& tmp/r04-repeat-20261123-093839/cleanup-check.ps1
```

The suite's nine exact child commands, timestamps and exits are in [walkthrough-exits.json](repeat-20261123-61sol-093839/walkthrough-exits.json); results/database/port metadata are in [review-summary.json](repeat-20261123-61sol-093839/review-summary.json). The separate history command returned exit 0. Repository walkthroughs and saved scratch probes were inspected and rerun; probe copies changed only disposable database/store prefixes. Probe source and orchestration are archived in [drivers](repeat-20261123-61sol-093839/drivers/README.md), with [provenance](repeat-20261123-61sol-093839/scratch-provenance.json). Output was redirected to the corresponding `.log` files; credentials, signing keys and runtime tokens were not recorded.

No application/browser harness assertion failed or required a retry. The first **read-only cleanup checker** stopped because an empty process query had not created its optional history-browser inventory file. The checker was corrected to tolerate an absent inventory and additionally enumerate recent harness profiles; the repeat verified cleanup. This was a checker error, not an app defect. The shell launcher also repeatedly emitted a `System.Data.SqlClient` / `SqlGuidCaster` type-load diagnostic before executing commands; actual child exits and resulting artifacts were checked rather than treating that message as an application failure. Web validation retained its non-failing canvas-test, Three CJS and chunk-size diagnostics.

Unverified portions are explicit in the matrix: **AUTH01, AUTH05, AUTH07, OPS02–OPS04 and FDB05** retain actual Portal/live-consumer, full screen-reader/manual accessibility, office-PC, offline rehearsal or 30-minute-soak limits. **OPS05–OPS06** release/rollback work was not run. A physical phone camera was not used; phone checks used a browser viewport and actual photo uploads. No new 30-minute FAC TV soak was claimed from prior P09 builder evidence.

Development-machine counters were recorded, not extrapolated to the office PC: Intel UHD 630 headless hardware attempt, **1.948 s** usable load, **63.0 FPS** over ten seconds, **180 draw calls / 80,650 triangles** in Overall and **245 / 96,300** in Technical. Across 60 QC switches GPU counts/listeners stayed steady with one live viewer; zero remained on Fleet. Heap still rose within the route (last-30 slope **33.1 KB/navigation**) and fell to **8.51 MB** on Fleet; this does not establish a long-duration memory soak.

## Cleanup and handover

Each harness dropped only its own marked database, removed its own protected store and closed its own browser/host. Final read-only checks found **zero local `EqMaintenanceDisposable_*` databases**, no run stores, known/recent harness browser profiles, task listeners or host/browser processes. Port 5312 was unbound at preflight and postflight. No extra resource was deleted by the cleanup checker. [Cleanup](repeat-20261123-61sol-093839/cleanup.json)

Final HEAD remains `4abd4cf`; tracked diff is empty. New review files are confined to this unique evidence directory and the run's ignored scratch directory. The pre-existing untracked run prompt remains. Project ledgers, source, existing tests and protected materials are unchanged. No commit was made.

The parent orchestrator should inspect this evidence and then record/commit the review. **P11 is the next phase after that inspection; it was not started here.** U1 and the recorded local R03 PASS remain separate prior gates. **Deployed G1 stays P12/R05 under D-269; shared EQ remains disabled pending that gate.**

**VERDICT: PASS**

Parent runtime verification: fresh Codex CLI `gpt-6.1-sol`, reasoning effort `high`, confirmed in the CLI rollout turn context. User override of the pack R04 `gpt-6-astra`/`xhigh` profile. [Runtime record](repeat-20261123-61sol-093839/runtime-profile.json).
