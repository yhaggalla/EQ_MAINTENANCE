# Repair-U2n focused review (Lane A, D-418) — 28 November 2026

Runtime: Claude Code subagent eq-review-opus-high (claude-opus-5-5 / high), read-only; saved by the orchestrator. Tree: uncommitted Repair-U2n on HEAD f44b433. Checks: tsc pass; vitest 231/231 (19 files).

U2-C26 (D-437..D-439) met; U2-C27 (D-440) met; U2-C28 (D-441) met in the product. Verdict NEEDS FIXES for:
1. Medium: `tools/p11/equipment-layout.mjs` still clicked/waited for the removed `.spare-motion` button. **Fixed by the orchestrator:** toggle steps replaced by an absence assertion; the motion=off / reduced-motion waits now wait for the overdue line; pulse assertions kept (`node --check` pass; not re-run in a browser).
2. Low: `HistoryPart.tsx` drawings section could spin forever when the history request fails. **Fixed by the orchestrator:** the drawings section renders only once the history is loaded (`&& current`).
After the fixes: tsc pass, vitest 231/231.

Open questions for the user (no change made): Q1 the scoped History panel and the board share one "Include cancelled" URL setting (ticking one ticks both); Q2 a wrong main/sub id in a spare-register link shows an empty list without a warning, and "Add spare part" from a scoped register prefills only the equipment (U1 also prefills main/sub/part).

**Final: PASS** (after the two fixes).
