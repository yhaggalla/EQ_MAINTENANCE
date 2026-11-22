# P08B FAC persistence and workflows - completion report

22 November 2026. **COMPLETE LOCALLY - builder checks only.** Builder implementation evidence only; no independent review verdict, target-environment verification or production acceptance is claimed.

## Runtime and candidate

Recommended P08B profile from `documents/prompt-pack/reference/phase-model-settings.json`: Codex gpt-6.1-sol, high; alternate Claude Code claude-opus-5-5, high. The interrupted Claude Code CLI run (runner-declared claude-opus-5-5 high) ended at its five-hour usage limit at 14:29 Asia/Colombo; transcript `C:/Users/yasas/.claude/projects/F--CODEX-EQ-MAINTENANCE/ae39f67f-c14d-4aa9-9480-190f22a807e0.jsonl`. Its existing implementation and exact prompt `docs/runs/P08B-20261122-1339.md` were preserved.

Completion: separate Codex CLI, runner-declared gpt-6.1-sol/high, exact prompt `docs/runs/P08B-complete-cli-20261122-150319.md`. Actual client is Codex; precise runtime model/effort cannot be independently introspected through this session, so the runner declaration is recorded rather than asserted as measured. No provider fallback or escalation was requested. UI/UX skill used for the phone form/accessibility check.

Branch `main`, base HEAD `372464b8d5ab1f370d54826328a163530f6e67ef` (P08); preceding P07B `a7fe736`. Existing work was snapshotted in `initial-git-status.txt`. All phase changes remain uncommitted for parent verification/commit. U1 approval is D-245; local R03 repeat PASS is `docs/evidence/R03/review-20261122-repeat-PASS.md`. Deployed G1 remains P12/R05 under D-269. P09/P10 were not started.

## Delivered scope

Requirements **S23-S26, S28, S29**, with S13/S19 authorization/concurrency/audit boundaries. Decisions D-312..D-324.

- **Persistence:** migration `20261122085135_FacJobsCyclesAndPhotos`, 13 FAC tables, job-number sequence, rowversions, quantity/state CHECKs, unique imported source identity, one live rolling/period cycle, stable job/cycle/update/photo identities. No FAC relationship to EQ equipment/positions/special jobs. P08 protected file store is reused.
- **Import:** real supplied schema-1 FAC reference embedded read-only; Admin preview shows all 114 jobs from 111 rows, saved forms/opening state, row issues and seven known source issues; saves only on confirmation. Workbook and JSON checksums recorded separately. Blank quantity is 1; blank PIC/mode/date stay null; split rows/row-14 hold/opening partial progress match the contract. Uploaded revised JSON, stale preview refusal, skip/keepAdmin/takeSource conflicts, same-source repeat, duplicate confirmation replay and permanent rerun lock after any non-import progress (including undone progress).
- **Master data:** Admin disciplines/types/frequency/settings management; optional FAC Team master-list grant through Access without Admin-page access; create/edit/deactivate/reactivate job, creator-only one-time edits before progress, stable source metadata and preserved history. No business deletion.
- **Work:** URL-filtered My work and status board/list, search/paging, phone update form, Done today/week, Hold/release with reason, detail/timeline/previous cycles, one-time and continuous closure, date/quantity/confirmation checks, same-day own-last undo, Admin correction with reason and kept values. Calendar-month, month-end/leap-year, Colombo midnight and previous-period rules. Running-hours next date is entered, never read from equipment telemetry.
- **Photos:** camera file input, up to five completion photos/update and one replaceable job picture; JPEG/PNG extension/type/signature checks, 10 MiB, decode/header cap 50 MP; EXIF orientation, metadata-stripped 1920-px full image and 320-px thumbnail in protected storage. Owner/day/Admin removal and protected reads. Windows System.Drawing.Common processing (D-313); non-Windows explicitly returns 503. Expired staging purge is bounded and triggered by a later photo upload, not a background service.
- **Exports:** filtered typed .xlsx for FAC Jobs, EQ Projects/Special, spare parts and manual status; source plus calculated FAC columns, exactly matching filter populations, 10,000-row guard, audit, no-store, no formulas from user text, export plus view-feature policy. UI links on all four lists.

## Completion repairs

The interrupted backend compiled. Completion fixed the web timeline discriminant/type error and unused callback arguments; separated displayed completed-cycle quantities from actual next-cycle form quantities; retained the opening last-done date during master edits; required a reason in Admin photo-removal UI; exposed picture history/removal and revised-JSON upload; added paging/due-flag URL filters; disabled save during photo staging; and retained idempotency keys for identical retries while changing them for edited payloads. Final screenshot inspection found duplicate editor controls after a version refresh: EditFacJob and AdminDueDate used identical sibling keys. Prefixing their keys fixes reconciliation; a new Admin refresh regression and browser uniqueness assertion cover it.

SQL fixes: shared/exclusive import locking before command idempotency recheck; current-version preview hash; no resetting Admin cycles/holds on keepAdmin/same-source reruns; duplicate/invalid import resolutions rejected; hostile PNG dimensions reject cleanly; prior-period entry keeps the latest LastDoneOn; correction reopening saves the voided empty successor before changing the reopened cycle's quantity/state; correction update quantities are bounded and sums use long arithmetic; corrected update dates feed completion/due calculations.

## Actual verification

| Check | Result and evidence |
| --- | --- |
| Full build | PASS, 0 warnings/errors; `dotnet build Cict.EqMaintenance.sln --nologo`, `final-build.log` |
| Full backend suite | PASS, 361 total: 360 passed, 1 existing live-issuer skip; `dotnet test --solution Cict.EqMaintenance.sln --no-build`, `final-tests.log` |
| Focused P08B SQL coverage | Included in full suite: 25 cases over FacImportTests, FacCycleTests, FacPhotoAccessExportTests, FacCompletionRegressionTests and FacMasterTests. Every fixture uses the AdminCli disposable guard/marker/migration on LocalDB and drops it afterward. No skipped P08B database tests. Earlier focused runs: 20/20, then 22/22 (`focused-initial.log`, `focused.log`) |
| Validation script | `.\tools\validate.ps1` PASS all steps; earlier snapshot 359 total / 358 passed / 1 skip, web 121/121, build/bundle guard (`validation.log`) |
| Final web | Typecheck, ESLint, 122/122 tests (9 files), build:host, bundle guard PASS; `web-final.log` |
| EF model vs migration | PASS: no pending model changes; `dotnet ef migrations has-pending-model-changes --project src/Cict.EqMaintenance.Infrastructure --startup-project src/Cict.EqMaintenance.Infrastructure --no-build`, `model-changes.log` (design factory; no DB connection) |
| Authenticated browser | PASS 33/33 (`browser/result.json`, 13 screenshots); `node tools/p08b/fac-walkthrough.mjs docs/evidence/P08B/browser`; real unchanged host, marked disposable SQL Server, actual shared-token/HttpOnly-cookie/CSRF/Origin pipeline with a test-only issuer stand-in, no Portal-source edits |
| Supplied source integrity | Workbook SHA256 matches bundled `sourceSha256`: a7ee8c710cd4ed379d594b659b096f0aefe07c8e6fafcafed63c3b06bea5e6d0; protected source directories have no git changes |

SQL cases cover every supplied frequency; 31 January/month-end/leap-year cases; Colombo midnight; running-hours/as-required, one-time/continuous; partial/full/over-target/future-date/confirmation; double submit and two-user conflicts; import preview/confirm/safe repeat/lock/conflict resolutions and stale preview; own-last undo, wrong-author/after-midnight refusals and Admin correction/reopen history; hold reason; photo type/size/traversal/broken/hostile-header/five/sixth/owner/reuse/protected access/removals; Management/EQ Team FAC write denials; FAC Team EQ/Admin/master denials until the optional grant; hidden-tab export refusal; source/calculated columns and formula-safe text; actual filtered synthetic EQ records.

Browser evidence includes desktop import and phone progress/photo screens. Visual inspection confirmed readable phone controls/no horizontal overflow and a scrollable, complete import preview. Browser hardware camera capture is represented by the capture input and synthetic image selection at a phone viewport, not a physical device camera.

## Attempts and qualifications

- Preserved initial browser attempt: 15/18 before harness readiness/controlled-input errors; second attempt 20/21; third attempt 20/21 at the add-job form. These are `browser-attempt-1/2/3.json` and `.log`. The harness now creates its store before probing readiness, dispatches React-compatible input events and scopes fields to the add form (it previously filled same-named list filters). One intermediate launch was refused by a syntax error before creating processes/databases; fixed and node --check passed.
- Full-suite added-settings test initially expected 409 for an absent version, which correctly returned 400. Fixed to exercise an actual stale non-null version; the failed run is kept in `full-tests-settings-expectation.log` and the final run passes.
- First EF command named the API startup project, which does not reference Design; rerun uses the existing Infrastructure design factory, without changing dependencies.
- A 32/32 browser run preceded the final unique-key UI repair; its result and correction screenshot are retained as browser-before-key-repair.json/.png. The final rerun adds an explicit single-editor assertion.
- Existing Vite >500 kB chunk warning and Three.js CJS deprecation remain; bundle guard has zero failures. One live-issuer compatibility test is skipped because EQ_P05_LIVE_TOKENS is absent, not because a FAC check was waived.
- FAC Dashboard working API/rendering/motion integration is P09. No claim of FDB01-FDB06 completion, physical-phone camera testing, deployed G1, IIS/storage ACL verification, production import, deployment or independent R04 PASS. Existing accepted prototype/dashboard assets were preserved.

Cleanup: `cleanup.json` confirms zero matching disposable test/walkthrough databases, zero listeners on 5396/5397/9356, zero remaining run storage roots, and no changes in protected source directories. The walkthrough also records its own database drop and store deletion.

Exact changed paths (`changed-files.txt`) and source hashes (`candidate.json`) are recorded in the phase evidence. Acceptance matrix: `acceptance-matrix.md`. Next prompt after parent verification/commit: **P09**; do not start it as part of this run.
