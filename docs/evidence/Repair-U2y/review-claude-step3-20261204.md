# Focused re-check: Repair-U2y step 3 (fixes for the step 2 review: L1-L3, N1, RTG Commissioned on, N2; D-521..D-525)

4 December 2026. Reviewer: Claude subagent eq-review-opus-high (claude-opus-5-5, high). Read-only. Saved by the orchestrator from the reviewer's final report (subagents cannot write this file).

- **Subject:** uncommitted changes on top of HEAD 15c199b.
- **Other commits since the step 2 review** (Repair-U2aa/U2ab/U2ab2, D-511..D-520): only checked that step 3 does not break U2ab's void behaviour.
- **Test environment:** own LocalDB `EqU2y3RvC` (created and deleted); scratch under `tmp/u2y3-review/`.
- **Not touched:** the user's preview, MSSQLLocalDB, ports 5174/5180/5310/5312, Api bin/obj/wwwroot.
- **Working tree:** tracked-file status at the end is the same as at the start (16 entries).

**Verdict: PASS.**
- L1, L2, L3 and N1 are fixed and tested.
- The RTG commissioning dates and the N2 right-card note are in place.
- The hold covers every value a pending request is checked against.
- Remaining: S1 (Low, test gap), S2 (Low, counting gap) and two notes. None blocks.

## Focus points

### 1. L1-L3 and N1 (`QcPartImporter.cs` diff; `RepairU2y/ImportHoldTests.cs`)
| Item | Change | Tests |
|---|---|---|
| L1 | `CommissionAsync` returns set, unchanged or held, with the date before and after. The report and the dialog show "before → after". | QC05 set 2010-05-05 → 2013-02-01, QC04 unchanged, QC07 held, RTG05 set (`ImportHoldTests.cs:171-185`), plus the new vitest. |
| L2 | The held check runs first. A held part gets no Restore, RTG relink or refresh. A held part due for retirement is taken out of `retired` with a "Retirement waits" note. | Five pending requests are approved after the import, none `approval_stale` (`:208-214`): QC07 change-next-replacement and amend, two QC08 renamed parts, one QC09 part matched without its row link. |
| L3 | `newHistoryEvents` counts only events that are really added. Held parts' missing events go to `heldHistoryEvents`. | `:177`, `:182`, `:223`, `:239` |
| N1 | A held part matched by fallback hits `continue` before any write. It is already in `kept`, so it is never retired. | QC09 keeps row 99999 and is relinked after the decision (`:203`, `:226`). |

### 2. Is the hold complete?
Every import write was compared with every approval version in `ApprovalCommands.InspectAsync` (`ApprovalCommands.cs:145-239`).

| Value a request is checked against | Import writes that change it | Held? |
|---|---|---|
| Part `RowVersion` (designation; part of the change-next-replacement version) | Restore, RTG relink (`ComponentAnchorKey`), refreshed facts, fallback relink, retirement | Yes |
| Register row `RowVersion` (amend, void-latest, change-next-replacement) | `ApplyWorkbookCondition`, `OwnAsync` void and rebuild, Restore's designation row, RTG retirement clearing | Yes (refresh, Restore and retirement are held) |
| Predicted date and life (change-next-replacement, `SparePartRegister.cs:626`) | Refreshed facts, register row, Commissioned on | Yes (commissioning waits through `PredictionUsesCommissioning`) |
| Asset row (Retire/Reactivate, `ApprovalCommands.cs:205`) | Commissioning `ExecuteUpdate` | Yes (waits while a Retire or Reactivate request is pending) |

**Requests the import cannot make stale:**
- **Ready-for-OPS requests** are versioned on `CurrentStatusChangeId`, which the import never changes.
- **Job requests** are versioned on the job row, and the import writes no jobs.
- **Binding swap and RTG legacy-entry move** change only `SceneBindingEntry` rows, which no request version includes. A held part can still be swapped onto its mesh, because `modelParts` is filled before the held check; this is harmless.

**Nothing is held forever.** A part waits only while its request is Pending. The first import after the request is approved, rejected or withdrawn applies what waited (`:216-232`). A request that is never decided keeps its part waiting, with the reason in the preview notes; this is by design.

### 3. `PredictionUsesCommissioning` matches `Schedule` and the SQL prediction
- **`Schedule`** (`SparePartRegister.cs:58-66`) uses Commissioned on exactly when all of these hold:
  - no manual date;
  - the workbook-due path is not used (for an original part without a workbook fitted date it never is, because that path needs `replaced`);
  - the condition is `original`;
  - `CorrectedItemOn` is null;
  - `WorkbookFittedOn` is null.
- **`PredictionUsesCommissioning`** checks the same four conditions. With no register row, neither gives a prediction.
- **The SQL prediction** (`:264-270`) agrees: `baseDate = CorrectedItemOn ?? (replaced ? ReplacedOn : originalFittedOn ?? CommissionedOn)`.
- **Missing life:** the hold still waits, although the date could not change. That is conservative and acceptable.

### 4. Builder addition: commissioning waits for a pending Retire/Reactivate request
Sound. These requests are versioned on `Equipment.RowVersion` (`ApprovalCommands.cs:205`), and the commissioning `ExecuteUpdate` changes it, so without the hold the request would go stale. The match on `equipment:{EquipmentId}` fits the key built at `:206`. Not tested (see S1).

### 5. Preview = confirm, the preview writes nothing, right-card counts
- **Preview = confirm:** the test compares the full per-crane JSON of preview and confirm for QC and RTG, plus the event totals (`:192-194`).
- **The preview writes nothing:** the test compares the audit and history counts before and after the preview (`:169`).
- **`CountRightCard`** counts a part only when all of these hold:
  - the part is workbook-owned and has no condition;
  - the import gives it a condition;
  - it is hidden now, either with no choice and no date or by an untick made while Not recorded.

  This matches D-472's first-record rule in `ShownInRightCard`. Test: QC10 newlyShown 2, unticksEnded 1, and both parts are shown after the import (`:181`, `:205-206`). Gap: see S2.

### 6. RTG Commissioned on
- **`RtgCommissionedOn`:** RTG01-40 2013-02-01, RTG41-46 2019-02-01. The theory test covers both boundaries and out-of-range codes.
- **Seed:** the RTG01 base date follows the rule, and a fresh seed has all 46 dates and markers (`:64-72`).
- **Existing databases:** the dates are set at the next RTG import (RTG05 test).
- The marker and hold rules are the same as for QC.

### 7. Docs
D-521..D-525, API_CONTRACT, DATA_CONTRACT and UX_SPEC section 75 match the code: field names, the held / heldNotes reasons, the before → after text and the right-card note.

One nuance: DATA_CONTRACT's "keeps every field an import would write" refers to part and register fields. The binding swap may still run for a held part, which is harmless.

### U2ab void behaviour
- Step 3 does not touch the void code in `SparePartRegister` or `InstallationEngine`. Its only register change is the new static helper.
- RepairU2ab passed in this run.

## Findings

### S1 (Low, test gap): two new hold branches are untested
- **Evidence:** neither `ImportHoldTests.cs` nor `WorkbookRefreshTests.cs` exercises:
  - "Retirement waits": the removal of held parts from `retired`;
  - "Commissioned on waits: pending Retire/Reactivate request": the `assetRequests` branch of `CommissioningHold`.

  A search of `RepairU2y/` and `admin.test.tsx` for "Retirement waits", "equipment.retire" and "Retire request" finds nothing.
- **Consequence:** two hold branches, including the builder's own addition, rest on code reading only.
- **Fix:** add to `ImportHoldTests`:
  1. A pending request on a stale-link or legacy position that would be retired. Assert:
     - it is not retired;
     - `held` + 1;
     - the note is present;
     - it is retired after the decision.
  2. A pending `equipment.retire` request on a QC or RTG whose date differs from the rule. Assert:
     - `commissioning = "held"`;
     - the request approves without `approval_stale`;
     - the next import sets the date.

### S2 (Low, visibility): the right-card note misses unticks that end because the import moves a date
- **Evidence:** `CountRightCard` returns early when a part already has a condition. Under D-472, an untick on a part with a condition is tied to its predicted date (`HiddenDueOn`) and ends when that date changes. The refresh does change predicted dates: it rewrites `ComponentWorkbookDueOn` and life, and 2,493 QC and 5,106 RTG Next Due values differ between 02_12 and 03_12.
- **Trigger:** an existing database where a user had unticked a recorded part.
- **Consequence:** after the import, that part reappears on the right card. It is not counted in `newlyShown` / `unticksEnded` and the note does not mention it. The behaviour is correct under D-472; only the visibility is incomplete.
- **Fix:** also count parts with a condition whose untick `HiddenDueOn` differs from the post-import prediction (for example `unticksEndedByDate`), and extend the note. Alternatively, state this case in the dialog note and in D-525.

### Notes
- **N-a:** the D-503 binding swap may still run for a held part. It changes only `SceneBindingEntry` rows, which no approval version includes, so no request goes stale. No change is needed; D-521 could mention this.
- **N-b:** the one-time overwrite of an Admin-entered Commissioned on (D-507/D-524) stays, as the user decided. It is now shown before Confirm. In the upgraded rehearsal, QC01 2018-04-23, QC02 2019-08-04 and RTG01 2016-02-04 become 2013-02-01.

## Checks run
- **.NET build** (integration test project, `--artifacts-path tmp/u2y3-review/art`): 0 warnings, 0 errors.
- **.NET tests:**
  - **Settings:** `EQ_LOCALDB_INSTANCE=EqU2y3RvC`, `EQ_REQUIRE_SQL=1`.
  - **Filter:** RepairU2y, RepairU2z, RepairU2ab, RepairU2f, RepairU2v, SparePartConditionApprovalTests, SceneViewerTests, AdminWorkflowTests.
  - **Result:** **80 total, 80 passed, 0 failed, 0 skipped** (6 min 36 s).
  - The full suite was not rerun. The builder reports 472 (471 passed, 1 skip).
- **Web:**
  - `vitest run src/admin`: 7/7.
  - `tsc --noEmit`: pass.
  - `eslint src/admin`: clean.
- **Code checks:**
  - every approval version against every import write;
  - `PredictionUsesCommissioning` against `Schedule` and the SQL prediction;
  - `CountRightCard` against `ShownInRightCard`;
  - RTG and seed commissioning.
- **Cleanup:** LocalDB `EqU2y3RvC` deleted. Tracked-file status unchanged.

VERDICT: PASS
