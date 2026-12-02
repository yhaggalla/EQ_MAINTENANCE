# Repair-U2v: spare part right-card visibility (U2-C50, D-472)

Lane B, Claude subagent eq-build-opus-high (Codex at its limit); not committed.

- **Data:** `eq.SparePartVisibility` holds one row per part with an explicit tick (who and when). The migration `20261202170726_SparePartRightCardVisibility` is idempotent. No backfill rows are written: no row means the default. Imports never write the table.
- **Rule:**
  1. Overdue or Due soon parts are shown unless an Admin unticked them in the same flag cycle (same predicted date).
  2. Not recorded parts are shown only when ticked.
  3. Other parts are shown unless unticked; an untick made while Not recorded yields to the first recorded condition from any path.
- **API:** `PUT .../spare-part/visibility {shown}` needs `eq.work` and is audited as `sparepart.visibility`. An EQ user hiding a flagged part gets 403 `visibility_admin_only`. `GET /spare-parts?visibility=` filters rows, with SQL tile counts and `visibilityCounts`. Exports are unchanged.
- **UI:** Jobs gets the Card tick column, the Hidden tag and the Right card filter. The right card list leaves hidden parts out except a selected part, and shows a "not listed" note.
- **Checks (EqU2pV1):** build 0 warnings; EF has no pending changes; .NET 430 (429 passed, 1 skip); web 261/261, typecheck, lint, build and bundle guard; layout 27/27.
- **Screenshot:** [Jobs, Right card = Hidden](screens/jobs-card-visibility-1440.png)
- **Note:** with the decided default, 313 of QC01's 341 parts are Not recorded, so a fresh demo lists about 28 parts per QC in the right card until users tick more.

## Focused review fixes (M1, L2, L3)

- **M1:** a re-show lasts. Every untick stores the predicted date (`HiddenDueOn`) and whether an Admin made it during a flag (`HiddenWhileFlagged`). An untick ends for good when:
  - the first condition is recorded;
  - the part becomes Overdue or Due soon (unless an Admin unticked it during that flag);
  - the predicted date changes.
  So a replacement after a flag never brings an old untick back. C# and the Jobs SQL share the expression. New tooltip basis: `newPrediction`.
- **L2:** the migration's `Down` throws while choices exist.
- **L3:** a request equal to the current default, with no stored choice, writes no row and no audit entry.
- The migration `20261202170726_SparePartRightCardVisibility` was edited in place. It had only been applied to the task databases `EqU2pV1` and `EqU2pV2`; the user's preview last ran before it was created (log 16:29, not running).
- **Checks on `EqU2pV2`:** build 0 warnings; EF no pending changes; RepairU2v 20/20; .NET 436 (435 passed, 1 skip, 0 failed); Vitest 261/261, typecheck, ESLint, build and bundle guard pass; layout 27/27. The screenshot was refreshed.
