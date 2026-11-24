# Repair-U2d report (Q1 edge case of the source-conflict rule)

**Outcome: repair completed locally - builder evidence only. The source-conflict rule now treats equal value and unit with two different non-blank conditions as a conflict (D-380, narrowing D-369). Reference data unchanged: 3 conflicts, the three known one-blank-condition cases still agree. Acceptance matrix 89 PASS / 6 BLOCKED / 2 NOT RUN / 0 FAIL. U2 remains NOT APPROVED. Nothing committed; P12 not started.** The independent read-only parity review is repeated next, then the U2 repeat. This report does not pass its own work.

Run prompt: [Repair-U2d-q1-edge-20261124-2207.md](../../runs/Repair-U2d-q1-edge-20261124-2207.md). Failed report repaired: the user's decision in DECISIONS "2026-11-24 User decisions on the Repair-U2c open questions" (Q1 edge case). Decisions D-380, D-381. Acceptance matrix: [acceptance-matrix.md](acceptance-matrix.md).

Runtime: Claude Code CLI `claude-opus-5-5` / high (stated by the user for this session), one session; no subagent, fallback or escalation.

## Finding and cause

| Item | Before (Repair-U2c, D-369) | After (D-380) |
| --- | --- | --- |
| Equal value and unit, one condition blank | agree | agree (unchanged) |
| Equal value and unit, both conditions blank | agree | agree (unchanged) |
| Equal value and unit, the same non-blank condition | agree | agree (unchanged) |
| Equal value and unit, **two different non-blank conditions** | **agree** | **conflict (Admin decision only)** |
| Differing value or unit | conflict | conflict (unchanged) |

Cause: `SourceConflictRule.DistinctValues` (Domain) counted distinct (value, unit) pairs only, so condition text was never compared. Repair-U2c recorded this reading as open question 5; the user decided on 24 November 2026 that two different non-blank conditions are a conflict.

## Change

- `src/Cict.EqMaintenance.Domain/Parameters/ParameterEntities.cs`: `DistinctValues` now counts, per (value, unit) pair, the distinct non-blank conditions (at least one); a blank condition joins the stated one. New `ConditionKey` (trimmed, ordinal, as recorded; blank = none). `IsConflict` (`> 1`) and `Representative` unchanged. Because Admin > Specifications (`ParameterAdmin`), EQ Jobs > Technical data (`TechnicalDataWork`, list and the 409 `source_conflict` refusal) and the crane Technical panel (`FleetRead`) already use this one rule, no other code changed; their comments now cite D-380.
- `src/eq-web/src/jobs/TechnicalPart.tsx`: comment only (the SPA uses the server's `conflict` flag).
- No migration, endpoint, response shape, permission or data change. Decided values keep their basis and history.

## Real reference data (J526A family, as imported)

Computed with the importer's rules (unit falls back to the definition unit) from `documents/prompt-pack/reference/major-parameters.json`, `assets/reference/qc-component-parameters.json` and `assets/reference/source-map-observations.json`, and asserted by the new integration test on the real import in a disposable database:

| Count | D-369 | D-380 |
| --- | --- | --- |
| Parameters with observations | 240 | 240 |
| Parameters with two or more observations | 12 | 12 |
| Agreeing | 9 | 9 |
| Conflicts | 3 (`gantry-speed` 46/45.5 m/min, `mh-service-crane-capacity` 10/12 t, `trolley-motor-power` 275/275/270 kW) | 3 (same) |
| One-blank-condition cases (agree) | `boom-hoisting-time` 5/5 min ("0 to 80 degrees" / blank), `hoist-speed-65t` 75/75 m/min ("65 t under spreader" / blank), `hoist-speed-empty` 180/180 m/min ("Empty spreader" / blank) | same, still agree |
| Two different non-blank conditions | none | none |

The counts match the user's decision: the three known cases stay agreeing and no reference parameter changes state.

## Tests (D-381)

- Domain `SourceConflictRuleTests` (now 10 test cases, Domain total 66 -> 68): one blank (agree; the stated condition is shown), both blank (agree), same non-blank condition (agree, also with a blank third source; surrounding spaces ignored), **two different non-blank conditions (conflict, also with a blank third source; case differs = different)**, differing value, differing unit, number scale, text values, none/one observation. The Repair-U2c test "equal value and unit with different condition text agree" was replaced by the conflict case, because the user's decision reverses that expectation.
- Integration (real host, disposable LocalDB `EqMaintenanceDisposable_P06Test_*`, `EQ_REQUIRE_SQL=1`), `RepairU2/TechnicalDataTests.cs`:
  - `Reference_data_keeps_the_known_agreeing_cases_and_exactly_the_differing_value_conflicts`: 12 multi-observation parameters, 9 agree, conflicts exactly the three above in EQ Jobs > Technical data and Admin > Specifications; the three one-blank cases agree.
  - `Condition_edge_cases_follow_the_narrowed_rule_in_Jobs_Admin_and_the_crane_panel`: six synthetic parameters (one blank, both blank, same condition, different conditions, different value, different unit) give the same `conflict` flag and basis in EQ Jobs > Technical data, Admin > Specifications and the crane Technical panel (`conflictingSources`, no value shown); EQ Jobs records the agreeing parameter and refuses every conflict with 409 `source_conflict` for EQ Team and Admin; the Admin decision records the different-conditions case as `resolvedConflict` with the chosen condition and both observations kept.
  - The existing Repair-U2c test (one blank condition agrees everywhere) still passes.

## Checks (actual results)

All runs used isolated outputs (D-352) under `tmp/repair-u2d/out/validate` (backend `--artifacts-path`, SPA `--outDir`), the task-owned LocalDB instance `EqU2dRepair`, one marked disposable database per run, task ports only (5386/5387, CDP 9346) and headless Chrome resolving loopback only. One check at a time, 22:30-22:39.

| Check | Result |
| --- | --- |
| Isolated validation ([log](logs/validate-final.log)) | **VALIDATION PASSED**: build 0 warnings / 0 errors; Domain 68/68, Application 35/35, SharedAuthCompatibility 14 + 1 optional live-issuer skip, Architecture 10/10, API/SQL integration **276/276** (274 + 2 new) with `EQ_REQUIRE_SQL=1`; web typecheck, lint, 182/182 unit tests, build and bundle guard (5 files, 0 failures) |
| P07 EQ work walkthrough ([result](walkthroughs/eq-work/result.json), [log](walkthroughs/eq-work.log)) | **27/27 PASS**, database dropped |
| P06 Admin walkthrough ([result](walkthroughs/admin/result.json), [log](walkthroughs/admin.log)) | **23/23 PASS** (B14 gantry-speed conflict still shown as unresolved; B15 Admin resolution keeps both observations), database dropped |
| Acceptance matrix ([acceptance-matrix.md](acceptance-matrix.md)) | 97 cases: **89 PASS, 6 BLOCKED, 2 NOT RUN, 0 FAIL** (same as Repair-U2c). Rerun here: validation, P07, P06; every other result is read from Repair-U2c (then Repair-U2b, Repair-U2, P11) and marked "not rerun". The generator writes this run's instance name into the Environment column of every row, also for rows read from earlier folders |

Not rerun (no code they exercise changed): FAC, dashboards, QC viewer, roles, accessibility, performance, TV soak (not needed per the run prompt), parity probe, screenshots.

## Open questions

None new. The earlier open items stay as recorded in the Repair-U2c report (wall-display PC for OPS03/Q3, sample population, three.js workaround recheck); the Admin extras and Static view behaviour are user-accepted.

## Files changed

- Backend: `Domain/Parameters/ParameterEntities.cs` (rule); comments in `Infrastructure/Admin/ParameterAdmin.cs`, `Infrastructure/Work/TechnicalDataWork.cs`, `Infrastructure/ReadModels/FleetRead.cs`.
- Web: `src/eq-web/src/jobs/TechnicalPart.tsx` (comment).
- Tests: `tests/Cict.EqMaintenance.Domain.Tests/SourceConflictRuleTests.cs`, `tests/Cict.EqMaintenance.Api.IntegrationTests/RepairU2/TechnicalDataTests.cs`.
- Docs: `DECISIONS.md` (D-380, D-381; D-369 marked narrowed), `API_CONTRACT.md` (s4.13a rule), `DATA_CONTRACT.md` (s3.8 effective value), `UX_SPEC.md` s64 (Technical data sentence), `evidence/Repair-U2c/REPORT.md` (Q1 row and open question 5 point here), `IMPLEMENTATION_STATUS.md`, `HANDOVER.md`, `CLAUDE.md`, `AGENTS.md`, this folder.

## Steps for the user's running preview (not executed)

After the orchestrator commits: stop the Portal preview (`./scripts/portal-local.ps1 stop` in `F:\CODEX\CICT-ENG_MAIN_PAGE`), start it again with `-WithEq` (rebuilds the EQ host; no migration and no SPA change), enable EQ under Portal Admin > Applications, then open EQ Jobs > Technical data and Admin > Specifications: the conflicts are still gantry speed, MH service crane capacity and trolley motor power.

## Resources

Task-owned only: LocalDB instance `EqU2dRepair` (created 22:30; every run's database dropped by its driver; 0 databases checked at the end; stopped and deleted), scratch `tmp/repair-u2d/` (gitignored isolated build `out/validate`, console logs, `state/`; do not commit). The integration test run created 60 `%TEMP%\eq-*` folders through the existing fixtures (the same pattern as earlier runs; left in place). The user's Portal preview (5174/5180/5310), prototype server 5312, `EqMaintenanceDisposable_Local`, its storage and `src/Cict.EqMaintenance.Api` bin/obj/wwwroot were not touched. No network, deployment or secret.
