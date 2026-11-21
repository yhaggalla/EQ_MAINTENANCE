# R02B focused repeat, 21 November 2026 (after D-243)

Reviewer: eq-review-opus-high (Opus 5.5, high), fresh context, read-only. Exact prompt: `docs/runs/R02B-U1-repeat-20261121.md`. Evidence: `docs/evidence/R02B/u1-repeat-20261121/`. Report as returned (lightly formatted):

Candidate: main at HEAD 1253e45. `git diff 4ae5e85..HEAD -- artifacts` is empty (the artifacts tree at HEAD and at 4ae5e85 is the same object, 8963d1c); `git diff a529aa6..HEAD -- tools artifacts` is empty, so runtime and test harnesses are unchanged since the full review. 1253e45 touches 15 files, all documentation, manifest or ZIP. Own server 127.0.0.1:5391, CDP 9381-9384, all stopped; the user's 5312 server untouched. No edits outside the evidence folder; nothing external contacted.

## Findings by severity

No blocking findings, and no new MEDIUM or HIGH findings.

**F1 (MEDIUM, full review) is closed.** The authority text now matches the runtime: SOW_V2.md:106 (4.1) and :347 (9.7), APPROVED_REQUIREMENTS.md:68 (S07), ACCEPTANCE_CHECKLIST.md:137 (AM08), README.md:12, DECISIONS.md:973 (D-243, superseding the Specs clause of D-240), UX_SPEC.md:516. All say: each part is one line that opens to its current record; a replaced part offers History, a floating card of previous spares with removal date, brand, model/part number, serial and job; no separate Specs action. Runtime: panel-tabs.js:204-212 offers History only when `condition === 'replaced'`; panel-tabs.js:259-275 renders removal date, Brand, Model / part no., Serial no. and a Job link per previous spare.

Browser probe (probe/f1-probe.json, probe/f1-detail-text.json), QC01 and QC02 as EQ Team, QC01 as Management:
- Page opens in 3D; Spare part status selected first; tabs Spare part status, Projects/Special, Technical.
- 10 registered parts, 10 lines per equipment; one line per part; all closed on entry; one open at a time.
- Original and Replaced lines show Condition, Brand, Model / part no., Serial, Replaced, Expected life and Next predicted replacement, matching `EQ.spares.row`; "Not recorded" lines show "No prediction (condition not recorded)" plus Update condition.
- History on 2 of 2 replaced lines per equipment, 0 original lines. 5 History items (2 on QC01, 3 on QC02) each show Removed <date>, Brand, Model / part no., Serial no. and a Job link, floating over the 3D stage under "Previous spares" (probe/qc01-replaced-history.png, probe/qc01-original-line-open.png).
- No Specs control in the DOM; no console errors.

A case-insensitive search for "Specs" finds no active requirement text promising a Specs action. Remaining hits (SOW, AM08, CHANGELOG:9, PACK_VALIDATION) state its removal; D-240, D-242 and CHANGELOG:5 are append-only history superseded by D-243.

**F2 (LOW) still stands:** C63 model / C51 Node VM runners crash on the load-time `document` listener and lack a localStorage stub. Harness defect, not a product bug; does not block U1 resubmission.

**F3 (LOW) still stands:** C70 superseded by C80; REGRESSION_README still lists it. Does not block.

**F4 (LOW) still stands:** C64 and C80 runners are timing-sensitive; not rerun (runtime unchanged). Does not block.

## Unresolved questions and observations (not defects)

1. No D-243-specific verification note and no record that the Word copy was re-rendered after the paragraph grew; the reviewer checked Word text against Markdown but not layout. (Orchestrator note: the Word copy was re-exported through Word before commit 1253e45, 18 pages, the changed page 4 inspected; recorded in docs/evidence/U1/sow-rev8/VERIFICATION.md.)
2. The History card's Job line appears only when the replacement has a `jobId` (panel-tabs.js:269). A register-only replacement shows no Job line, which matches the data; AM08 lists "job" unconditionally.
3. A new untracked folder `docs/evidence/U1/machinery-house-label-c90/` (before.json/before.png) appeared during the review, suggesting a pending U1-C90 change. No artifacts change existed at review time. Any later C90 runtime change falls outside this PASS and needs its own record and review before U1 approval.
4. The user's decision is taken from D-243; the reviewer had no direct view of the instruction.

## Checks actually run

- docs/ and documents/ copies of SOW_V2.md, SOW_V2.docx and MANAGEMENT_SCOPE_REVISION_20261028.md byte-identical.
- Word versus Markdown: only word/document.xml changed, two paragraphs (4.1, 9.7), text matches Markdown, "History" stays bold.
- Manifest: 16 pack files and 9 external/current-scope hashes match; only non-hash change is the added D-243.
- ZIP v2.4: 17 entries byte-identical to the installed pack.
- 1253e45 changes exactly one line each in ACCEPTANCE_CHECKLIST (AM08), APPROVED_REQUIREMENTS (S07) and README.
- `tools/extract-phase.ps1`: 26/26 prompts extract.
- check_u1_c69 17/17 (c69/checks.json); check_u1_c78 10/10 (c78/results.json).
- Not rerun (runtime and tools unchanged): the remaining full-review results stand (TD07 18/18, TD08 23/23, other runners, AM/FDB probes).

Acceptance IDs evaluated: AM08, AM09, S07 re-verified directly; AM01-AM07, AM10, AM11, FDB01, TD07, TD08 carried over from the full review.

This PASS permits U1 resubmission only. It is not U1 approval and does not start P04. U1 remains NOT APPROVED.

VERDICT: PASS
