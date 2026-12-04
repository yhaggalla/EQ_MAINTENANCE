# Repair-U2y step 3b: step 3 review fixes S1, S2 and note N-a

4 December 2026 · Lane B · Orchestrator task message · Not committed. The orchestrator saved this from the builder's final report, because subagents cannot write evidence markdown.

## Runtime
- **Builder:** Claude Code subagent eq-build-opus-high (claude-opus-5-5, effort high, set by the agent definition).
- **Database:** task LocalDB `EqU2y3bU1`, created and deleted. Isolated outputs in `tmp/u2y3b/`.
- **Starting point:** HEAD d510e09. Every change in the working tree is this builder's.

## Source
- **Review:** the focused review of Repair-U2y step 3 passed, with S1 and S2 (both Low) and notes N-a and N-b ([review](review-claude-step3-20261204.md)).
- **Authority:** the user's "Yes, fix all" (4 December 2026).
- **N-b:** the one-time D-507 overwrite, now shown before Confirm, needs no change.

## Decisions

### D-526 (S2): count right-card unticks ended by a new predicted date
- **New field:** each crane row gets `unticksEndedByDate`.
- **What it counts:** recorded parts a user had unticked on the right card, which this import shows again because it changes their predicted date. These changes count:
  - refreshed workbook facts (due date, life, fitted or replaced dates);
  - the workbook condition;
  - Commissioned on, including the crane's parts that have no workbook row.
- **How:** the register's own prediction and D-472 rule are compared before and after the import (`SparePartRegister.RightCardShown`).
  - The count is read-only.
  - Preview and confirm give the same count.
  - Held parts are not counted.
- **Dialog text added:** "k recorded parts a user had hidden show again because this import changes their predicted replacement date (D-526)."
- D-472 is unchanged.

### D-527 (S1): tests for the retirement hold and the Retire/Reactivate hold
- **Finding:** the app never leaves an `equipment.retire` or `equipment.reactivate` request pending. Only Admins can ask for one, and Admins decide directly.
- **Code reading:** `ApprovalCommands.ApplyAsync` cannot replay such a request; approving it answers `approval_requester_access_changed`. This path was not run.
- The hold stays as a defensive rule.

### D-521, added sentence (N-a)
The D-503 binding swap can still run for a held part. It changes only `SceneBindingEntry` rows, which no request version includes, so no request goes stale.

## Changes
- **`QcPartImporter.cs`:**
  - `CountRightCard` has a new branch for recorded parts that compares before and after.
  - The post-import Commissioned on is computed up front.
  - When Commissioned on changes, the crane's other kept parts are counted after the row loop.
  - New report field `UnticksEndedByDate`.
- **`SparePartRegister.cs`:** new `RightCardShown`.
- **`ComponentHierarchyPage.tsx` and `admin.test.tsx`:** the extra dialog note and its test.
- **`ImportHoldTests.cs`:** new fact `Retirement_and_asset_requests_wait_and_unticks_ended_by_a_new_date_are_counted`. It covers four cases:
  - **QC11, retirement hold:**
    - Setup: a stale workbook link with a pending change-next-replacement request.
    - The import does not retire it: `held` +1, with the note "Retirement waits: U2y3b stale part (pending approval)".
    - The request then approves (200).
    - The next import retires it: Retired 1, position Deactivated.
  - **QC12 and RTG06, Retire/Reactivate hold:**
    - Setup: a pending Retire request on QC12 and a pending Reactivate request on RTG06, both inserted as an EqTeam member and versioned on the asset row. Each crane's Commissioned on differs from the rule.
    - At preview, commissioning is "held", with "Commissioned on waits: pending Retire/Reactivate request for …".
    - After the import:
      - The asset row still matches the request version, so the request is not stale.
      - The dates and markers are unchanged.
    - Both requests are rejected through the API (200).
    - The next import sets QC12 2012-12-12 → 2013-02-01 and RTG06 2012-06-06 → 2013-02-01.
  - **QC13, untick ended by a new workbook due date:**
    - Setup: a recorded workbook part unticked on an older workbook due date.
    - Result: `unticksEndedByDate` 1, and the part is shown after the import with the workbook due date.
    - A control untick whose date does not change stays hidden.
  - **QC14, untick ended by a new Commissioned on:**
    - Setup: a part without a workbook row, predicted from Commissioned on (2011-01-01 + 24 months), unticked on that date.
    - Commissioned on is set to the rule date, and `unticksEndedByDate` is 1.
    - After the import the part is predicted 2021-02-01 and shown.
  - **Across all cases:** preview equals confirm (per-crane JSON), and the repeat import is unchanged.
- **Docs:**
  - `DECISIONS.md`: D-526, D-527 and the D-521 sentence.
  - `API_CONTRACT.md` and `DATA_CONTRACT.md`: new top sections.
  - `UX_SPEC.md`: section 76.
  - `IMPLEMENTATION_STATUS.md` and `HANDOVER.md`.
- No migration.

## Checks (all run and seen)
- **Build:** 0 warnings, 0 errors.
- **`ImportHoldTests`:** 9/9 passed (EQ_REQUIRE_SQL=1).
- **Full .NET run (EQ_REQUIRE_SQL=1):** 473 total, 472 passed, 1 opt-in skip (live P05 tokens), 0 failed. This includes RepairU2y, RepairU2z (with the EF pending-model check) and RepairU2ab.
- **Web:** admin vitest 7/7 passed. Typecheck and ESLint exit 0.
- **Coverage on a fresh database:** 0 problems.
  - History QC 5,302/5,302 and RTG 8,781/8,781, with 0 missing.
  - The repeat import is unchanged.
  - Void restore true.
  - All 60 Commissioned on dates are set.
- **Evidence:** `step3b-checks.txt`, `step3b-coverage-fresh.json`.

## Open items
- **Retire/Reactivate requests cannot be approved (by code reading):** the app never leaves one pending, and approving one would answer `approval_requester_access_changed`. Whether they should be approvable is a question for the user, outside this step.
- **Next:** the step 3 reviewer re-checks step 3b, then the U2 repeat. U2 is NOT APPROVED.
