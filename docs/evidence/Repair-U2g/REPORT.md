# Repair-U2g — Repair-U2f review findings

26 November 2026 (Asia/Colombo). Local builder evidence only. Runtime: Codex CLI exec (terminal tab), `gpt-6.2-sol` / `xhigh`. The checkout started clean at `e8a5c8c`, the user-decisions/run-prompt commit directly on `e3add15`. [Run prompt](../../runs/Repair-U2g-review-fixes-20261126.md) · [Independent findings](../U2f-review/review-20261126-2102.md) · [Decisions D-401–D-405](../../DECISIONS.md#2026-11-26-repair-u2g-implementation).

## Scope delivered

| Item | Repair |
| --- | --- |
| F1 | Clearing an existing EQ job date or moving it later requires approval. A prior nonblank audited date remains the comparison point after a clear. The edit dialog explains the gate. Earlier dates still take effect immediately. |
| F2, Q4 | Any FAC master edit that moves the actual rolling due date later, including a changed opening last-done date with the same frequency, is gated. Recurring-to-one-time is gated even with the same frequency. Unrelated edits, active progress constraints and Admin-entered dates retain their behavior. |
| F3 | Removed the obsolete Fleet label from RTG only. ES retains it; the RTG viewer still identifies its model as a draft. |
| F4–F6, Q3 | Restored the full RTG/ES authoring deferral; updated both Word copies with the same U2-C06 text as `docs/SOW_V2.md`. The authorized README and P02/P06/P09 phase prose is unchanged. The manifest matches all 25 source entries. The protected `documents/SOW_V2.md` itself was not edited. |
| F7 | Fresh demo seed audits nine self-authorised operations (two cancels, one correction, one spare amend, three technical values, two Isolated → Ready changes), alongside the existing pending/approved/rejected examples. Prior-demo upgrade adds links to original demo audit events without replaying work or modifying the original approvals. |
| Q1, Q2, Q5 | Admin-only actions stay Admin-only and self-authorised. First recorded technical values are immediate; existing-value changes require approval and Admin-only source resolutions stay protected. Leadership assignment checks the Portal Team role (or Admin) and reports the cause as field validation in Admin > Access. HOD can use either Team role. |

## Local verification

| Check | Result | Evidence |
| --- | --- | --- |
| `tools/validate.ps1`, isolated backend, `EQ_REQUIRE_SQL=1` | 410 passed, 0 failed, 1 optional live-issuer test skipped. Build: 0 warnings/errors. | [Log](validation-backend.log) |
| `tools/validate.ps1`, isolated frontend | 190/190 across 17 suites; typecheck, lint, build and bundle guard passed. | [Log](validation-web.log) |
| Original review approval matrix | 20 operation rows (all applicable cells passed), 49/49 additional assertions. | [Results](matrix-full.json) · [Log](matrix-full.log) |
| Original supplemental review probe | 46/46. | [Results](matrix-extra.json) · [Log](matrix-extra.log) |
| Fresh demo and original browser review probe, final build | 31/31; 74 authenticated page visits across four roles at 1440 px and 390 px. Zero browser console errors and no page-level overflow. The existing Equipment overflow (570 px document at 390 px) is fixed by containing its visually hidden table caption in the existing table scroller. EQ, FAC and hierarchy dialogs checked at both widths. | [Results](demo.json) · [Log](demo.log) · [Screens](screens/) |
| Existing-demo upgrade | 6/6. Seeded with the pre-repair CLI, then used the repaired CLI twice. Nine backfills reference their source audit rows; scans of six work tables and original approval IDs remained unchanged. | [Results](upgrade.json) · [Log](upgrade.log) |
| Word packages and manifest | Both Word copies byte-identical; 1,620 original paragraphs and every other package part retained. The two added paragraphs match the Markdown on text extraction. All hashes verified against the raw Windows worktree bytes. LibreOffice rendered 18 pages; visually checked the added text and page break. | [Results](authorities.json) · [Rendered addendum](screens/SOW_V2-page-1.png) |

The original review evidence is untouched. `tools/repair-u2g/review-probes.mjs` runs adapted copies in `tmp/repair-u2g` against the repaired build. For Q2, it tests the immediate baseline first, then the pending change and stale-version check. It corrects the old full matrix's missing-body trace and stale spare-remarks version in setup. The RTG technical assertion distinguishes RTG's 6,400 mm gauge from QC's 30 m gauge. The 390 px overflow assertion is unchanged.

### Affected walkthroughs

| Suite | Result | Evidence |
| --- | --- | --- |
| P06 Admin | 23/23 | [Results](p06.json) · [Log](p06.log) |
| P07 EQ work | 27/27 | [Results](p07.json) · [Log](p07.log) |
| P07B manual status | 30/30 | [Results](p07b.json) · [Log](p07b.log) |
| P08B FAC work | 33/33 | [Results](p08b.json) · [Log](p08b.log) |
| P09 Fleet and FAC Dashboard | 54/54 | [Results](p09.json) · [Log](p09.log) |

These 167/167 walkthrough checks used unchanged drivers against the isolated app and issuer. They ran before the final narrow Equipment table CSS rule; that rule is covered by the rerun of the review's phone-width assertion.

## Boundary and next step

The optional P05 live-issuer test was not run. These are builder results on a synthetic local issuer, not deployed G1, P12, independent review, or user acceptance. All disposable databases were dropped, the task LocalDB instance was removed, and the test ports were released ([cleanup](cleanup.txt)). The user's preview, prototype server and database were out of scope and were not touched. No changes were committed, pushed or deployed. **U2 remains NOT APPROVED**; next is the focused independent Claude re-check, then the U2 repeat.
