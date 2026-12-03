Runner: Codex CLI gpt-6.2-sol / high, started by the orchestrator | Repair-U2x (U2-C54, U2-C55): Update condition - change next replacement and edit current data, with Section Head approval

Builder in F:\CODEX\EQ_MAINTENANCE. Lane B. Keep records short. Next free decision number: D-476.

Context: U2-C06 / D-386, D-387, D-395, D-401 approval flow (ApprovalRequest, ApprovalCommands.cs, ApprovalEndpoints.cs, Approvals inbox, ApprovalBadge). It already lists "spare-part expected life moved later" (today only via Admin designation, ApprovalCommands.cs ~line 209 "Extend spare-part expected life") and "spare-part amend / void latest" (sparepart.amend, sparepart.voidLatest). The Update condition dialog is RowPanel in src/eq-web/src/jobs/SparePartsPart.tsx (used from Jobs > Spare parts and the equipment page Spare part status). Today "Amend current item" only shows when row.currentInstallationId exists, so workbook-imported QC/RTG parts (e.g. QC01 Rear catenary wheel bearing 1, "Replaced 03 Oct 2024, unknown brand") offer only Record replacement / Edit remarks only / Void latest.

User decisions (3 December 2026):

U2-C54 New action "Change next replacement" in Update condition:
- The user picks either (a) a new next-replacement DATE for this part on this equipment, or (b) a new expected life in months for this part on this equipment (the existing per-position life override; workbook-sourced life must be overridable too).
- A later date or a longer life (any extension) needs approval; an earlier date / shorter life applies immediately. Reason required for an extension.
- A fixed date applies only to the current item: when a replacement is next recorded, the fixed date is cleared and the next replacement is recalculated from the new replaced date + expected life. A changed life stays.
- The register, right card, flags (Overdue / Due soon), Fleet overdue counts, 3D tags and the spare visibility rule (D-472: a changed predicted date re-shows the part) use the effective date. Show where it comes from (e.g. "Next replacement set manually", life "*").

U2-C55 "Edit current data" for every part (including workbook-imported parts without an installation; create what is needed so it works for them):
- Fields: item description, brand, model / part number, serial number, and the current replaced/fitted date (not in the future, not before the previous recorded replacement). Remarks stay "Edit remarks only" (immediate, no approval).
- Previous values kept in the history (amendment entry); the next replacement recalculates from a corrected date.
- Needs approval (sparepart.amend).

Approval rule (keep D-387): EQ Team users send a request with a reason; the live value stays unchanged and shows "Awaiting approval" (ApprovalBadge); EQ Section Head, HOD or Admin approves / rejects (reject reason) in the Approvals inbox; Section Head / HOD / Admin apply directly with a reason (selfAuthorised audit); no self-approval; version-guarded; one pending request per part per kind. Admin always changes without approval.

UI: add both actions to the Action radio group (order: Record replacement, Change next replacement, Edit current data, Edit remarks only, Void latest entry (Admin)); show the current values and the resulting next replacement; button text "Send for approval" when the user's level needs approval, else "Save condition". Approvals inbox shows old -> requested values readably.

Boundaries: task LocalDB EqU2xU*, own ports, ArtifactsPath under tmp/; never the user's preview (5174/5180/5310/5312, MSSQLLocalDB databases, EqMaintenanceDisposable_Local, src/Cict.EqMaintenance.Api bin/obj/wwwroot); documents/ read-only; outputs/ unchanged; no network or secrets. Migration only if needed, new and idempotent (never edit a generated migration).
Checks: dotnet build + tests (add: extension by EQ Team -> pending, live unchanged; approve -> applied; reject; Section Head direct; Admin direct; earlier date immediate; fixed date cleared by next replacement; amend on a workbook part without installation; date validation; version conflict), EF no pending changes, web vitest/typecheck/lint/build, QC 341 x 14 and RTG 164 x 46 reconciliation unchanged, tools/p11/equipment-layout.mjs. 1440 px screenshots into docs/evidence/Repair-U2x/screens/: dialog with the new actions, a pending request with Awaiting approval, the Approvals inbox entry.
Records: D-476.. under "2026-12-03 Repair-U2x"; one IMPLEMENTATION_STATUS line at the top; docs/evidence/Repair-U2x/REPORT.md with the user's preview steps. Do not commit. Usage limit: write tmp/repair-u2x-handover.md and stop.
Final message: changes, files, migration, checks with counts.
