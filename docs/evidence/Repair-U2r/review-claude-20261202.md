# Repair-U2r focused review and re-check (Claude eq-review-opus-high, 2 Dec 2026)

**Review of Repair-U2r: NEEDS FIXES.**
- **H1:** demo special-job installations were orphaned by the QC import.
- **M2:** RTG/ES lost the existing-position path, and Admin sub assemblies fell back to QC sub 171.
- **L3:** an unlocked add could race into a 500.
- **L4:** a retired duplicate gave a misleading message.
- **L5:** the full fleet list was built before filtering.
- **L6:** the build embedded an untracked workbook.
- **Q:** a special job on a retired part returned NotFound.

All were fixed by the Codex builder in Repair-U2r2 (D-457..D-462).

**Re-check: PASS.** Each finding was verified at file:line. Web typecheck and lint pass; vitest 250/251 in a parallel run, where `shell.test.tsx` (unchanged) failed once and passed 39/39 alone. The builder ran dotnet: build with 0 warnings, 414 tests passing, EF with no pending changes, and the 341 x 14 reconciliation.

Open Low items (not fixed):
1. With an unfiltered Jobs spare register (capped at 1,000 rows), the KPI tiles and flag counts come from the capped rows, while the flag filter itself is uncapped. **Fix:** return uncapped flag counts from the server.
2. Two simultaneous first component adds on different assets of a non-QC type can collide while the built-in hierarchy groups are written to the database. **Fix:** also lock on the asset type, or write the groups at application start.

Not part of this work: `documents/QC Major Components Update 20_11_2026.xlsx` (modified 1 Dec 12:14, before the run) and `documents/QC_Component_Auto_Update_for_Dashboard_27_11_2026.xlsx` (new) are left untouched and uncommitted, pending the user.
