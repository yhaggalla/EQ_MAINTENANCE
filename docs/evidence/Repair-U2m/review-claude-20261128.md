# Repair-U2m focused review (Lane A, D-418) — 28 November 2026

Runtime: Claude Code subagent eq-review-opus-high (claude-opus-5-5 / high), read-only; saved by the orchestrator. Tree: uncommitted Repair-U2m changes on HEAD 8537650. Checks: web typecheck pass; vitest 222/222 (19 files).

**VERDICT: NEEDS FIXES**

1. Medium (proven by CSS): `equipment-dashboard.css:41` `grid-template-rows: 100%` + model child `height:100%` pushes RTG/ES `RecordsSummary` below the viewport at ≥1280 px (U2-C17 regression; QC only verified). Fix: `minmax(0,1fr) auto` or 100% only when the model slot is the sole child; check RTG01 and an ES at 1440.
2. Medium (proven): `SparePartsPart.tsx:258` Export link no longer carries `flag`; exported rows ignore the active filter. Server accepts `overdue`/`dueSoon` but rejects `ok`, and its `notRecorded` = condition null only.
3. Medium (decision): global flag sort (`SparePartsPart.tsx:271-274`) splits each equipment's group in the all-equipment Jobs view (repeated headers with partial counts).
4. Medium (question): D-377 count chips (n registered / n overdue / n due soon) removed from the equipment card with no superseding decision.
5. Low: overdue pulse on `.sp-line` (`eq-fleet.css:619`) hides the D-412 selected marking on `li.sp-row.is-selected`.
6. Low (question): client "Not recorded" now also includes rows with a condition but no prediction; server meaning is condition null.

Evidence notes: card screenshots predate D-429; Admin-only legend (C23) has no unit test; no other weakened tests found.

Per item: C16 PASS; C17 PASS for QC, regression RTG/ES (1); C18 PASS; C19 PASS; C20 location/order PASS, findings 2–4 open; C21 PASS (5); C22 PASS; C23 PASS; C24 PASS (root cause: setSize wrote CSS pixel widths); C25 PASS (466 items, 400 excel, rows 5–404).

## Re-check after the review fixes (D-430..D-436) — 28 November 2026

Same reviewer (eq-review-opus-high), read-only. Typecheck pass; vitest 224/224 (19 files). Findings 1–5 CLOSED (1 from CSS; QC/RTG/ES browser check by the builder). Finding 6 logic CLOSED; one stale tooltip on the Jobs "Not recorded" tile (`SparePartsPart.tsx:77`) still described the old meaning — fixed by the orchestrator ("Condition not recorded yet, so there is no replacement estimate"; Jobs tests 19/19). Admin legend test present (`cardSelection.test.tsx:125-130`). Note for the U2 walkthrough: the restored D-377 card chips are display-only counts (filtering lives in Jobs, D-433). No other regression found.

**Final: PASS** (after the tooltip fix).
