# Focused independent review: Repair-U2y step 2 (U2-C58, U2-C59; D-504..D-510)

4 December 2026. Reviewer: Claude subagent eq-review-opus-high (claude-opus-5-5, high). Read-only. Saved by the orchestrator from the reviewer's final report, because subagents cannot write this file.

- **Subject:** the uncommitted changes on top of HEAD 887ed10.
- **Environment:** the reviewer's own LocalDB `EqU2y2RvC` (created for the review, deleted at the end). Scratch files under `tmp/u2y2-review/`.
- **Not touched:** the user's preview, MSSQLLocalDB, ports 5174/5180/5310/5312 and the Api bin/obj/wwwroot. `outputs/` was read only to compare the embedded files.
- **Tracked files:** same status as at the start (22 entries: 3 deleted, 19 modified).

**Verdict: PASS.** The refresh rules hold against the register code and are well tested. Three Low findings, two notes and one open question for the user; none blocks.

## Focus points

### 1. Refresh never overwrites user or job data; D-506 "who wins"
**User values live in fields that only the app writes.**
- The importer writes only `ComponentQuantity`, `ComponentSpecification`, `ComponentLifeMonths`, `ComponentWorkbookDueOn`, `ComponentWorkbookReplacedOn`, `ComponentWorkbookFittedOn` and `ComponentManualPage` (`QcPartImporter.cs:402-411`).
- `ExpectedLifeMonthsOverride` is written only at `SparePartRegister.cs:486` and `:636`, and `FleetAdmin.Equipment.cs:627`.
- `ManualNextReplacementOn` is written only at `SparePartRegister.cs:637`.
- `CorrectedItemOn` is written only at `SparePartRegister.cs:670` and `InstallationEngine.cs:283`.
- Outside the importer, `Component*` fields are written only for user-added components (`SparePartRegister.cs:552-554`).

**Who owns the current register row** (`Classify`, `QcPartImporter.cs:650-659`):
- The row stays workbook-owned only while its app history has no sources other than `registerSchedule`, `registerRemarks` or `designation`.
- With `registerRemarks`, the app remark is kept (`Target`, line 444).
- Every other app source makes the row app-owned: `registerAdd`, `registerAmend`, `correction`, `jobCompletion` and any installation.
- The reviewer checked every history source the app writes: `SparePartRegister.cs:493/639/688/721/775`, `InstallationEngine.cs:257`, `FleetAdmin.Equipment.cs:634/643`.
- For an app-owned row, `ApplyWorkbookCondition` only adds or updates workbook history events. It returns before touching any current field (line 600).

**The prediction follows D-506.** `SparePartRegister.Schedule` (`:50-60`) and its SQL counterpart (`:264-270`) use this order:
1. The manual date, if set.
2. Otherwise the workbook due, while the current item is still the workbook's. That means no override, installation or correction, and either the workbook fitted date applies or the replacement date equals the workbook's.
3. Otherwise the fitted or replaced date plus life.

**Tests** (`RepairU2y/WorkbookRefreshTests.cs:162-305`):
- A register replacement, a manual date, an app remark and an amend/correction (`CorrectedItemOn` 2014-03-01 plus a brand) are all kept.
- The manual date shows as the next date (`:301-304`).
- The number of installations is unchanged (`:305`).

### 2. History events and held parts
**History events are idempotent, never duplicated, and keep their IDs.**
- `MatchEvents` (lines 415-435) pairs workbook events by part, kind (Original/Replacement) and date, by index in revision order.
- A missing event is added once. An existing one is updated in place, keeping its ID, revision and actor. Nothing is deleted.
- Tests:
  - a deleted commissioning Original is re-added once (`:283`);
  - an enriched entry keeps its ID (`:284`);
  - the events of app-owned and held parts are unchanged (`:285`);
  - repeat imports report "unchanged" (`:320-324`, `:332`).

**Held parts.**
- A pending `position:{id}` approval skips the refresh (lines 196-200, 282-286).
- This covers `sparepart.amend`, `sparepart.voidLatest`, `sparepart.designation` and `sparepart.changeNextReplacement` (`ApprovalCommands.cs:211`, `:227`, `:230`).
- Test: the held part keeps its old facts and is refreshed by the first import after the decision (`:278`, `:326-331`).
- Restore (D-497) and the commissioning step can still touch a held part; see L2.

### 3. QC fitted date and condition (D-505); QC Commissioned on (D-507)
**D-505:**
- `PartWorkbook.cs` sets the QC fitted date to the latest History event of the row.
- The reader still rejects a list whose Last Replacement does not reconcile with its History.
- `Target` (line 442) fills a blank brand or remark only from the latest Replacement event, so the commissioning remark never becomes current (test `:290-292`).

**D-507:**
- The commissioning date is set once per asset.
- The marker is the `equipment.commission` audit entry. It is written even when the date already matched.
- Tests:
  - a fresh seed has all 14 dates and markers (`:111-114`);
  - an existing database without the marker gets the date (QC05, `:196-197`, `:309-310`);
  - an Admin edit made after the marker is kept (QC06).
- A user who changed Commissioned on before the marker existed has that value overwritten once by the first QC import, as QC05 shows. The preview lists only the new date; see L1.

### 4. R1 preview remap count; R2 guard and skip tests
**R1:**
- The preview loads `qcScene` untracked and runs the same `BindModelPartsAsync` decisions.
- It writes only when `apply` is true (lines 545-561); otherwise it changes only in-memory copies.
- Tests:
  - refreshed, remapped, held and commissionedOn match between preview and confirm on all 14 QCs (`:269-271`);
  - the preview leaves audit and history counts and binding entries unchanged (`:250-253`).

**R2:**
- `RemapSkipReason` is a pure function, and the theory test covers every branch (`:50-52`).
- The integration test covers, with bindings unchanged except on QC11 (`:313-317`):
  - an active owner (QC07);
  - an owner claimed by a row (QC08);
  - a target with no position (QC09);
  - a sub-mechanism mismatch (QC10);
  - a legacy swap (QC11).
- `OwnerKeepsMesh` (lines 537-538) releases a mesh only from a position that is Deactivated or being retired by this import. This closes the R2 risk from the re-check.

### 5. Embedded files
- **QC:** SHA-256 of `assets/reference/qc-selected-part-list-history-20261203.xlsx` is `c6c94b73eb14754b2f1fede83cec95427a8dbd5756bf9296c26c5750a2729815`, equal to the QC 03_12 output.
- **RTG:** SHA-256 of `assets/reference/rtg-selected-part-list-final-20261203.xlsx` is `64a747f364835397f82e6652d38f16480992a8ddebc1c698b5d1af0ac959f88b`, equal to the RTG 03_12 output.
- The csproj and `PartWorkbook.cs` point to the new files.
- Nothing in `src`, `tests`, `tools`, `assets`, `scripts`, `.claude` or `reference` refers to the deleted 20261201/20261202 files or to "02_12_2026".

### 6. Transactions; the preview writes nothing
**Every caller runs the import in a transaction**, so the `ExecuteUpdate` calls (commissioning, binding swap) roll back with it:
- `ImportAsync` (Serializable), also used by AdminCli `import-qc-parts`;
- the Admin confirm (CommandRunner transaction);
- `DemoSeeder`.

**The preview writes nothing:**
- `RefreshAsync` returns before `OwnAsync` (line 463).
- `CommissionAsync` returns before writing (line 503).
- `Restore`, the `BindModelPartsAsync` writes and `EnsureLegacyChainAsync` run only on apply.
- `FindSub` never creates groups.
- Confirmed by test `:250-253`.

### 7. Docs and contracts
- D-504..D-510, the API_CONTRACT and DATA_CONTRACT sections and UX_SPEC section 72 match the code: field names, audit actions, columns and rules.
- STEP2-REPORT counts were checked against code and tests: History QC 5,302 and RTG 8,781 events (the reader rejects a wrong shape); 14 x 341 and 46 x 164.
- The due-impact and right-card tables depend on the date and come from the builder's coverage tool output. The reviewer did not recompute them.

## Findings

### L1 (Low): the first QC import overwrites an earlier Admin edit of Commissioned on, and the preview shows only the new date
- **Evidence:**
  - `QcPartImporter.cs:499-509` changes the date whenever no `equipment.commission` marker exists.
  - The report row carries only the new date (`commissionedOn`).
  - The dialog note lists "QCnn yyyy-mm-dd" (`ComponentHierarchyPage.tsx`, `ReportTable`).
- **Trigger:** an existing database (such as the user's preview) where an Admin had set a QC's Commissioned on to another date before this import.
- **Consequence:**
  - The edit is replaced by the D-487 date.
  - Every life-based prediction that uses the commissioning date moves with it. For example, QC01 Boom Wire Rope becomes overdue with 2021-11-01, as the report notes.
  - The Admin cannot see in the preview that a deliberate value is being replaced.
  - This follows the user's rule and is audited (the marker holds before and after), so it is a visibility gap, not a defect.
- **Fix:**
  - Carry the current value in the report (for example `commissionedOnBefore`) and show "QC05 2010-05-05 → 2013-02-01" in the note.
  - Optionally, skip and report a crane whose Commissioned on was changed by an Admin edit audit.

### L2 (Low): a held part's pending approval can still become stale
- **Evidence:**
  - The hold skips only `RefreshAsync`. `Restore` (line 278), `LinkRtgPosition` (line 280) and `CommissionAsync` (line 374) still run.
  - A `sparepart.changeNextReplacement` request is versioned on `part.RowVersion : row.RowVersion : predicted date : life` (`SparePartRegister.cs:626`).
  - For an app-owned QC "original" part whose prediction uses Commissioned on (`Schedule`, line 58), the commissioning step changes the predicted date.
  - A Restore changes the part's RowVersion.
- **Trigger:** either of these when the first QC import runs:
  - a pending next-replacement extension on such a part;
  - a pending request on a part that D-497 restores.
- **Consequence:**
  - The approver gets `approval_stale` and the request must be submitted again.
  - This is narrow and safe (nothing is applied wrongly), but D-506 says the hold keeps the request from going stale.
- **Fix:** either:
  - hold the commissioning step for an asset with pending `position:` requests whose prediction uses commissioning, and report it as held; or
  - reword D-506 and the dialog note to "not refreshed", without promising the request stays current.

### L3 (Low, cosmetic): `newHistoryEvents` also counts held parts' missing events
- **Evidence:** `QcPartImporter.cs:270` adds `matches.Count(m => m.Entry is null)` before the held check at line 282, but held parts get no events.
- **Consequence:** while a held part has missing workbook events, the preview shows "N to add", even for an import that reports "unchanged".
- **Fix:** count after the held check, or report held events separately.

### Notes
- **N1:** the fallback match (a row whose row link no longer matches, lines 290-336) does not check `held`. With today's identical row numbering this only happens for broken links. Consider the same hold there.
- **N2 (D-472):**
  - The import never writes right-card choices.
  - But D-472's own rule means that when a Not recorded part gets a condition, an untick made while it was Not recorded ends.
  - On the preview this can apply to up to 4,406 QC parts (363 → 4,769 shown).
  - STEP2-REPORT lists it as open. Tell the user before Confirm.

### Question for the user (not a defect)
RTG Commissioned on is unchanged because no rule was given. Is that intended?

## Checks run
- **.NET build** (integration test project, `--artifacts-path tmp/u2y2-review/art`): 0 warnings, 0 errors.
- **.NET tests** (`EQ_LOCALDB_INSTANCE=EqU2y2RvC`, `EQ_REQUIRE_SQL=1`):
  - Filter: RepairU2y, RepairU2z, RepairU2f, RepairU2v, SparePartConditionApprovalTests, SceneViewerTests, AdminWorkflowTests.
  - Result: **71 total, 71 passed, 0 failed, 0 skipped** (6 min 01 s).
  - The full suite was not rerun. The builder reports 463 (462 passed, 1 skip).
- **Web:** `vitest run src/admin` 6/6, `tsc --noEmit` pass, `eslint src/admin` clean.
- **SHA-256:** both embedded files match the 03_12 outputs.
- **Old-file references:** none.
- **Code checks:**
  - every app write of the user-owned and workbook-owned fields;
  - every app history source against `NonRecordSources`;
  - the approval target keys;
  - the transaction scope of every import caller;
  - the preview code paths.
- **Cleanup:** LocalDB `EqU2y2RvC` deleted; tracked-file status unchanged.

VERDICT: PASS
