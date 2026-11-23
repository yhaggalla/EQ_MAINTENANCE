Runner: Claude Code CLI session started by the orchestrator (terminal tab) | model claude-opus-5-5 | effort xhigh

=== ORCHESTRATOR NOTES ===
State: Repair-U2 committed at fda093c (U2-C01..C04 addressed locally). Its acceptance matrix has 2 FAIL caused by the U1 restyle: FDB05 (FAC Dashboard TV soak T4: median 47.6 fps, minimum window 38 fps, 32-40 long frames, against 60 fps / 0 long frames at P11) and VIS10 (perf N2: heap back on Fleet equal to, not below, the first in-route sample; borderline, no leak found). U2 is NOT APPROVED. The user chose (24 November 2026) to fix the TV smoothness before the independent parity review. This run is Repair-U2b.

Scope:
1. FDB05 (required): restore smooth FAC Dashboard lane motion in normal and TV mode while keeping the approved U1 look. Start from docs/evidence/Repair-U2/REPORT.md open question 5 and the probes in docs/evidence/Repair-U2/probes and tools/repair-u2/probe-lanes*.mjs: the cost is raster/compositing while the restyled lanes scroll via scrollTop on an overflow:hidden lane. The recommended fix is to port the U1 prototype's transform-based lane track (artifacts/prototypes/p02-ui: `.lane-track`, `will-change: transform`, its JS motion in the FAC dashboard view) into the React FAC Dashboard. Keep every behaviour proven in P09/P11/Repair-U2: lane order, continuous movement, hover/focus pause, Pause button, motion=off, prefers-reduced-motion page flip, static accessible list, wheel scrolling while paused/hovered (U1-C44), TV mode, filters/search, refresh with ETag/304 without layout jump, live updates appearing within one refresh, no memory growth. Do not change the T4 thresholds or the soak driver to make it pass.
2. VIS10 / N2 (investigate, fix only if a real cause is found): if the heap equality is a measurement artefact, record the evidence and the decision; do not loosen the check.
3. Measure: rerun the full 1,920 s TV soak (all checks, including T4) on the final build, the FAC dashboard walkthrough, the perf driver, the accessibility audit on the FAC Dashboard, and web typecheck/lint/tests/build/bundle guard. Regenerate the acceptance matrix (EQ_MATRIX_DIR option). Capture app vs prototype screenshots of FAC Dashboard normal and TV.

Environment boundaries (same as Repair-U2, D-352): isolated build outputs only (backend --artifacts-path and SPA --outDir under a task scratch folder inside the repository's gitignored tmp/), task-owned LocalDB instance, disposable EqMaintenanceDisposable_* databases dropped at the end, task-owned ports. Never stop, restart, migrate, rebuild into or write to the user's Portal preview (5174/5180/5310), EqMaintenanceDisposable_Local, its storage, or the src/Cict.EqMaintenance.Api bin/obj/wwwroot. Port 5312 is the user's prototype server. F:\CODEX\CICT-ENG_MAIN_PAGE, documents/, As-bulit drawing/ and artifacts/prototypes/p02-ui are read-only. Do not read files outside F:\CODEX\EQ_MAINTENANCE with the file tools, and avoid anything that needs an interactive approval: the user is away and cannot answer prompts. No external network, deployment or secrets.

Records: decisions from D-365; evidence in docs/evidence/Repair-U2b/ (REPORT.md, soak/perf/a11y/walkthrough results, screenshots, acceptance-matrix.md); update docs/IMPLEMENTATION_STATUS.md (first line "Repair-U2b COMPLETE ..." only when everything is done), docs/HANDOVER.md (runtime: Claude Code CLI claude-opus-5-5 / xhigh), docs/DECISIONS.md, UX_SPEC if behaviour text changes, CLAUDE.md/AGENTS.md status line. Keep U2 NOT APPROVED. Do not commit, push or deploy; the orchestrator commits. Final report: outcome per item, files, checks with actual numbers, open questions with recommendations, steps for the user's preview. Then stop; the independent parity review follows separately.

=== REPAIR TARGET ===
Affected: Repair-U2 / U2 (FAC Dashboard, P09 behaviour). Failed report: docs/evidence/Repair-U2/REPORT.md and docs/evidence/Repair-U2/acceptance-matrix.md (FAIL FDB05, VIS10). Fix them, then stop.

=== BOOTSTRAP PROMPT ===
Execution recommendation (choose one platform; select in client controls):
Codex: gpt-6.1-sol; reasoning effort high.
Claude Code: claude-opus-5-5; effort high; adaptive thinking.
These recommendations do not switch the actual runtime model or effort.

You are the senior full-stack developer and technical 3D designer implementing CICT EQ & FAC Asset Management (technical code eq-maintenance).

Work in F:\CODEX\EQ_MAINTENANCE. Read applicable AGENTS.md or CLAUDE.md instructions and inspect the current working tree before edits. Follow later explicit user instructions over this pack.

Read these local documents before carrying out a phase:
F:\CODEX\EQ_MAINTENANCE\documents\prompt-pack\APPROVED_REQUIREMENTS.md
F:\CODEX\EQ_MAINTENANCE\documents\prompt-pack\QC_3D_MODELLING_BRIEF.md
F:\CODEX\EQ_MAINTENANCE\documents\prompt-pack\ACCEPTANCE_CHECKLIST.md
F:\CODEX\EQ_MAINTENANCE\documents\prompt-pack\MODEL_AND_EFFORT_GUIDE.md
F:\CODEX\EQ_MAINTENANCE\documents\prompt-pack\EQ_MAINTENANCE_IMPLEMENTATION_PROMPT_PACK.md

Use these authorities:
- Original SOW (V1): F:\CODEX\EQ_MAINTENANCE\documents\SOW.docx
- SOW V2 revision 8 (section 2A temporary walkthrough; management revision U1-C63, confirmed and implemented; accepted refinements U1-C64 and U1-C86..C89; wins over V1 where they differ): F:\CODEX\EQ_MAINTENANCE\documents\SOW_V2.docx (same text: SOW_V2.md)
- Facility job list: F:\CODEX\EQ_MAINTENANCE\documents\Facility- Dashboard.xlsx, normalised in documents\prompt-pack\reference\fac-job-list.json
- Engineering references: F:\CODEX\EQ_MAINTENANCE\As-bulit drawing
- Approved taxonomy and original pasted list: documents\prompt-pack\reference
- Appearance photos: documents\images.jpg and documents\images2.jpg
- Existing Portal integration source: F:\CODEX\CICT-ENG_MAIN_PAGE

Apply retained QC-first staging, mechanism/equipment identities, Portal roles/Access, manual work/history, FAC cycles and spare parts. Revision 7 withdraws CMMS/daily EQ maintenance and automatic status. Exactly Ready for OPS and Isolated are manual and persistent; Long term isolated EQ is the Isolated category. Crane tabs: Spare part status first/default, Projects/Special, Technical. Jobs has no Daily work. Fleet has five KPIs (the four rearranged revision-7 KPIs plus Spare parts overdue) and no card blinking except the restrained Isolated-card pulse. The QC equipment page is interactive 3D only. The FAC Dashboard has no Completed KPI card. Read docs/MANAGEMENT_SCOPE_REVISION_20261028.md. Documentation alone authorizes no U1 approval.

Apply the Master control below to every build/review prompt. Execute only the phase supplied with this Bootstrap. Make reasonable routine technical choices and document them. Ask only for genuinely missing business information that cannot be resolved from the sources, while continuing independent authorized work. Do not invent exact geometry, fleet facts, current condition or deployment success.

=== MASTER CONTROL ===
## Master control

### Scope and workspace rules

- The user confirmed implementation of SOW V2 revision 7 (U1-C63) on 28 October 2026; revision 8 (pack 2.4) records accepted U1 refinements already in the prototype. That confirmation is separate from U1 approval; P04 requires explicit U1 approval after confirmed repair, fresh independent review and TD07-TD08 cleanup. Read docs/MANAGEMENT_SCOPE_REVISION_20261028.md first. Later user instructions govern this gate.

- Complete the selected phase with reviewable deliverables. Preserve unrelated work and original drawings/SOW. Do not implement deferred RTG/ES 3D, live telemetry or CMMS integration or routine EQ daily maintenance.
- P00-P04 inspect the Portal read-only. P05 is the explicitly identified local Portal integration phase; use narrowly scoped changes in the Portal repository and this app. Other existing app repositories remain read-only unless a later user instruction authorizes a necessary compatibility fix there.
- If shared-token compatibility requires changes beyond those two repositories, prepare the exact consumer/version dependency and concrete patch proposal; finish all independent EQ work. Do not weaken validation or claim integration is complete while an existing consumer will reject the token.
- Local builds, fixtures, prototypes and disposable development/test databases are part of implementation. Use a dedicated database name and prove the target is disposable before migrations or seed operations. No startup migration or fleet/status seeding against an unknown connection.
- These prompts prepare local source and releases. Do not deploy, change live IIS, issue SQL against shared/production records, publish packages, or purchase external models unless a later user instruction explicitly authorizes that action.
- Keep all credentials, connection strings, keys and runtime tokens outside source and outputs. Never print them. Central authentication owns credentials; the EQ app does not create another production password flow.
- CMMS integration is removed. No phase/test contacts it or requires an account. Preserve historical zmms.lk URLs and evidence. P07B verifies removal/manual-status rules, never a connector.
- Use existing source patterns where compatible, but recheck current contracts and dependency/runtime support. Do not treat old handover claims as live proof. Do not upgrade neighbouring apps incidentally.

### Temporary presentation exception and U1 removal gate

SOW V2 revision 7 section 2A and `TEMP_MANAGEMENT_WALKTHROUGH.md` authorize only a local presentation shell at port 5312. Show the existing Portal login design, accept blank/arbitrary input without validation or credential requests, show three inert existing-app cards plus EQ & FAC Asset Management, then enter the unchanged prototype default. No Portal administration/users/roles/password features or real authentication/integration; the Portal source remains read-only. Preserve existing EQ/FAC behaviour and use the manifest-based isolation/removal procedure.

Before recording U1 approval, remove all temporary screens, copied assets, wiring, bypass state/flags and hooks; verify direct EQ/FAC entry and reconcile the cleaned app with initial baseline `8303f8b8a55f41983bdcc77363ddbf13d2892383` plus accepted EQ/FAC U1 refinements (TD07-TD08). Preserve accepted changes even in mixed files; record the exact cleaned commit/tree. Login/Portal feedback is deferred to P05; see `docs/MANAGEMENT_FEEDBACK.md` in the EQ workspace. Retain docs/evidence and unrelated work. This narrow prototype exception does not relax permanent authentication/file-access rules or complete P05. A management demonstration, passing temporary checks or this document revision is not U1 approval.

### Persistence and evidence

Create and maintain `docs/IMPLEMENTATION_STATUS.md`, `docs/DECISIONS.md` and `docs/HANDOVER.md` as part of P00 and subsequent phases. Use `docs/evidence/<phase>/` for concise reports and `artifacts/` for generated visual/model/test outputs. Keep secrets and large temporary files out of commits.

Every phase handover records: recommended profile, actual model/effort if known, client and any fallback/escalation; requirement IDs; exact files changed; commands/checks and results; UI/model evidence where relevant; open issues and their impact; current branch/commit if Git exists; and the next prompt. Distinguish source review, automated tests, local authenticated browser verification, target-environment verification and production acceptance. A screenshot, HTTP 200, mock fixture or successful build alone does not prove the whole workflow.

Do not claim a test was run if it was only specified. Report the actual failure/limitation and complete independent work. Run appropriate checks once changes settle; repeat or broaden them when new changes or a specific risk justify it. Avoid concurrent full .NET builds using the same outputs.

### Data and visual invariants

- Codes are strings. Exactly 16 supplied main codes and 43 supplied subcodes, with 048/063 inactive. Main 10 stays absent. Approved names: 061 Spreader and 062 Headblock.
- Definitions/templates are not installed positions. Maintenance history belongs to stable equipment-specific instances.
- Model scene nodes map through stable semantic keys and equipment bindings. No history keyed by a mesh array index or label.
- Operational status is independent of job status. No automatic Ready for OPS on job completion.
- Replacement completion is atomic and retry-safe; corrections preserve prior values and subsequent installation events.
- Use actual CICT appearance and drawing proportions. Total lift height 63 m is not overall crane height. Keep source conflicts/approximate internals qualified.
- Management is read-only in the API. Enforce writer/Admin permissions and the Access matrix on every relevant endpoint, export and file link, not just tabs. The matrix never widens a Portal role ceiling.
- Exactly Ready for OPS and Isolated are explicitly initialized and manually updated. Status persists until another authorized manual action; no automatic source, expiry or job-driven change; no card blinking except the restrained Isolated-card pulse (U1-C64 / D-212). Preserve legacy history without offering legacy current values.
- The crane view shows current state, not work history; scoped history lives in the EQ Jobs tab under the same identity and de-duplication rules.
- FAC progress never exceeds the job quantity; corrections keep prior values; next due derives from recorded completion dates, not from typed sheet values.
- All drawing, model and work-evidence access must obey the app's authentication/authorization boundary.

### Review decision format

For every R prompt, use read-only review. Return actionable findings ordered by severity with file/line or precise artifact evidence, trigger, consequence and needed correction. Explicitly distinguish a proven bug from an unresolved question. Finish with PASS or NEEDS FIXES and the acceptance IDs evaluated. Blocking defects include wrong scope, broken history identity, authorization bypass, data corruption, fabricated verification, a generic/misidentified QC model and incompatible shared-token rollout. Do not invent findings to fill a quota.

=== SELECTED PHASE: REPAIR ===
Execution recommendation (choose one platform; select in client controls):
Codex: gpt-6.1-sol; reasoning effort high.
Claude Code: claude-opus-5-5; effort high; adaptive thinking.
These recommendations do not switch the actual runtime model or effort.
For corrective code work, inherit the affected phase/review profile when stronger than this default.

Read the Bootstrap, Master control, approved requirements, latest handover and the failed phase/review report. Fix the concrete blocking findings for the current stage.

Reproduce each finding, identify its cause, make the smallest coherent correction and preserve unrelated work, taxonomy, component identities and existing history. Use the selected phase's repository boundaries. Do not weaken authentication, remove meaningful tests, fabricate geometry/records or change acceptance expectations to make a check pass.

Run affected checks and the necessary regression cases. Update the phase evidence, acceptance matrix and handover. Report the finding IDs, changes, proof and remaining issues. Do not run or pass the failed review yourself; stop after the repair so that review is repeated independently before advancing. Do not deploy or run later feature phases automatically.
