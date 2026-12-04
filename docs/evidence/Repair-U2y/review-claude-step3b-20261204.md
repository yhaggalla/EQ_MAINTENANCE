# Focused re-check: Repair-U2y step 3b (fixes for the step 3 review: S1, S2, N-a; D-526, D-527, the added D-521 sentence)

4 December 2026. Reviewer: Claude subagent eq-review-opus-high (claude-opus-5-5, high). Read-only. Saved by the orchestrator from the reviewer's final report, because subagents cannot write this file.

- **Subject:** the uncommitted changes on top of HEAD d510e09.
- **Test environment:** the reviewer's own LocalDB `EqU2y3bRvC` (created, then deleted); scratch files under `tmp/u2y3b-review/`.
- **Not touched:** the user's preview, MSSQLLocalDB, ports 5174/5180/5310/5312, the Api bin/obj/wwwroot.
- **Working tree:** the tracked-file status is the same at the end as at the start (11 entries).

**Verdict: PASS.**
- S1 and S2 are fixed, and the new tests really exercise them.
- The builder's claim about Retire/Reactivate requests is correct by code reading and is not a defect.
- Three Info notes; nothing blocks.

## S1: tests for the retirement hold and the Retire/Reactivate hold
New fact: `ImportHoldTests.Retirement_and_asset_requests_wait_and_unticks_ended_by_a_new_date_are_counted`.

### (a) Retirement hold, QC11
- **Setup:**
  - A real stale workbook link: a user-added Original part with `ComponentWorkbookRow` set to 99999, so no workbook row claims it and the retirement filter selects it.
  - A real pending `position:` request: an EqTeam member raises it through the API, which answers 202.
- **Preview:** `held` +1, Retired 0, note "Retirement waits: U2y3b stale part (pending approval)".
- **After the import:** the part is still Active, and the request then approves.
- **First import after the decision:** Retired 1, and the position is Deactivated.
- **Without the hold:** the test would fail. The first import would retire the part and the request would go stale.

### (b) Retire/Reactivate hold, QC12 and RTG06
- **Setup:**
  - A pending Retire request on QC12 and a pending Reactivate request on RTG06.
  - The app cannot create these requests as pending (see the section on Retire/Reactivate below), so the test inserts them directly, exactly as `GateAsync` would store them:
    - key `equipment:{id}`;
    - `TargetVersion = Versions.Token(asset.RowVersion)`;
    - State Pending;
    - requested by an EqTeam member.
  - Each crane's Commissioned on differs from the rule, and its commissioning marker is removed.
- **Preview and import:** `commissioning = "held"`, with the expected note.
- **After the import:**
  - The asset row version still equals the request version, which is the replay's staleness check.
  - No marker was written, and the dates are unchanged.
- **Requests rejected through the API:** the next import sets QC12 2012-12-12 → 2013-02-01 and RTG06 2012-06-06 → 2013-02-01.
- **Without the hold:** the test would fail, because the asset `ExecuteUpdate` would change RowVersion.

## S2: `unticksEndedByDate`
Code changes: a new recorded-part branch in `CountRightCard`, a pass after the row loop, and a new `SparePartRegister.RightCardShown`.

### It follows D-472 and the register
- **Same rules as the register.** The branch evaluates `RightCardShown` before and after the import. That is `Schedule` (manual date, then workbook due, then life), then `Flag`, then `ShownInRightCard`: the register's own prediction and D-472 rule, including the `HiddenDueOn` / new-prediction rule and the flag rule.
- **What counts.** A part counts only when both hold:
  - a user untick (`choice` present and not Shown) hides it now;
  - the after-import state shows it.
- **The "after" state is what the import will write:**
  - the new workbook facts: row, life, due, replaced and fitted dates; the life override and type are kept;
  - the workbook target condition and replacement date, but only when the row is workbook-owned and different (as in `ApplyWorkbookCondition`). `CorrectedItemOn` and the manual date are kept, and the current installation is cleared, as the import does;
  - the post-import Commissioned on.
- **Commissioned on matches `CommissionAsync`.** The rule date applies unless the marker exists, or unless the date differs and `CommissioningHold` applies.

### Parts without a workbook row
- The pass after the row loop covers parts that are Active, not yet counted, not held and not retired.
- Tested on QC14: a user-added Original predicted 2013-01-01 moves to 2021-02-01 and shows.

### Held parts are excluded
- In both match branches, the held check runs before `CountRightCard`.
- The pass after the row loop filters with `!held.Contains`.

### No double count with `unticksEnded`
- The recorded and not-recorded branches cannot both apply; they are split on `condition?.Condition`.
- The `counted` set stops the pass after the row loop from counting a part again.

### Read-only, and preview equals confirm
- The count uses untracked `choices`, the `spareTypes` dictionary, and freshly built `PartPosition` / `SparePartCondition` objects that are never attached.
- In both modes it runs before the part's own refresh. The pass after the row loop runs before the binding writes and retirements.
- Tests:
  - Per-crane JSON of preview and confirm is equal for QC and RTG.
  - QC13: `unticksEndedByDate` is 1 for the part whose untick was on an older workbook due date, and the part now shows with the workbook due.
  - A control untick on an unchanged date stays hidden (newlyShown 0, unticksEnded 0).
  - Fresh and repeat imports give 0.

## Retire/Reactivate requests can never be pending; approving one would answer `approval_requester_access_changed`
**Confirmed by code reading.**
- **Only Admins can call them.** `POST /admin/equipment/{id}/retire` and `/reactivate` (`AdminEndpoints.cs:108-109`) are in the `/admin` group, which requires `admin.access` (`:56`). `AccessCeiling.cs:40` fixes `admin.access` for Admin and makes it NotAllowed for every other role, so no override can grant it.
- **An Admin always decides directly.** `GateAsync` (`ApprovalWork.cs:31-37`) checks `CanDecide`:
  - For an active Admin, `EligibleForLeadership` (`:195`) is true through the Admin role.
  - `EngineeringHierarchy.CanDecide` (`EngineeringHierarchy.cs:12-14`) is true with `admin = true`; an Admin cannot be "management only".
  - So the request is stored as `SelfAuthorised`, never Pending.
- **Approving would fail.** `ApprovalCommands.ApplyAsync` (`:52-63`) sets `stillAllowed = false` for every operation it does not list, including these two, and throws `approval_requester_access_changed`. Its switch has no replay case for them.

**Not a defect outside this step.**
- With today's access ceiling, users cannot reach the pending path.
- For these operations, the case in `InspectAsync` only produces the self-authorised audit record.
- The hold in D-521 is defensive and correct.

## Notes (Info)
- **I-1:** the pass after the row loop checks `State == Active` but not `IsMajorSparePart`. A part that was undesignated but kept an old right-card untick, and that a Commissioned on change would "show", would be counted although it is not on the right card. This could only over-count in a note. If wanted, add `&& p.IsMajorSparePart` to the filter.
- **I-2:** a part that the import both restores (D-497) and gives a new date is counted in `unticksEndedByDate`, although it reappears mainly because of the restore. Rare, and it affects only the note.
- **I-3:** if a future change lets a non-Admin request Retire or Reactivate, `ApplyAsync` will also need a replay case for them. The hold is already in place.

## Checks run
- **.NET build** (integration test project, `--artifacts-path tmp/u2y3b-review/art`): 0 warnings, 0 errors.
- **.NET tests** (`EQ_LOCALDB_INSTANCE=EqU2y3bRvC`, `EQ_REQUIRE_SQL=1`):
  - Filter: RepairU2y (incl. `ImportHoldTests` and the new fact), RepairU2z, RepairU2ab, SparePartConditionApprovalTests.
  - Result: **37 total, 37 passed, 0 failed, 0 skipped** (4 min 01 s).
  - The full suite was not rerun. The builder reports 473 (472 passed, 1 opt-in skip).
- **Web:**
  - `vitest run src/admin`: 7/7 passed, including the dialog note test.
  - `tsc --noEmit`: passed.
  - `eslint src/admin`: clean.
- **Code checks:**
  - the right-card count against `Schedule`, `Flag`, `ShownInRightCard` and `ApplyWorkbookCondition`;
  - the post-import Commissioned on against `CommissionAsync`;
  - the Retire/Reactivate path: endpoint auth, access ceiling, `GateAsync` / `CanDecide`, `ApplyAsync`.
- **U2ab void behaviour:** not touched by step 3b; RepairU2ab passed.
- **Cleanup:** LocalDB `EqU2y3bRvC` deleted. Tracked-file status unchanged.

VERDICT: PASS
