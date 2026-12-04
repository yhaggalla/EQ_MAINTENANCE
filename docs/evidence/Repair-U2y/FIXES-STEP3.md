# Repair-U2y step 3: step 2 review fixes L1-L3, N1, RTG Commissioned on, N2 note (U2-C58, U2-C59)

4 December 2026 · Lane B · Run prompt `docs/runs/Repair-U2y3-review-fixes-20261204.md` · Not committed. Saved by the orchestrator from the builder's final report (subagents cannot write evidence markdown).

## Runtime
- Builder: Claude Code subagent eq-build-opus-high (claude-opus-5-5, effort high, from the agent definition).
- Database: task LocalDB `EqU2y3U1`, created and deleted. MSSQLLocalDB and the user's preview databases were not touched.
- Outputs: isolated under `tmp/u2y3/` (`--artifacts-path tmp/u2y3/art`; web build `tmp/u2y3/web-dist`).
- Ports 5174/5180/5310/5312 were not used.
- HEAD stayed at 15c199b during the run. The builder changed no files that another session had changed.

## Source
The focused review of Repair-U2y step 2 passed with three Low findings (L1-L3) and two notes (N1, N2): [review](review-claude-step2-20261204.md). User decision on 4 December 2026: "Yes, fix all".

## Decisions

### D-521 (L2, N1): an import never makes a pending request stale
- **Parts with a pending request are left as they are.** If a part has a pending `position:{id}` request, the import does none of these to it:
  - refresh (D-506)
  - Restore (D-497)
  - RTG anchor relink
  - relink after a fallback match
  - retirement
- **Commissioning step waits for requests on dependent parts.** The asset's commissioning step waits while a pending `position:` request targets a part predicted from Commissioned on. `SparePartRegister.PredictionUsesCommissioning` decides this: the part's condition is original, and it has no manual next date, no corrected date and no workbook fitted date.
- **Commissioning step waits for a pending Retire or Reactivate request** on the asset. That request is versioned on the asset row, so changing the row would make it stale. This is a builder addition and needs confirming.
- **Each crane reports what waits.** The parts are counted in `held`, and `heldNotes` gives the reason:
  - "Restore waits: <part> (pending approval)"
  - "Relink waits: <part> (pending approval)"
  - "Retirement waits: <part> (pending approval)"
  - "Commissioned on waits: n pending request(s) on part(s) predicted from it (<parts>)"
  - "Commissioned on waits: pending Retire request for <asset>"
- The first import after a request is decided applies what waited.

### D-522 (L3): the history-event count shows only events the import adds
`newHistoryEvents` counts:
- the missing events of matched parts that are not held;
- all events of a new position;
- only the missing events of a part matched by fallback.

Held parts' missing events are counted in `heldHistoryEvents`, per crane and in total. The dialog summary reads "n to add · m wait for held parts".

### D-523: RTG Commissioned on
- RTG01-RTG40 get 2013-02-01 and RTG41-RTG46 get 2019-02-01.
- Each asset is set once, as in D-507: the `equipment.commission` audit entry is the marker, and an Admin edit after the marker wins.
- The step waits under D-521.
- The demo seed's RTG01 base date follows the same rule.
- Existing databases get the dates at their next RTG import. No migration.

### D-524 (L1): before and after values
- Each crane row carries:
  - `commissioning`: set, unchanged, held or null;
  - `commissionedOnBefore`;
  - `commissionedOn`.
- Example dialog text: "QC05 2010-05-05 → 2013-02-01, QC04 2013-02-01 unchanged, QC07 2011-01-01 → 2013-02-01 (waits for pending approvals)". A missing date shows as "not set".
- D-507's one-time set without an Admin-edit check stays as the user decided.

### D-525 (N2): right-card note
- Each crane row carries `newlyShown` and `unticksEnded`.
- The dialog always shows:
  > "Right card (D-472): n parts get a condition from this import and newly appear by default, including m a user had hidden while Not recorded. Parts hidden while Not recorded show again once they get a condition."
- D-472 itself is unchanged.

## Changes

### Code
- **`QcPartImporter.cs`**
  - The pending requests are loaded first, and the hold check runs before Restore, RTG relink and refresh.
  - The hold also covers fallback matches and retirements.
  - `CommissionAsync` returns set, unchanged or held, with the before date and the held reason.
  - New helpers: `RtgCommissionedOn`, `CommissionedOnRule`, `CountRightCard`.
  - New report fields: `CommissionedOnBefore`, `Commissioning`, `HeldNotes`, `NewlyShown`, `UnticksEnded`, `HeldHistoryEvents`.
- **`SparePartRegister.cs`:** new `PredictionUsesCommissioning`.
- **`DemoSeeder.Eq.cs`:** the RTG01 base date follows the rule.
- **`ComponentHierarchyPage.tsx`:**
  - Commissioned on before → after;
  - a "Waiting for pending approvals" list;
  - the right-card note;
  - the summary "n to add · m wait for held parts".

### Tests
- **`admin.test.tsx`:** a new dialog test.
- **`RepairU2y/ImportHoldTests.cs`** (new):
  - **Setup:**
    - a theory test for the RTG rule;
    - on QC07, a pending change-next-replacement request and a pending amend, both on parts predicted from Commissioned on;
    - QC08 renamed parts with pending requests (Restore waits);
    - a QC09 part with a stale row link (Relink waits);
    - Not recorded parts on QC10, one of them unticked (right-card counts).
  - **Results:**
    - The preview equals the import.
    - All five requests can be approved afterwards; none is `approval_stale`.
    - The next import applies what waited: QC07 Commissioned on 2011-01-01 → 2013-02-01, and the prediction follows.
    - A repeat import is unchanged.
- **`RepairU2y/WorkbookRefreshTests.cs`:** the marker assertion is limited to QC, because RTG cranes now get markers too.

### Tools
- **`tools/repair-u2z/workbook-coverage.mjs`** runs the upgraded flow in this order:
  1. Add user data.
  2. Record one QC part and one RTG part as Original, so they are predicted from Commissioned on.
  3. An EqTeam user requests a change of the next replacement on each of those parts (pending).
  4. Admin preview, then confirm. Confirm must equal preview.
  5. Approve both requests.
  6. seed-demo, then a repeat import.

  The tool reports a problem in any of these cases:
  - no request was raised;
  - a request cannot be approved;
  - the commissioning step did not wait;
  - any Commissioned on date does not follow the rule.
- **Reconcile tools** (`tools/repair-u2z/qc-reconcile.mjs`, `tools/p11/qc-register-reconcile.mjs`, `tools/p11/rtg-register-reconcile.mjs`):
  - guards for the y3 database instance;
  - the repeat import must show no commissioning step, nothing waiting and 0 newly shown.

### Documents
`DECISIONS.md` (D-521..D-525), `DATA_CONTRACT.md`, `API_CONTRACT.md`, `UX_SPEC.md` (section 75), `IMPLEMENTATION_STATUS.md`, `HANDOVER.md`.

## Checks (all run and seen)

### Build and tests
- **Build:** 0 warnings, 0 errors.
- **.NET full run** (EQ_REQUIRE_SQL=1, includes the EF no-pending-model-changes check): 472 total, 471 passed, 1 opt-in skip (live P05 tokens), 0 failed.
  - The first run had 1 failure: `WorkbookRefreshTests` expected markers on QC only.
  - It was fixed by limiting that assertion to QC IDs.
- **ImportHoldTests:** 8/8 passed.
- **Web:** vitest (serial) 24 files, 280/280 passed. Typecheck and ESLint both exit 0.

### Coverage on a fresh database
0 problems:
- History QC 5,302/5,302 and RTG 8,781/8,781, with 0 missing, duplicate or extra.
- All 60 Commissioned on dates follow the rule.
- Void restore holds for QC05 and RTG05.
- The preview after the import shows all zeros.
- A repeat import is unchanged.

### Coverage on an upgraded database
0 problems:
- **QC01 "Trolley sheave 3":** request returned 202. At confirm, Commissioned on 2018-04-23 → 2013-02-01 waited. The request was approved (200) afterwards.
- **RTG01 "Gantry motor with brake 01":** request returned 202. At confirm, 2016-02-04 → 2013-02-01 waited. The request was approved (200) afterwards.

| Type | Confirm = preview | newHistoryEvents | heldHistoryEvents | refreshed | newlyShown |
|---|---|---|---|---|---|
| QC | true | 4,800 | 1 | 4,769 | 4,402 |
| RTG | true | 7,154 | 1 | 7,175 | 6,533 |

- After the approvals, seed-demo applied what had waited: all 60 dates follow the rule, and history has 0 missing events.
- User data was kept, void restore holds, and a repeat import is unchanged for QC and RTG.
- The first two upgraded runs also had 0 problems, but no request was raised, because before the import no part was predicted from Commissioned on. The tool now records one Original part per type first, and fails if no request is raised.

### Reconcile
- **QC 14 x 341:** PASS.
  - 4,774 rows across 14 QCs.
  - 5,302 workbook history events: 4,769 Original, 533 Replacement.
  - 389 dated rows.
  - Repeat unchanged: no commissioning step, nothing waiting, 0 newly shown.
- **RTG 46 x 164:** PASS.
  - 7,544 parts.
  - 8,781 events: 7,544 Original, 1,237 Replacement.
  - 981 replacement dates, 6,563 current Original, 346 serials.
  - 2,046 retained 3D-bound IDs.
  - Browser evidence PASS.

### Evidence files
`step3-checks.txt`, `step3-coverage-fresh.json`, `step3-coverage-upgraded.json`, `step3-missing-fresh.csv`, `step3-missing-upgraded.csv` (both CSVs have a header only), `step3-admin-preview-rtg-1440.png`.

## Open items
- **D-507's one-time overwrite stays, as the user decided.** In the upgraded rehearsal (the 887ed10 preview state), the next import changes QC01 2018-04-23, QC02 2019-08-04 and RTG01 2016-02-04 to 2013-02-01. The dialog shows this before Confirm.
- **Builder addition to confirm:** holding the commissioning step for a pending Retire or Reactivate request (D-521).
- **"Relink waits":** the workbook row has no register part until the request is decided.
- **Held parts' history:** their workbook history events are added by the first import after the decision.
- **User:** restart the preview from the new build (no migration needed). The next QC and RTG imports apply the RTG dates.
- **Next:** focused independent review of step 3 (`eq-review-opus-high`), then the U2 repeat. U2 NOT APPROVED.
