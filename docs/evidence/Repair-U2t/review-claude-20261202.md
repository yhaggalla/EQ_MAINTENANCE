# Repair-U2t focused review and re-check (Claude eq-review-opus-high, 2 Dec 2026)

**Review of Repair-U2t: NEEDS FIXES.**
- **M1:** the numbered RTG tyres lost their 3D geometry, so no RTG tints were possible.
- **L2:** history order was mixed.
- **L3:** the register and the tree used different workbook tests before the import.
- **L4:** the importer deleted the condition row of retired positions.

These were fixed in Repair-U2t3 (D-468, D-469). The tyre crosswalk is the one the user confirmed, taken from the workbook's DS/DOS numbering picture; trolley wheels are area-only (user).

**Re-check: PASS.** Web typecheck and lint pass; vitest 254/254 serial. Builder checks: .NET 415 passed (1 live-issuer skip), EF has no pending changes, and the browser run passed, with the RTG01 overdue tyre tinted in Overall and Technical. Reconciliation: RTG 7,544 parts / 1,626 events / 346 serials; QC 4,774 parts / 353 histories.

Open Low items (pre-import RTG only, not fixed):
1. Before an RTG's workbook import, the right card offers only "Add major component" (`CurrentPanel.tsx:286`), while Jobs offers Register existing position. **Fix:** use the asset's `usesWorkbookRegister`.
2. RTG components added before the import can leave built-in "Components" sub assemblies in the tree after it. **Fix:** block adds until the import, or retire leftover built-in groups during the import.
