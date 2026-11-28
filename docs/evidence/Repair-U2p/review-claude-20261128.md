# Repair-U2p focused review (Lane A) — 28 November 2026

Runtime: Claude Code subagent eq-review-opus-high (resumed reviewer, claude-opus-5-5 / high), read-only; saved by the orchestrator. Tree: uncommitted Repair-U2p on HEAD 59f6b39. Checks: tsc pass; vitest pass (20 files).

U2-C30 (D-444) met. U2-C31 (D-445) behaviour met; NEEDS FIXES for:
1. High (proven with a three.js script): `Material.clone()` deep-copies `userData` via JSON, so a tinted clone of a material that already held its `_hi`/`_ghost` variant carried a plain object there; `dispose()` then called `.dispose()` on it, threw in React cleanup and skipped `renderer.dispose()`/`forceContextLoss()` (WebGL context leak, VIS10/N2 class). Triggers: page opened with a selection or in Technical before the spare rows arrive, then leave/change equipment. **Fixed by the orchestrator:** new `cloneMaterial()` resets `userData` for every variant (ghost, highlight, spare tint); `dispose()` collects `_hi`/`_ghost` only when `isMaterial`; unit test added (`spareTint.test.ts`). After the fix: tsc pass, vitest 240/240, eslint pass. Not re-run in a browser.

Open questions (no change): Q1 RTG tint untested live (RTG01 has no flagged parts with geometry; code path reads correctly). Q2 the tint legend's fit at 390 px against stage overlays is not shown in screenshots.

**Final: PASS** (after the fix).
