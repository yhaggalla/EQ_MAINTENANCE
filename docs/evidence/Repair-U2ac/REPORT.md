# Repair-U2ac · back-dated register replacement through approval (U2-C63; D-528..D-531, revises D-515) · 4 December 2026

Lane B. Claude Code subagent eq-build-opus-high (claude-opus-5-5, effort high, per agent definition). Base `cba11ce`. Run prompt: [Repair-U2ac-backdated-replacement-approval-20261204](../../runs/Repair-U2ac-backdated-replacement-approval-20261204.md). Saved by the orchestrator from the builder's final message. **U2 NOT APPROVED.**

## User decisions (4 December 2026, verbatim in DECISIONS)
"D-515 - user can add older dates with approval.. admin can adjust.."; "D-514 - ok", "D-517 - ok", "D-520 - ok". D-516, D-518, D-519 stay as recorded (no comment). D-515 marked "revised by D-528".

## Rules implemented
- **D-528 register replacements** (Record replacement; Add with Replaced on an existing position) dated before `latestRecordedOn` of a part with no non-voided installation events (the D-515 floor: corrected date, else the later of workbook last replacement / fitted date):
  - No reason: 422 `approval_reason_required` (with `latestRecordedOn`, `field: "reason"`); nothing changes.
  - Admin with a reason: recorded directly (200); approval row `selfAuthorised`, audit `approval.selfAuthorised`, history carries the reason. **Builder choice for the user:** HOD and EQ Section Head also record directly, as for every other D-387 critical change (`GateAsync` rule; dialog `direct` rule); the prompt named only Admin.
  - Other `eq.work` users: 202 pending, live row unchanged; operation `sparepart.recordReplacement` (or `sparepart.add`), target `position:{id}`, label "Back-dated replacement: <asset> · <part> (<date>, latest recorded <date>)". Same rules as existing spare-part requests: one pending per part and operation (409 `approval_already_pending`), no own approval (403 `approval_own_request`), stale check (409 `approval_stale`; version = part row : register row : floor), requester access re-check (`approval_requester_access_changed`).
  - On approval: recorded under the requester's identity on the requested date (event, installation, history with reason, schedule from that date); D-514 / D-520 void restore still works. Reject / withdraw: nothing changes.
  - Dates on or after the floor stay immediate for everyone. Parts with app installation events: a date before the latest event stays 409 `out_of_order_installation` for every role (now with `approvalAvailable: false`). Record Original on a part with a condition stays `condition_already_recorded`. Every accepted back-dated event is audited `installation.backdated`.
- **D-529 job lines** (orchestrator default): completion lines (`/complete`, `/progress` at 100 %) below the floor: Admin allowed and audited; others 409 `out_of_order_installation` with `latestRecordedOn`, `approvalAvailable: true` and a title pointing to Jobs > Spare parts > Record replacement. Correction `addLines` (Admin only) allowed with the correction's reason. No job-completion approvals.
- **D-530 web:** for a part without an app installation Record replacement has no `min`; an earlier date shows "Earlier than the latest recorded date (dd Mon yyyy)." and a required reason; EQ user "Send for approval", Admin / HOD / EQ Section Head "Save condition" (self-authorised). A part with an app installation keeps the D-515 block. Approvals card shows "Replaced on (latest recorded -> requested)", item, brand, model, serial; "Awaiting approval" badge via `pending-targets`.
- **D-531 imports:** a pending request is a `position:` request, so the QC / RTG import holds the part (D-521).
- No migration.

## Files
API `Endpoints/ApprovalCommands.cs`, `Endpoints/WorkEndpoints.cs`; Infrastructure `Work/InstallationEngine.cs` (`FloorAsync` / `DateFloor`, `ApplyAsync(allowBackdated, reason)`), `Work/SparePartRegister.cs` (`InspectBackdatedAsync`), `Work/WorkRequests.cs`, `Work/ApprovalWork.cs`, `Work/JobWork.Complete.cs`, `JobWork.Corrections.cs`, `JobWork.cs`; web `jobs/SparePartsPart.tsx`, `approvals/ApprovalsPage.tsx`, `jobs/spareCondition.test.tsx`; tests new `RepairU2ac/BackdatedReplacementTests.cs`, updated `RepairU2ab/WorkbookVoidAndOrderTests.cs`, `RepairU2f/LegacyDemoSeedTests.cs` (D-515 409 now 422 without reason); tools new `tools/repair-u2ac/probe.mjs`, `tools/repair-u2z/workbook-coverage.mjs` (EqU2ac* instances); records DECISIONS (D-528..D-531), API_CONTRACT, DATA_CONTRACT, UX_SPEC s77, HANDOVER, IMPLEMENTATION_STATUS; evidence `checks.txt`, `probe.json`, `coverage-fresh.json`.

## Tests
- Request flow: EQ Team no reason 422; with reason 202, row and events unchanged, pending-targets, inbox label and values; second 409; own approve 403; Admin approve applies (event dated as requested, attributed to requester, history reason, life schedule, `installation.backdated`). Afterwards an earlier date is refused (409, `approvalAvailable: false`), Admin too.
- Reject: row unchanged; a new request possible (then withdrawn). Stale: remarks edit after the request -> approve 409 `approval_stale`, nothing applied.
- Admin no reason 422; with reason 200 self-authorised, audit, history reason; EQ Section Head direct self-authorised.
- Same and later dates immediate for EQ Team, no approval row.
- Job lines: EQ Team completion 409 with `approvalAvailable`, `latestRecordedOn`, title; Admin completion OK; Admin correction `addLines` OK, audited with reason.
- Seeded QC05 workbook part renamed, request raised: preview / import Held +1 ("Restore waits: U2ac renamed (pending approval)"), name and row unchanged; approval applies without going stale; Admin void restores the workbook state (`restoredFrom` workbook, history kept); next import restores the name (Restored 1); repeat unchanged.
- Web: member mode (no `min`, note, Send for approval, reason required, body has `reason`); same day (no reason); Admin / Section Head (Save condition, reason required); hard block for a part with an app installation; inbox card.

## Checks (task LocalDB EqU2acU1, created and deleted; `tmp/u2ac/`)
Build 0 / 0; RepairU2ac 3/3; full .NET (EQ_REQUIRE_SQL=1, incl. EF no pending model changes) 476: 475 passed, 1 opt-in skip, 0 failed; web vitest serial 24 files / 283, typecheck, lint, build exit 0; coverage fresh 0 problems (history QC 5,302 / RTG 8,781, 0 missing; void restore QC05 / RTG05; repeat unchanged). Checks ran on the U2ac tree before the concurrent Repair-U2ad edits (another session) appeared.

## API probe ([probe.json](probe.json); seed-demo 82 s; ports 5395 / 5396)
- QC03 Trolley sheave 3 (workbook 2025-03-19), 2024-02-13: no reason 422 (`latestRecordedOn` 2025-03-19); with reason 202, row unchanged, badge; second 409 `approval_already_pending`; own approve 403; Admin approve 200 -> replaced 2024-02-13, prediction 2029-01-31 (life).
- QC03 Trolley sheave 4: 202 then reject 200, row unchanged.
- QC05 Trolley sheave 3 Admin direct 2020-01-01: no reason 422 (`latestRecordedOn` 2020-10-27); with reason 200 `selfAuthorised`.
- QC06 same date: 200 immediate.

## User preview steps
1. Restart the preview from the new build (no migration).
2. As EQ Team, Jobs > Spare parts > Update condition > Record replacement on a QC workbook part; pick a date before its Fitted date: note, "Send for approval", reason required.
3. As Admin / EQ Section Head, Approvals: approve or reject.
4. As Admin, the same dialog saves directly with a reason.

## Open items
1. Confirm with the user: an approved back-dated replacement becomes the current item even when the workbook lists a later replacement (probe: QC03 Trolley sheave 3 current Replaced 2024-02-13, prediction from that date, while history lists the workbook 2025-03-19 event above it). This is the instructed "as if recorded on that date" behaviour.
2. Builder choice: HOD and EQ Section Head record directly (D-387); the prompt said Admin only.
3. Out of scope: job-completion approvals (D-529); a date below an existing app installation event stays refused for everyone.
4. Next: focused independent review, then the U2 repeat.
