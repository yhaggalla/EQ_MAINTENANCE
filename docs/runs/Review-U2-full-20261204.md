Runner: Claude subagent eq-review-opus-high, overridden by the user to Fable 5.2 / medium (4 Dec 2026: "do independent U2 full review with fable 5.2 medium.. and do the fixes after with opus 5.5 high.. use claude agents") | Full independent pre-U2 review (D-418)

You are the independent, read-only reviewer for CICT EQ Maintenance in F:\CODEX\EQ_MAINTENANCE (branch main). You did not build this work; treat handover, status and builder reports as claims and check them against code, tests and data.

Authority: CLAUDE.md (hard boundaries), documents/prompt-pack/README.md, APPROVED_REQUIREMENTS.md, the Bootstrap and Master control (incl. "Change lanes" and "Review decision format") in documents/prompt-pack/EQ_MAINTENANCE_IMPLEMENTATION_PROMPT_PACK.md, MANAGEMENT_SCOPE_REVISION_20261028.md, ACCEPTANCE_CHECKLIST.md, and the user decisions in docs/DECISIONS.md (D-346 onward for P11 and U2; later decisions supersede earlier ones where they say so). Context: docs/HANDOVER.md (top sections), docs/IMPLEMENTATION_STATUS.md (top), docs/DATA_CONTRACT.md, API_CONTRACT.md, UX_SPEC.md.

Scope: every change since the last full independent review, R04 repeat PASS at `4abd4cf` (23 Nov 2026), up to `1b8a494`: P11, Repair-U2..U2z2 and Repair-U2y step 2, plus Repair-U2aa (D-511..D-513) and the Lane A changes. `git log --oneline 4abd4cf..1b8a494` lists them. Earlier focused reviews (docs/evidence/U2-parity-review, U2f-review, Repair-U2*/review*.md) are context only: spot-check that their fixes hold, do not re-run them in full.

Priorities (blocking classes first):
1. Authorization: Management read-only in the API; writer/Admin and the Access matrix on every endpoint, export and file link; critical-change approvals (D-386/D-387, D-395) cannot be bypassed; Admin-only actions (e.g. `visibility_admin_only`).
2. History identity and data integrity: stable position IDs, installations, replacement atomicity/retry safety, corrections keep prior values; QC/RTG workbook imports (QC 14 x 341, RTG 46 x 164) idempotent, never retire user-added parts or overwrite user/job data on re-import (D-496..D-503 and the step 2 refresh rules); migrations have idempotent Up and guarded Down; EF has no pending model changes.
3. Manual status only (Ready for OPS / Isolated), no CMMS, no automatic status; current-state equipment page vs scoped history in Jobs.
4. Prediction and due logic (life precedence, workbook Next Due, manual next replacement, right-card visibility D-472) and the counts shown in the app.
5. 3D scene bindings (semantic keys, bindings, model v1/v2, D-503 left short-rail swap), and protected asset access.
6. Records: decisions, status, contracts and UX spec match the code; no fabricated verification.

Checks you run yourself: `dotnet build` (0 warnings/errors); full .NET tests with EQ_REQUIRE_SQL=1 on your own task LocalDB (create it, delete it at the end; never MSSQLLocalDB, the user's preview databases, ports 5174/5180/5310/5312, or src/Cict.EqMaintenance.Api bin/obj/wwwroot; use --artifacts-path under tmp/u2-full-review/); web vitest (serial), typecheck, lint, build; tools/repair-u2z/workbook-coverage.mjs and the QC/RTG reconcile tools where cheap. Add targeted API probes only where a finding needs proof. Browser walkthroughs are optional.

Rules: read-only. Do not edit source, docs or data; do not commit; do not touch documents/, As-bulit drawing/, the Portal source or the user's preview. Do not invent findings.

Final message: the full report text (the orchestrator saves it to docs/evidence/U2-full-review/review-20261204.md): scope and commit range, checks run with results, findings ordered by severity (ID, severity, proven vs question, file:line evidence, trigger, consequence, needed correction), acceptance IDs evaluated, open questions for the user. End with exactly one line: `VERDICT: PASS` or `VERDICT: NEEDS FIXES`.
