# Repair-U2x — U2-C54 / U2-C55

3 December 2026 · Lane B · D-476/D-477. Not deployed or committed; U2 is not approved.

Migration `20261203074046_SparePartConditionSchedule` adds two nullable dates to the spare condition. The expected-life override uses the existing per-position column. The idempotent SQL replayed twice against a disposable database upgraded from the previous migration; both columns were present with one migration history entry. EF reported no pending model changes.

## Local verification

- .NET solution build: 0 warnings/errors. Tests: 438 passed, 1 skipped (opt-in live issuer). The three new integration tests cover immediate and approved changes, reject/self-approval/duplicate guards, stale requests, workbook amendments and fixed-date clearing.
- Web: 263/263 (15 s test timeout on rerun; the default 5 s timed out in an existing totals test under load). Typecheck, lint and Vite build passed.
- Workbook reconciliation: QC 341 × 14 = 4,774 parts and 501 workbook events; RTG 164 × 46 = 7,544 parts and 1,626 workbook events. Register, hierarchy and history values matched.
- Equipment layout: 27 checks passed. The separate RTG reconciliation run also reached the tyre/history UI, but its additional Admin workbook preview assertion timed out; this did not affect the data comparison.
- Chromium: EQ Team request left the live date unchanged; Admin saw old → requested dates and approval applied the fixed date. 1440 px: [actions](screens/condition-actions-1440.png), [pending](screens/awaiting-approval-1440.png), [inbox](screens/approvals-inbox-1440.png).

## Preview steps

1. Upgrade a separate disposable preview database and open **Jobs → Spare parts**. Filter to QC01 and find **Rear catenary wheel bearing 1**. Open **Update condition**; check that **Edit current data** is offered without a native installation and the current date is prefilled.
2. As EQ Team, choose **Change next replacement**, set a later date (or a longer life), enter a reason and select **Send for approval**. Check **Awaiting approval** and confirm the live forecast did not change. As Section Head, HOD or Admin, open **Approvals**, compare the old and requested values, and approve or reject with a reason for rejection.
3. Check that an earlier date or shorter life saves immediately. A fixed date is labeled manual; a life override is starred. Confirm the effective date drives the register, right card, flags, Fleet and 3D. On a subsequent replacement, the fixed date clears and the expected-life override stays.
4. Use **Edit current data** to correct the current item and its date. The amendment keeps the prior values in history, without creating a physical installation for a workbook-only row. As an approver, supply a reason and verify the direct save; **Edit remarks only** remains immediate.
