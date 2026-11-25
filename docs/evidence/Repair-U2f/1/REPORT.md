# Repair-U2f-1 builder report

25 November 2026. U2-C05 and U2-C08, authorized by D-385 and D-389. Implementation decisions D-390 to D-392. Runtime was Codex CLI exec in the orchestrator's terminal tab, `gpt-6.2-sol` / high. Work started from `358c347`, which records the user's decisions above `7f65067`. [Exact run prompt](../../../runs/Repair-U2f-1-codes-demo-data-20261125.md)

## Implementation

- `seed-fixtures` creates the U1 development register in QC, RTG and ES numeric order. Code and name are identical and the origin remains `developmentFixture`. Existing exact matches from the previous fixture set are renamed through the Admin equipment service with their equipment IDs and histories preserved. Fleet, equipment, status history and exports display the former initializer's known boilerplate as "Isolated for development testing". The stored reason and audit stay intact.
- `seed-demo` requires the marked local disposable database and protected storage. It uses the normal application services under one seed transaction and writes one applied import ledger row. The second invocation returns the saved result with `noChange`. Workflow records are attributed to an inactive local profile with no roles.
- The EQ replay includes the prototype's 20 jobs, their replacement installation histories and the recorded correction. Three additional examples cover a single-asset project, a type-wide project and cancelled replacement work. Progress, three recorded technical values based on the existing drawing observations, and manual status history use the same workflows as the app. The demo creates a placeholder for the nameplate image mentioned in the prototype's correction.
- The demo adds nine confirmed records-only positions for U1 semantic keys without identical positions in the scene, including two on RTG01. The trolley wheel labels A/B do not identify a rail side, so their history uses the original U1 keys. The J526A scene remains limited to the existing QC01/QC02 model associations at this step.
- FAC imports the same 114 reference jobs using application preview and confirm, then records the U1 overlay and a one-time completion example on existing job 85. Due and work dates use the Colombo seed date. The U1 image placeholders were generated in its JavaScript, so this seed creates labelled PNG placeholders and submits them through the normal protected upload and thumbnail workflows.

## Measured seeded population

| Area | Count |
| --- | --- |
| Equipment | 67 total, 14 QC, 46 RTG, 7 ES |
| Current manual status | 61 Ready for OPS, 6 Isolated |
| Manual status events | 75 including initialization |
| EQ special jobs | 23 total, 6 pending, 7 current, 8 completed, 2 cancelled |
| Spare-part register | 22 total, 8 original, 5 replaced, 9 condition unrecorded |
| Spare-part due states | 2 overdue, 1 due soon, 19 without a due flag |
| Technical recorded values | 3 |
| EQ job evidence | 1 protected demo nameplate image |
| FAC jobs | 114 total, 112 recurring, 1 continuous, 1 one-time |
| FAC progress and history | 22 updates beyond opening quantities, 15 completed cycles, 2 held jobs |
| FAC photos | 15 proof photos and 29 job pictures |

On the task database, the first command returned `applied` and the repeat returned `noChange` with identical counts. A direct SQL read verified that the database held one applied demo batch and reconciled the asset, status and job populations. A command targeting `master` on the task instance returned guard exit 3 before it created storage. [SQL counts](seed-sql-counts.txt) · [guard check](disposable-guard.txt)

## Verification

- Full `tools/validate.ps1 -IsolatedOutput tmp/repair-u2f-1/out` passed with `EQ_REQUIRE_SQL=1` on `EqU2f1Repair`. Build 0 warnings and 0 errors. Backend 404 passed, including 277 SQL integration tests. The optional live-issuer test was skipped. Web typecheck, lint, 186 unit tests, isolated build and bundle guard passed. The isolated build used cached NuGet packages. [Validation log](validation.log)
- The first SQL run identified an export test with the old three-QC count. The adjusted test asserts the exact new 14-code population and still checks the Isolated row. A PowerShell stream merge interrupted an earlier web run at Vitest's canvas warning. The full successful run captured stdout and stderr separately. [Non-failing tool warnings](validation-stderr.log)
- Seeded Chrome 158 check passed 23/23. All seven live screens fit both 1440×900 and 390×844 with zero console errors. The probe verified the seeded attachment bytes through an authenticated content request and a 401 for the anonymous request. The prototype comparison also produced zero console errors. [Check results](browser-checks.json) · [CLI seed reports](seed-reports.json)

The six affected walkthroughs passed 244/244.

| Walkthrough | Checks | Evidence |
| --- | --- | --- |
| P07 EQ work | 27/27 | [Result](walkthroughs/eq-work.json) · [Log](walkthroughs/eq-work.log) |
| P07B manual status | 30/30 | [Result](walkthroughs/manual-status.json) · [Log](walkthroughs/manual-status.log) |
| P08 evidence and history | 28/28 | [Result](walkthroughs/files-history.json) · [Log](walkthroughs/files-history.log) |
| P08B FAC | 33/33 | [Result](walkthroughs/fac.json) · [Log](walkthroughs/fac.log) |
| P09 dashboards | 54/54 | [Result](walkthroughs/dashboards.json) · [Log](walkthroughs/dashboards.log) |
| P10 QC viewer | 72/72 | [Result](walkthroughs/qc-viewer.json) · [Log](walkthroughs/qc-viewer.log) |

The P08B export check now requires 14 QC rows. The first P10 phone check reached the exact position and history URL, then failed a combined viewer-state check. Its rerun waits for the Spare part status tab, the open phone Details drawer, the exact renderer selection and the installed serial. The required route and history assertions are kept.

An upgrade rehearsal ran the previous isolated CLI and then the updated CLI against the same task database. The five existing asset IDs, status event IDs and position counts reconciled after the rename. The new SQL regression test confirmed that the displayed wording is clean and the original status event and reason remain recorded. [Legacy upgrade](legacy-upgrade.txt)

## Visual comparison

| Screen | Working app | U1 prototype |
| --- | --- | --- |
| Fleet | [Desktop](screens/app/fleet-1440.png) · [Phone](screens/app/fleet-390.png) | [Desktop](screens/u1/fleet-1440.png) · [Phone](screens/u1/fleet-390.png) |
| QC01 | [Desktop](screens/app/qc01-1440.png) · [Phone](screens/app/qc01-390.png) | [Desktop](screens/u1/qc01-1440.png) · [Phone](screens/u1/qc01-390.png) |
| RTG01 | [Desktop](screens/app/rtg01-1440.png) · [Phone](screens/app/rtg01-390.png) | [Desktop](screens/u1/rtg01-1440.png) · [Phone](screens/u1/rtg01-390.png) |
| EQ Jobs | [Desktop](screens/app/eq-jobs-1440.png) · [Phone](screens/app/eq-jobs-390.png) | [Desktop](screens/u1/eq-jobs-1440.png) · [Phone](screens/u1/eq-jobs-390.png) |
| Spare register | [Desktop](screens/app/spares-1440.png) · [Phone](screens/app/spares-390.png) | [Desktop](screens/u1/spares-1440.png) · [Phone](screens/u1/spares-390.png) |
| FAC Jobs | [Desktop](screens/app/fac-jobs-1440.png) · [Phone](screens/app/fac-jobs-390.png) | [Desktop](screens/u1/fac-jobs-1440.png) · [Phone](screens/u1/fac-jobs-390.png) |
| FAC Dashboard | [Desktop](screens/app/fac-dashboard-1440.png) · [Phone](screens/app/fac-dashboard-390.png) | [Desktop](screens/u1/fac-dashboard-1440.png) · [Phone](screens/u1/fac-dashboard-390.png) |

Fleet reconciles with U1 at 67 active, 61 Ready for OPS, six Isolated and two overdue spare parts. The spare register also reconciles at 22 registered, two overdue, one due soon and nine unrecorded conditions. QC01 shows the reviewed scene and the working-app position names. RTG01 shows its two spare records, pending inspection and the stage 1 records view. EQ Jobs has the three additional examples described above.

The FAC Dashboard shows 113 active jobs after the one-time completion and four of 14 daily checks completed. The due and on-time figures reflect the replay's relative dates and the additional completion. FAC My work has 28 actionable jobs. The working app uses its current server-side My work eligibility and preserves the source PIC names. The prototype has eight mock PIC assignments and shows a different My work population.

## Scope and handover

The local development guide documents the seed commands and the existing QC promotion and activation procedure. Targeted prompt-pack entries and checksums reflect the new development seed. The browser uses a test issuer with the real auth pipeline and protected storage. All task databases were dropped. The task LocalDB instance and its protected stores were removed, and the task ports were released. P12 and deployed G1 remain pending. U2 remains **NOT APPROVED**. The working tree is ready for the orchestrator's commit, with Repair-U2f-2 next for U2-C06. [Cleanup](cleanup.txt)
