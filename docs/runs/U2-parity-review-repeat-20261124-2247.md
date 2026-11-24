Runner: fresh independent Claude Code CLI session started by the orchestrator (terminal tab) | model claude-opus-5-5 | effort high | read-only review (repeat, focused)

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

=== SELECTED REVIEW: U2 PARITY REVIEW - REPEAT (read-only, independent) ===
Context: the first independent U2 parity review of 02fff54 returned NEEDS FIXES (docs/evidence/U2-parity-review/review-20261124-0615.md: F1-F7, Q1-Q3). The user's decisions are in docs/DECISIONS.md, section "2026-11-24 U2 parity review outcome and user decisions" (port F4-F7; Q1 equal value and unit with one blank condition agree; Q2 spare counts as in U1). A builder agent ran Repair-U2c (committed 35fb2ee, decisions D-369..D-379, docs/evidence/Repair-U2c/REPORT.md). You did not build any of it and did not write the first review. U2 is NOT APPROVED.

Review, read-only, against HEAD f02fc6f:
1. Each finding F1-F7 and the Q1/Q2 decisions: confirm fixed as specified, reproduce the original defect on the baseline 02fff54 if useful, and check that the fix matches the U1 prototype (artifacts/prototypes/p02-ui) and the user's decisions. For F6, judge whether keeping the extra Admin functions (general audit log linked from Access, register filters, register code opening the Admin record, Associate model... not creating draft positions) is consistent with "port all to U1" or must go to the user; same for the Repair-U2c open questions 5 (Q1 two non-blank differing conditions treated as agreeing) and 6 (Static view rows all tabbable).
2. Check that the changed test assertions (Repair-U2b probe B5, "3D unavailable" fallback checks, four web assertions) now assert approved U1 behaviour and were not weakened; T4 and other thresholds unchanged.
3. Regressions: run an independent pass over the whole app against U1 for anything the repair may have broken (FAC Dashboard normal/TV/reduced motion/static/phone, equipment pages incl. phone drawer, EQ Jobs all tabs incl. Add special job and Technical data, FAC Jobs, Admin all sections, Fleet incl. TV), plus permissions, history, two-QC isolation, persistent manual status, removed features staying removed.
4. Rerun independently on your own isolated outputs: full validation, the walkthroughs touched by the repair (dashboards, eq-work, admin, qc-viewer, fac), accessibility audit, a TV probe and a viewer-memory spot check. You need not rerun the 32-minute soak unless you doubt the Repair-U2c result; say what you relied on.
5. Capture your own prototype vs app screenshots of the changed screens in your evidence folder.

Environment boundaries: isolated build outputs only (backend --artifacts-path and SPA --outDir under the gitignored tmp/), a task-owned LocalDB instance, disposable EqMaintenanceDisposable_* databases dropped at the end, task-owned ports. Never stop, restart, migrate, rebuild into or write to the user's Portal preview (5174/5180/5310), EqMaintenanceDisposable_Local, its storage, or src/Cict.EqMaintenance.Api bin/obj/wwwroot. Port 5312 is the user's prototype server (start your own on another port). F:\CODEX\CICT-ENG_MAIN_PAGE, documents/, As-bulit drawing/ and artifacts/prototypes/p02-ui are read-only. Do not read files outside F:\CODEX\EQ_MAINTENANCE with the file tools, and avoid anything that needs an interactive approval: the user is away. The machine has limited free memory; run heavy checks one at a time. No external network, deployment or secrets.

Output: no edits to source, tests, tools or existing docs. Save the full report to docs/evidence/U2-parity-review/repeat-<yyyyMMdd-HHmm>.md (per-finding closure table; new findings by severity with evidence, trigger, consequence and correction; proven defects vs questions for the user, each with a recommendation; acceptance IDs evaluated; what could not be verified), screenshots and logs under docs/evidence/U2-parity-review/repeat-<stamp>/, and prepend one line to docs/IMPLEMENTATION_STATUS.md starting "**<date> U2 PARITY REVIEW REPEAT VERDICT: PASS" or "...: NEEDS FIXES". End the report with "VERDICT: PASS" or "VERDICT: NEEDS FIXES". Do not commit. Then stop.

=== ORCHESTRATOR ADDENDUM (supersedes the scope above where they differ) ===
- HEAD is now f02fc6f. After Repair-U2c (35fb2ee) the user decided the Repair-U2c open questions (docs/DECISIONS.md, "2026-11-24 User decisions on the Repair-U2c open questions"): the four Admin extras and the Static view tabbable rows are ACCEPTED differences; do not report them as findings. Repair-U2d (f02fc6f, D-380, docs/evidence/Repair-U2d/REPORT.md) changed the Q1 rule: equal value and unit with two different non-blank conditions is a conflict; verify it.
- An earlier attempt of this repeat review (started 16:54) was interrupted by a host restart with no verdict; its partial logs are in docs/evidence/U2-parity-review/repeat-20261124-1654/. Do not rely on them; write your own evidence to a new folder.
- Focused run to fit the user's remaining weekly usage: verify F1-F7, Q1 (incl. the Repair-U2d edge rule) and Q2 against the U1 prototype and the user's decisions; check the changed assertions were not weakened; one regression pass across the screens; full isolated validation; the walkthroughs dashboards, eq-work, admin and qc-viewer; accessibility audit; one TV probe. Skip the 32-minute soak and the perf driver (rely on Repair-U2c's results and say so). Keep screenshots to the changed screens. Be economical: do not re-read large files you have already summarised.
