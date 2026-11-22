# P08B acceptance matrix - builder verification

22 November 2026. SQL means the real host pipeline and real marked disposable SQL Server LocalDB (not EF InMemory). Browser means local authenticated host with a test-only issuer stand-in. Independent review, target environment and production remain outside this evidence.

| Requirement / case | Actual coverage | Result / limit |
| --- | --- | --- |
| S23 / FAC01 | FacImportTests: preview has 114 saved forms / 111 rows / every issue, no tables written; double confirm replay; safe repeat; checksum; stale preview; Admin edit retained; uploaded revision conflict skipped/keepAdmin/takeSource; first progress permanently locks rerun | SQL PASS; browser import/repeat/conflict observed, 33/33 final browser PASS |
| S23 / FAC02 | Blank quantity 1, null PIC/mode/dates, 54/56/69 splits, row 2 opening 345/414, row 14 hold/4-of-4 awaiting confirmation, row 12 computed next due, sheet date ignored | SQL PASS; browser supplied preview saved as supplied-preview.json |
| S24 / FAC03 | All 12 frequencies; month-end/leap year and Colombo midnight; one-time close; continuous no due; running-hours required next date; as-required none; previous-period back-entry | SQL + domain PASS; browser daily/weekly and recurring rollover observed |
| S24 / FAC04 | Domain due soon/overdue/no-date; SQL no-date and supplied overdue row; Admin due/date and frequency maintenance endpoints, settings rowversion | PASS; no live-data/target-environment claim |
| S24-S25 / FAC05 | Daily/weekly current periods complete once, repeated tap refused, periods roll naturally; previous periods supported | SQL PASS; browser both actions observed |
| S25 / FAC06 | Partial/full totals, over-quantity/future-date refusal, explicit completion confirmation, next cycle distinct progress | SQL + UI regression PASS; phone browser observed |
| S13/S25 / FAC07 | Same-key concurrent double submit, two users/stale cycle version; same-day latest own undo; wrong author/older/after-midnight refusal; Admin reason/before-after; reduced completed quantity plus reopen preserves successor/history | SQL PASS; browser undo observed, Admin correction browser PASS |
| S25 / FAC08 | Hold requires reason; progress blocked while held; release restores prior state | SQL + phone browser PASS; Dashboard rendering portion is P09 |
| S26 / FAC09 | Signature/type/10 MiB/name/decode/hostile-header checks; five accepted/sixth refused; resize/thumb; staged ownership/reuse; protected reads, hidden-job/dashboard-only rules, removal windows/Admin reason | SQL PASS; phone browser five completion photos plus job picture observed; actual camera hardware untested |
| S28 / FAC10 | My work population/own-PIC-first; URL filters/search/reload; board/list; timeline/previous cycles, on-time/late calculation; one-time creation; paging | SQL + UI regressions PASS; one-time/filter browser PASS |
| S11/S19 / FAC11 | Management/EQ Team write denials; FAC Team EQ/Admin/import/correction denials; default master-list denial, optional grant/revoke; Portal ceilings cannot be widened | SQL PASS; browser role checks PASS |
| S29 / FAC12 | Exact filtered FAC XLSX rows with source/calculated columns and formula-safe strings; EQ special/spare/status exports; nonempty filtered synthetic EQ; hidden-tab refusal; export audit | SQL PASS; browser export checks PASS |
| S23 master lifecycle | Quantity cannot drop below progress; frequency change does not change a progressed cycle due; later cycles use new interval; kind/date restrictions; deactivate/reactivate retains updates/cycles | FacMasterTests PASS |
| S27 / FDB01-FDB06 | Current Dashboard/prototype code unchanged | P09; not implemented/self-passed in P08B |
| Build/security separation | Full .NET, architecture/shared-auth/domain/application/API tests; frontend checks; EF model; source integrity | PASS with one pre-existing live-token skip; deployed G1 P12/R05 |

Final browser result, screenshots and cleanup are in browser/result.json and REPORT.md. These are builder results only, not an independent review decision.
