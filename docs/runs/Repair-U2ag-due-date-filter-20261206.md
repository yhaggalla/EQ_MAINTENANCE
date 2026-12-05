# Repair-U2ag - Due date filter on FAC Jobs and EQ Jobs > Spare parts condition

Runner: Claude builder subagent eq-build-sonnet-high (D-443; Claude only until notice). Date: 6 December 2026. Lane B (D-418):
new query parameters on the jobs APIs and the Excel exports. U2 stays NOT APPROVED; do not change that status.

## User request and decisions (6 December 2026, verbatim where quoted)

Request: "in EQ and FAC jobs, need to add filter to show future due items (eg between 2 dates, in 1 month, 3 months, Year, etc..)"

1. EQ: the filter goes on **EQ Jobs > Spare parts condition** only, on the part's **Next predicted replacement** date.
   (Special/Projects keeps its existing From/To range; no change there.)
2. FAC: **FAC Jobs** (My work, Board and List), on the current cycle's due date (`currentCycle.dueOn`).
3. Periods: **Any** (default, no filter) / **Next 1 month** / **Next 3 months** / **Next 6 months** / **Next 12 months** /
   **Between two dates** (From and To date inputs, both inclusive).
4. Overdue: "user has to select add over due tic or selection". A **Include overdue** checkbox beside the Due filter, off by
   default. Off: only items due from today (business date, Asia/Colombo) to the end of the period. On: items already past due are
   added too. The checkbox is disabled while Due = Any.
5. Export: **Export to Excel follows the Due filter** on both pages, like every other filter; the list count and paging too.

## Rules

- Server-side filtering (FAC Jobs is paged with a cursor; counts and exports must agree). Proposed parameters, same on list and
  export endpoints: `due=1m|3m|6m|12m|range`, `dueFrom=yyyy-MM-dd`, `dueTo=yyyy-MM-dd` (only with `range`), `dueOverdue=1`.
  "Next N months" = from the business date to the same day N calendar months later, inclusive; the server computes it from the
  business date (never the browser clock). Invalid values: 400 problem with a field message, matching existing filter validation.
  `range` needs at least one of From/To; From after To is rejected in the browser before the request and by the server.
- Items without a due date are excluded whenever a Due period is set.
- Overdue means what the existing flag means on each page (FAC `overdue` flag; spare-part flag `overdue`), so "Include overdue"
  adds exactly the items the existing Overdue flag shows. The existing Flag filters keep working and combine with Due (AND).
- URL state like the other filters (D-20 query rules: values `[A-Za-z0-9_,-]`; dates are fine). Clear filters clears Due too and the
  "(n on)" count includes it. EQ spare-part tiles count over the filtered set, as they already do for equipment/type/search.
- Keep the U1-approved filter bar layouts (FacJobsPage `facfilters`, `JobsFilterBar` `fields`); label "Due", options as in 3;
  keyboard and screen-reader names for every control; 390 px layout must not overflow.
- Excel export: the filter is applied; add the Due filter to the export's filter summary if the export writes one.
- Do not touch the 3D / QC files, Admin pages, import reference lists or other sessions' uncommitted files. Other sessions are
  working in this tree right now: stage and commit only your own files and hunks (never `git add -A`).

## Checks

- .NET: focused tests for both endpoints and both exports (periods, range, overdue on/off, no due date, invalid input, combination
  with flag), on your own LocalDB (create then delete) and your own ports; then the full .NET suite once (`EQ_REQUIRE_SQL=1`).
- Web: vitest for `src/fac` and `src/jobs` (new tests for the controls, URL state, Clear, disabled checkbox), typecheck, lint.
- Isolated Chrome if you can sign in locally; 1440 px screenshots of both filter bars (and 390 px of FAC Jobs) under
  docs/evidence/Repair-U2ag/screens/. Never touch the user's preview (ports 5174/5180/5310/5312, MSSQLLocalDB preview databases).
- documents/, outputs/ and "Drawings and manuals/" are read only.

## Records and commit

- DECISIONS: one section dated 6 December 2026 with the next free D-number(s) and U2-C number at the time you write it (check the
  file first: other sessions are adding entries; latest seen D-565 / U2-C73). Quote the user decisions above.
- IMPLEMENTATION_STATUS: one line at the top. Evidence: docs/evidence/Repair-U2ag/REPORT.md.
- One commit on main (no push) with your files only. Message starts `Repair-U2ag:`.

## Final message

Changed files, the parameter contract as built, check counts, screenshot paths or why none, D / U2-C numbers used, commit hash,
anything left open. Recommend whether a focused independent review is warranted.
