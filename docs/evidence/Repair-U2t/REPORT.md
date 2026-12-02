# Repair-U2t step 2

U2-C48, Lane B. The embedded RTG workbook is byte-identical to the regenerated output. SHA-256 `57df306a24cefdc56ad162816635ec298aa3c67179d6caf1cda870e9f44c4f95`.

- RTG01–46 have 164 workbook positions each (7,544 total). RTG41–46 retain four Anti Sway positions each.
- The History sheet contains 1,626 events, including 368 tyre originals, 24 load-cell originals and 1,234 replacements. There are 978 positions with a Last Replacement, 29 with an Original as the current event, and 346 current serials. All 29 have fitted dates and blank expected life, so their next due dates are blank. Original serials and load-cell original brands are absent from the source. The RTG19 undated tyre entry remains in Not matched.
- Matching legacy positions keep their IDs and scene bindings. The workbook and provisional scene have no confirmed side-by-side numbering crosswalk for tyres and trolley wheels. Their records use the sub assembly anchor. Existing job installations and real history remain available, including when the target position is retired.

## Verification

- RTG reconciliation matched workbook paths and values with the Fleet tree, right card and Jobs on all 46 cranes. It checked all 1,626 ordered history events, 346 current serials and 1,678 preserved scene-bound position IDs.
- QC reconciliation matched 341 × 14 (4,774 positions), 353 workbook histories and three retained current job installations. `tools/p11/equipment-layout.mjs` passed.
- A fresh Admin confirmation imported 7,544 positions. Repeat confirmation and repeat demo seeding made no changes. A real user replacement, prior history, an Original fitted date after editing remarks, and the retired RTG tyre-set job installation were verified.
- .NET build passed with zero warnings and zero errors. Tests passed (287 API/LocalDB, 68 Domain, 35 Application, 14 shared auth and 10 Architecture). The live-issuer test was skipped because the local run had no live tokens. Vitest passed 252/252, and web typecheck, lint, build and bundle guard passed.
- EF reported no pending model changes. The new migration repaired a simulated stale kind check with both new columns already present.

Screenshots at 1440 px include the [RTG01 register](screens/rtg01-tree-current-1440.png), [tyre history](screens/rtg01-tyre-history-1440.png) and [Admin preview](screens/admin-preview-rtg-1440.png).

## Local preview

1. Restart the updated local EQ API and use the rebuilt SPA so the new `20261202082403_EnsureRtgWorkbookImportKind` migration is available in the preview database.
2. As Admin, open **Component hierarchy**, select **RTG**, then select **Preview RTG workbook**. Review the missing equipment and per-crane counts before selecting **Confirm import**.
3. Open **Fleet → RTG01**. Compare the Mechanisms count, **Spare part status**, and **Jobs → Spare parts condition** filtered to RTG01. Select **Gantry tyre 01** to see its technical fields and History.

The user's preview was left untouched. The existing cross-fleet Jobs Flag filter works within the capped All list. Select RTG or a specific crane to see its full matching scope. U2 remains unapproved.

## Repair-U2t3 review fixes

- **M1 (D-468):** The confirmed crosswalk links all eight numbered gantry tyres to the existing RTG tyre geometry. Fresh import reuses the legacy position IDs. Re-import saves the active scene entry against the existing workbook position while preserving both positions and their histories. Trolley wheels 01–04 use the trolley area for their tint and tag.
- **L2 (D-469):** Workbook and job or manual history share one newest-first order by effective day, with descending revision for entries on the same day.
- **L3 (D-469):** The Fleet tree, right card and Jobs use the same per-crane workbook check. RTG retains **Register existing position** until its workbook rows are imported. After a 30-second SQL memory-grant timeout in the all-equipment Jobs view, the capped read now sorts and limits position IDs before loading the records.
- **L4 (D-469):** Retirement clears fixture condition values and keeps the revision and history. If an earlier import deleted the condition row, the next write resumes from the highest recorded revision.

The RTG reconciliation passed on `EqU2pTReview3`. It matched 7,544 positions across 46 cranes, 1,626 workbook events, 346 current serials and 2,046 scene-bound IDs. The browser also verified RTG01 tyre selection, the same binding and position after Admin repeat confirmation, and the retained job installation.

The QC reconciliation matched 4,774 positions across 14 cranes, 353 workbook histories and three retained current job installations. RTG01’s `gantry.tyre.left.rear.outer` showed the overdue tint in Overall and Technical. The [1440 px Gantry view](screens/rtg01-spare-colours-1440.png) shows the coral tyre and its Overdue tag.

The isolated solution build completed with zero warnings and errors, and EF found no pending model changes. The orchestrator verified Vitest 254/254, TypeScript and ESLint. The browser runs used the isolated SPA production build.

### Continuation verification

- The isolated solution build passed with zero warnings and errors. EF found no pending model changes. The SPA build passed, and the bundle guard found zero failures across five files.
- The full .NET suite passed 415 tests with zero failures. API/LocalDB passed 288, Domain 68, Application 35, Architecture 10 and Shared Auth 14. The live-issuer compatibility test was skipped because live tokens were unavailable. The repeat ran test collections serially with SQL required after the earlier timeout.
- `tools/p11/equipment-layout.mjs` passed through the final Admin-only model legend check and cleanup. The all-equipment overdue view and export link passed with three equipment groups. RTG01 showed one bound overdue tint in Overall and one in Technical. The refreshed [1440 px screenshot](screens/rtg01-spare-colours-1440.png) shows the coral tyre and its Overdue tag.
- On the same build, QC reconciliation matched 4,774 positions, 353 workbook histories and three retained job installations across 14 cranes. RTG reconciliation matched 7,544 positions, 1,626 workbook events, 346 current serials and 2,046 scene-bound position IDs across 46 cranes. The RTG browser check confirmed the tyre selection and the same position ID and binding after re-import.
- Verification used `EqU2pTFinish6` for tests and `EqU2pTBrowser6` for the walkthroughs, with isolated outputs under `tmp/u2t3-finish6`. Both instances were empty when removed, and the harness ports were released.
