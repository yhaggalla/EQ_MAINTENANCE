# Repair-U2ag - Due filter on FAC Jobs and EQ Jobs > Spare parts condition (U2-C77, D-572..D-574)

6 December 2026. Lane B (new query parameters on two list APIs and two Excel exports). Runner: Claude subagent eq-build-sonnet-high
(client "Claude Code subagent eq-build-sonnet-high", model claude-sonnet-5-5, effort high "(per agent definition)"). Run prompt:
[docs/runs/Repair-U2ag-due-date-filter-20261206.md](../../runs/Repair-U2ag-due-date-filter-20261206.md). U2 stays NOT APPROVED.

## Request and user decisions

"in EQ and FAC jobs, need to add filter to show future due items (eg between 2 dates, in 1 month, 3 months, Year, etc..)". Decisions
of 6 December 2026: EQ filter only on Spare parts condition (Next predicted replacement); FAC Jobs (My work, Board, List) on
`currentCycle.dueOn`; periods Any / Next 1 / 3 / 6 / 12 months / Between two dates; an off-by-default **Include overdue** choice;
Export to Excel follows the Due filter.

## Parameter contract as built (list and export endpoints alike)

| Parameter | Meaning |
|---|---|
| `due=1m\|3m\|6m\|12m\|range` | Absent or empty: no Due filter. Anything else: `422 validation_failed`, field `due`. |
| `dueFrom`, `dueTo` (`yyyy-MM-dd`) | Only with `due=range`; at least one; From not after To; both inclusive. Otherwise `422` with the field name. |
| `dueOverdue=1` | Adds the items already past due (due date before the business date = the existing Overdue flag). `0`, empty or absent: off. Other values `422` (`dueOverdue`). Ignored while no period is chosen. |

Window: from the server business date (Asia/Colombo, never the browser clock) to the same day N calendar months later, inclusive
(`DateOnly.AddMonths`, month ends clamp); `range`: from the later of From and the business date to To. Items without a due date never
match. Include overdue is additive: window items plus every already-overdue item (so it also helps a range that lies in the past).
FAC: the date is the card's `currentCycle.dueOn` (active jobs only; closed and deactivated jobs show no due date, so a period never
lists them); overdue = `Due.Overdue`. Spare parts: `nextPredictedReplacement`, evaluated in the existing SQL classification so the
tiles (`counts`, `visibilityCounts`) count over the filtered set and the 1,000-row cap still applies to an otherwise unfiltered read.
Both exports apply the filter; the export audit entry records it. Validation status is 422, the same as every existing filter
(the brief said 400: existing filter validation was matched instead).

## Files

- `src/Cict.EqMaintenance.Infrastructure/Work/DueFilter.cs` (new; parse, window, match).
- `Infrastructure/Fac/FacQuery.cs` (`FacJobFilter.Due`, filter before totals), `Infrastructure/Work/SparePartRegister.cs` (`ListAsync`, `ClassifyAsync`), `Infrastructure/Exports/ExportService.cs`.
- `Api/Endpoints/FacEndpoints.cs` (`FilterParams`, `DueOf`, spare-part export), `Api/Endpoints/WorkEndpoints.cs` (`GET /spare-parts`).
- Web: `jobs/DueFilter.tsx` (new shared control and helpers), `fac/FacJobsPage.tsx`, `jobs/SparePartsPart.tsx`, `styles/u1/jobs.css`.
- Tests: `tests/Cict.EqMaintenance.Api.IntegrationTests/RepairU2ag/DueDateFilterTests.cs` (new), `src/eq-web/src/jobs/dueFilter.test.tsx` (new).
- Records: `docs/API_CONTRACT.md` (one bullet and the FAC row), DECISIONS, IMPLEMENTATION_STATUS, HANDOVER.

## UI

Label **Due** (select: Any, Next 1 month, Next 3 months, Next 6 months, Next 12 months, Between two dates), then **Due from** / **Due to**
date inputs for a range (From max = To, To min = From) and the **Include overdue** checkbox (disabled while Due is Any), placed
just before Flag in both bars (the existing Flag-then-Search order is unchanged). URL state `due`, `dueFrom`, `dueTo`, `dueOverdue`
(values within `[A-Za-z0-9_,-]`); changing the period away from a range clears the dates, Any clears Include overdue; Clear / Clear
filters clears Due and "(n on)" counts it. From after To: inline alert, no request, the list shows a note and Export is disabled. A
range with no date yet shows a hint and sends no filter. Export links carry the Due parameters.

## Checks (all run in this session; own LocalDB instance `EqU2agDue`, build output redirected so the user's preview binaries are untouched)

- Focused .NET: `RepairU2ag` 2/2 passed (`EQ_REQUIRE_SQL=1`): FAC (11 jobs: periods incl. both inclusive boundaries, range with From in the past,
  From only, To only, overdue on/off, no due date, daily period job, Flag combination, My work, paging with cursor, 9 invalid inputs, export row counts
  and audit, deactivated job) and spare parts (7 parts: periods, range, overdue, no prediction, Flag combination, tiles over the filtered set, invalid inputs, export rows).
- Full .NET suite once (`EQ_REQUIRE_SQL=1`): 484 tests: 482 passed, 1 opt-in skip (live issuer tokens), 1 failed:
  `RepairU2f.LegacyDemoSeedTests.Upgraded_fixtures...(preassociated: True)` with a `DropAsync` SQL timeout after 11 min 55 s while my browser
  check and other sessions used the same LocalDB instance; the five `LegacyDemoSeedTests` re-run alone: 5/5 passed (7 min 13 s). No failure relates to this change.
- Web: new `dueFilter.test.tsx` 7 tests (helpers, FAC and spare-part controls, URL state, Clear, disabled checkbox, From after To, incomplete range);
  `src/jobs` + `src/fac` 74 passed; full vitest 368/368; `npm run typecheck` pass; `npm run lint` pass.
- Browser (isolated Chrome, synthetic data, own ports 5962/5963/9662; script [shots.mjs](shots.mjs), results [screens/report.json](screens/report.json)):
  FAC list 114 jobs, Next 3 months 22, plus Include overdue 30, range 10-31 Dec 9; export link carries `due=3m&dueOverdue=1`. Spare parts (6 synthetic
  rows) tiles and rows follow the filter; no horizontal overflow at 1440 px or 390 px (content width = viewport width).
- Screenshots in [screens/](screens/): `fac-jobs-filters-any-1440`, `fac-jobs-due-3m-overdue-1440`, `fac-jobs-due-range-1440`, `fac-jobs-due-range-390`,
  `spare-parts-filters-any-1440`, `spare-parts-due-12m-overdue-1440`, `spare-parts-due-range-390`.

## Open points

- The Include overdue tooltip carries the explanation; there is no inline caption (keeps the U1 bar height).
- The EQ Special/Projects From/To range is untouched, as decided.
- A focused independent review is optional (small, additive, covered both ways); recommended only if the user wants the SQL expression in `ClassifyAsync` checked against the large QC/RTG registers (the focused test uses 7 rows).
