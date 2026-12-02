# Repair-U2u focused review (Claude eq-review-opus-high, 2 Dec 2026)

**Verdict: NEEDS FIXES, then fixed inline by the orchestrator (D-443; Codex at its usage limit). Final PASS.**

- **M1:** the QC import set the current brand and remark from the latest history event, so 206 parts lost their "Current Component Brand" (e.g. QC01 Trolley sheave 1, ZPMC). **Fix:** `QcPartImporter.ApplyWorkbookCondition` uses the main sheet's brand and remark and falls back to the latest event only when blank. `tools/p11/qc-register-reconcile.mjs` checks the brand against the main sheet again.
- **L2:** `storedEvents` used `ToDictionary` on (position, kind, date), so two identical events would throw. **Fix:** entries are grouped into queues and matched in revision order.

Checked, no defect: upgrade over the 27_11 import (entries enriched in place, IDs, revisions and actors kept, repeat = 0); 341 x 14 unchanged; RTG unaffected; mappings spot-checked against the source (QC03 Trolley sheave 3 = 2 events, 8 back-reach entries, 3 brake comments, QC01 twist lock 3 events); Admin preview counts.

Checks after the fixes: Infrastructure/solution build with 0 warnings; integration tests (LegacyDemoSeed, QC part, workbook, spare part) 9/9 on a task LocalDB. `equipment-layout.mjs` passed, 26/26 checks: 14 QCs at 341 = tree = Current = Jobs, with brands matching the main sheet; 501 workbook histories; RTG and QC tints; history table. Builder before the fixes: .NET 415 passed; web vitest 254/254, tsc, eslint, build and bundle guard.
