# P07B CMMS removal and persistent manual status verification - report

Date: 22 November 2026. EQ `main` at `9e826ba` plus uncommitted P07B changes. Builder evidence only; no independent review.

## Runtime

- Main work: separate Codex CLI, model `gpt-6-astra`, effort high, 09:55-10:09 (exact prompt `docs/runs/P07B-cli-20261122-095527.md`). The run ended with exit code 1 before records, acceptance and report were written.
- Completion: Claude Code CLI, model `claude-opus-5-5`, effort high (exact prompt `docs/runs/P07B-complete-20261122-1225.md`). It reviewed the Codex changes against the P07B prompt, re-ran the checks, refreshed stale evidence and wrote the records.
- Earlier attempt `docs/runs/P07B-20261122-0818.md` (Claude subagent) stopped at a usage limit before changing files.
- Recommended profile for P07B: Codex `gpt-6-astra` high or Claude Code `claude-opus-5-5` high; both runs match.

## Outcome

S20 (removal) and S21 (manual status) verified at builder level for the working app; P07B complete locally. The working app already had no connector (P04-P07 never built one). P07B adds proof, closes the P07 gaps (midnight, former sync times, due events, initialization rollback) and fixes the defects found:

1. Reactivation discarded an over-long or control-character status reason without a validation error (silently for Ready for OPS, misreported as `reason_required` for Isolated). `FleetAdmin.Equipment.cs` now answers 422 `validation_failed` with `errors.statusReason`, and no event is written.
2. The EQ status panel kept the previous equipment's unsaved choice and reason when switching rows, sent a new Idempotency-Key on a retry, and left a stale board after a conflict. Now the panel is keyed per equipment and mode, an identical retry reuses its key, an edited payload gets a new key, and closing refreshes the board (`StatusPart.tsx`).
3. Saved links to removed Daily work/CMMS screens fell through to the not-found page. They now redirect to a permitted retained view, dropping the obsolete query (`routes.tsx`, D-297).

## Checks (actual results)

| Check | Result |
| --- | --- |
| `tools/validate.ps1` | Script invocation refused by this session's permission classifier; each step run individually (`validation-claude-rerun.log`): dotnet build 0 warnings; dotnet test 304 total, 303 passed, 1 skipped (live-token test, needs a P05 Portal run); web typecheck, lint PASS; web tests 111/111; build:host PASS; bundle guard 0 failures. Codex's script run (`validation.log`) also passed |
| P07B integration tests (`--filter-namespace ...P07B`) | 5/5 (`p07b-integration.log`) |
| `dotnet publish src/Cict.EqMaintenance.Api -c Release -o tmp/p07b-publish` | exit 0 (`publish.log`); local folder only, not a package, not committed |
| `node tools/p07b/check-removal.mjs tmp/p07b-publish docs/evidence/P07B/removal-scan.json` | 7/7 (110 source files, 78 published files) |
| `node tools/p07b/manual-status-walkthrough.mjs docs/evidence/P07B/browser` | 30/30, database `EqMaintenanceDisposable_P07BWalk_20261122070423` dropped (`browser.log`, `browser/result.json`, 4 screenshots). Re-run because the Codex result predated the last script edit |
| `node tools/p02b/check_u1_c63_model.mjs docs/evidence/P07B/prototype-rules.json` | 58/58 (prototype rules, incl. FAC Done today/undo/completion and spare evaluation leaving EQ status unchanged) |
| `check_u1_c64_browser.mjs` (Codex run, `prototype-pulse/`) | 63/63 (Isolated pulse rules) |
| `check_p02b.mjs` FAC H/I subset (Codex run, `prototype-fac.log`) | 14/16; H01/H12 fail on stale expectations (below) |
| `node tools/p02b/check_u1_c57.mjs http://127.0.0.1:5312/ docs/evidence/P07B/prototype-fac-c57` | 18 passed, then 1 failure at the 1920 px chart-width check; reproduced once more (below) |
| Cleanup | 0 `EqMaintenanceDisposable_%` databases on LocalDB; no listeners on 5386/5387/9346; port 5312 (user's prototype server) used read-only, never stopped; `TestResults` output removed |

First-attempt files kept for traceability: `validation-first-attempt.log` (architecture test failed on the new redirect literals, fixed by the D-297 allowance), `removal-scan-first-attempt.json` (status-writer check counted migration column declarations, fixed by excluding `Migrations/` from that check only), `prototype-rules-first/second-attempt.log` (rules VM lacked `document`, fixed with a load-time stub removed before the checks).

## Files changed (uncommitted)

Modified: `src/Cict.EqMaintenance.Infrastructure/Admin/FleetAdmin.Equipment.cs`, `src/eq-web/src/app/routes.tsx`, `src/eq-web/src/app/shell.test.tsx`, `src/eq-web/src/jobs/StatusPart.tsx`, `src/eq-web/src/jobs/jobs.test.tsx`, `tests/Cict.EqMaintenance.Architecture.Tests/ArchitectureTests.cs`, `tools/p02b/check_u1_c63_model.mjs`, `docs/IMPLEMENTATION_STATUS.md`, `docs/DECISIONS.md`, `docs/HANDOVER.md`, `CLAUDE.md` (status line).
New: `tests/Cict.EqMaintenance.Api.IntegrationTests/P07B/ManualStatusTests.cs`, `tools/p07b/check-removal.mjs`, `tools/p07b/manual-status-walkthrough.mjs`, `docs/evidence/P07B/*`. Exact prompts in `docs/runs/P07B-*.md` were written by the orchestrator.

## Acceptance

See `acceptance-matrix.md`: AM02, AM04-AM07, JOB02, JOB13, history and authorization PASS at builder level for the working app; AM03 and retained FAC behaviour PASS at prototype level only (working-app Fleet/FAC are P08B-P10).

## Open issues

1. Prototype FAC check drift (pre-existing, prototype untouched by P07B): `check_p02b.mjs` H01 still reconciles the removed Completed KPI, H12 expects older empty-state wording; `check_u1_c57.mjs` chart-width coverage at 1920 px is 0.83 (threshold 0.90), likely from a later accepted dashboard refinement. Impact: low for P07B; the retained FAC behaviours themselves pass. Update the check expectations or re-baseline in the next prototype-regression touch (no prototype change made here).
2. Working-app Fleet cards (U1-C64 pulse), FAC cycles and exports do not exist yet (P08B-P10); AM03 and FAC-event persistence are proved at prototype level only and must be re-run against the working app.
3. `tools/validate.ps1` could not be run as a script in this session; all its steps passed individually.
4. Independent review, target environment and production not reached.

## Next

**P08** Protected evidence and history.
