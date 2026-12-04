# Repair-U2ac2: fixes for the focused review of Repair-U2ac (A1-A5, U2-C63) · 4 December 2026

**Phase:** Repair-U2ac2 (coordinator task message). Lane B (API contract, approvals). Base `9e051c0`.
**Runtime:** Claude Code subagent eq-build-opus-high, model claude-opus-5-5, effort high (per the agent definition). The orchestrator saved this report from the builder's final message.
**Decisions:** D-532..D-536, under "### 2026-12-04 Repair-U2ac2" in DECISIONS. The concurrent Repair-U2ad session (`22a6168`) took D-537; there is no conflict.
**User decisions (4 December 2026, verbatim):** "Yes, keep it", answering both points. Recorded in D-535.
Review: [review-20261204.md](review-20261204.md). **U2 NOT APPROVED.**

## Per finding

**A1 (Medium). The approval floor is now the later of the latest app event date and the workbook date (D-532).**
- `InstallationEngine.FloorAsync` now returns `DateFloor(On, Hard, Latest)` with `Approvable(date)`.
- **Hard floor:** the corrected date of the current app item, otherwise the latest non-voided event date. It is null when the part has no app events.
- **`On` (`latestRecordedOn`):** the later of the hard floor and the workbook item date (new `WorkbookItemOnAsync`, QC / RTG only). The workbook item date is the latest surviving `registerAmend` without an installation, as in D-520; otherwise the later of the workbook's last replacement and fitted dates.
- A date in `[hard, On)` is back-dated and follows D-528: an EQ user gets 422 without a reason and 202 with one; Admin, HOD and EQ Section Head record directly with a reason. `SparePartRegister.InspectBackdatedAsync` uses the same band.
- **Builder choice:** a date before the hard floor keeps the existing behaviour, 409 `out_of_order_installation` for every role with `approvalAvailable: false`. `latestRecordedOn` in that 409 now names the hard floor.
- `GET .../installations` adds `dateFloor { latestRecordedOn, eventFloorOn, commissionedOn }`.
- **Files:** `Work/InstallationEngine.cs`, `Work/SparePartRegister.cs`, `Work/JobWork.Views.cs`.
- **Tests:** new `BackdatedFloorU2ac2Tests.Backdated_floor_keeps_the_workbook_date_after_an_approved_a_direct_and_a_job_completion_back_dated_event`. It covers:
  - the reviewer's P1 sequence;
  - a date below the event, refused with 409;
  - the workbook date itself, accepted with 200;
  - the cases after an Admin direct entry and after an Admin job completion, which get 422 / 202;
  - an EQ Team job line, refused with 409 (`approvalAvailable` true).

**A2 (Medium design point). Decided by the user; recorded only (D-535).**
- An approved older replacement becomes the current part, as built.
- HOD and EQ Section Head keep direct back-dating with a reason, as built.
- No code change.

**A3 (Low, orchestrator default). Commissioned on bound (D-533).**
- A back-dated date before the equipment's Commissioned on is refused for every role with 422 `replacement_before_commissioning`. The refusal carries `commissionedOn`, `field` and `errors[field]`.
- The check runs before the reason check, and no approval request is created.
- There is no bound when Commissioned on is empty. Dates on or after `latestRecordedOn` are not affected.
- **Tests:** new `Backdated_dates_before_the_commissioned_on_are_refused_for_every_role`.
- The assertion in `RepairU2ab/WorkbookVoidAndOrderTests` changed: an Original's fitted − 1 day (= commissioning − 1 day) now gets this code.

**A4 (Low, orchestrator default). Job lines follow the register's direct rule (D-534, revises D-529).**
- **API:**
  - New optional `reason` on `CompleteJob` and `JobProgress`.
  - New `ApprovalWork.CanDecideAsync` (same rule as `GateAsync`).
  - A leader without a reason gets 422 `approval_reason_required` and nothing is saved. The reason goes into the `installation.backdated` audit.
  - Non-leaders keep the 409 (`approvalAvailable` true, pointing to Record replacement).
  - Admin correction `addLines` is unchanged.
- **Web:**
  - New `jobs/backdate.ts` (`classifyBackdate`, `isEqLeader`).
  - `JobDialogs.tsx`:
    - each line's `min` is the hard floor;
    - a back-dated line shows a "Back-dated: ..." note;
    - a leader must fill "Reason for the back-dated line *";
    - other users see a note pointing to the register request, and Complete job stays disabled.
  - `SparePartsPart.tsx` RowPanel uses the server `dateFloor`.
- **Tests:**
  - API: `Backdated_job_lines_follow_the_register_direct_rule_with_a_reason_in_the_audit` covers EQ Team 409, Admin 422 then 200, EQ Section Head `/complete` 200, and HOD `/progress` 422 then 200. Updated `BackdatedReplacementTests`.
  - Web: new `jobs/backdatedCompletion.test.tsx` (4 tests); `spareCondition.test.tsx` gains 1 test.

**A5 (Low). Records.** HANDOVER and IMPLEMENTATION_STATUS say Repair-U2ac was committed as `9e051c0`, and that the focused review findings were fixed in Repair-U2ac2.

## Probe ([probe-u2ac2.json](probe-u2ac2.json), `tools/repair-u2ac/probe-u2ac2.mjs`; demo seeded in 86 s, ports 5397 / 5398)

**P1, QC03 Trolley sheave 3 (workbook date 2025-03-19)**

| Step | Result |
| --- | --- |
| EQ requests 2024-02-13; Admin approves | 202; 200 |
| `dateFloor` afterwards | latest 2025-03-19, event floor 2024-02-13 |
| EQ at 2024-12-09, no reason (`latestRecordedOn` 2025-03-19) | 422 `approval_reason_required` (was 200 before the fix) |
| EQ at 2024-12-09, with a reason | 202 pending, row unchanged |
| EQ at 2024-01-01 | 409, `approvalAvailable` false |
| Second approval (2024-12-09) | 200 |
| EQ at 2025-03-19 | 200 |

**After an Admin direct entry, QC05 Trolley sheave 3**

| Step | Result |
| --- | --- |
| Admin at 2020-01-01 | 200 |
| EQ at 2020-06-01 | 422 without a reason, 202 with one; row unchanged |

**After an Admin job completion, QC03 Trolley sheave 4 (2024-03-13)**

| Step | Result |
| --- | --- |
| Admin completion at 2024-01-13, no reason | 422 |
| Same, with a reason | 200 |
| EQ register entry at 2024-02-12 | 422 / 202 |
| EQ job completion at 2024-02-12 | 409, `approvalAvailable` true |

**P3, QC03 Trolley sheave 1 (Original; fitted date and Commissioned on 2013-02-01)**

| Step | Result |
| --- | --- |
| 2013-01-02: Admin with and without a reason, EQ with a reason, Admin job completion | 422 `replacement_before_commissioning`; row unchanged; 0 approval requests |
| EQ at 2013-02-01 | 200 |

Cleanup: database dropped, storage removed.

## Checks
All checks ran from a temporary `git worktree` of `9e051c0` with the builder's files copied in. `EQ_REPO_ROOT` was set to the worktree. Task LocalDB `EqU2acU2a` was created and then deleted; the worktree was removed.

| Check | Result |
| --- | --- |
| Build | 0 warnings / 0 errors |
| RepairU2ac class (`EQ_REQUIRE_SQL=1`) | 6/6 passed (3 new) |
| .NET full run 1 (479) | 477 passed, 1 skipped, 1 failed: the intended D-533 change in RepairU2ab; the assertion was updated |
| .NET full run 2 (machine under load, 22 min) | 476 passed, 1 skipped, 2 environmental failures (see below) |
| Web | vitest serial 25 files / 288 tests; typecheck, lint and build exit 0 |
| Coverage fresh | 0 problems; history QC 5302 / RTG 8781, 0 missing; repeat import unchanged; void restore QC05 / RTG05 |

The two environmental failures in run 2 were:
- `StartupValidationTests`: disposed object;
- `LegacyDemoSeedTests`: SQL timeout after 9 minutes.

Both cases passed when rerun on their own (5 tests). RepairU2ab and EF "no pending changes" passed in run 2.

Evidence: [checks-u2ac2.txt](checks-u2ac2.txt), [probe-u2ac2.json](probe-u2ac2.json), [coverage-fresh-u2ac2.json](coverage-fresh-u2ac2.json).

## Files
**Infrastructure** (`Work/`):
- `InstallationEngine.cs`
- `SparePartRegister.cs`
- `ApprovalWork.cs`
- `WorkRequests.cs`
- `JobWork.Complete.cs`
- `JobWork.cs`
- `JobWork.Views.cs`

**API:** `Endpoints/WorkEndpoints.cs`.

**Web** (`jobs/`):
- `backdate.ts` (new)
- `types.ts`
- `SparePartsPart.tsx`
- `JobDialogs.tsx`
- `spareCondition.test.tsx`
- `backdatedCompletion.test.tsx` (new)

**Tests:**
- `RepairU2ac/BackdatedFloorU2ac2Tests.cs` (new)
- `RepairU2ac/BackdatedReplacementTests.cs`
- `RepairU2ab/WorkbookVoidAndOrderTests.cs`

**Tools:** `tools/repair-u2ac/probe-u2ac2.mjs` (new).

**Records:**
- DECISIONS (D-532..D-536; notes on D-528 / D-529)
- IMPLEMENTATION_STATUS
- HANDOVER
- API_CONTRACT
- DATA_CONTRACT
- UX_SPEC s78

## Open
- Nothing is blocking. No migration. The user's preview needs a restart from the new build.
- Next: a focused re-check of Repair-U2ac2 by the same reviewer (Fable 5.2 / medium), then the U2 repeat.
- **U2 NOT APPROVED.**
