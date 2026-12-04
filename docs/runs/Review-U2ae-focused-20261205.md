Runner: Claude subagent eq-review-opus-high, overridden to Fable 5.2 / medium at the user's request; read-only | Focused review of Repair-U2ae (U2-C64, U2-C65; D-538..D-545)

Range `14bec48..6a8f4f8`: `79e2ac2` (survey) and `6a8f4f8` (QC scene v4). Read:
- docs/evidence/Repair-U2ae/SURVEY.md and REPORT.md;
- the run prompt docs/runs/Repair-U2ae-qc-model-missing-parts-20261204.md;
- DECISIONS D-538..D-545, plus D-230..D-235, D-446, D-503, D-511..D-513 and D-537.

User decisions: "go with option 2" and "Accept all" (Q1-Q13 of SURVEY.md). Do not re-raise them; check that they were implemented as stated.

## Priorities
1. **Trolley travel.** Check the Option A runway against the drawings in "Drawings and manuals/As-bulit drawing/" (J526A0100, J526A0104, J526A0200, J526A2200, J526A3000):
   - rail top 51.055;
   - the lowering of 1.365;
   - the catenary travel limits;
   - the portal beams and house standing on the box tops.

   Rerun `tools/repair-u2ae/sweep-travel.mjs` independently. Look for anything the sweep misses: ropes, the cab hanger, the spreader at the upper limit, the catenary trolleys' rollers.
2. **The 130 list parts and 30 aliases.**
   - Every QC 03_12 list part has a node and binds by exact key or alias.
   - Spot-check placements against the drawings and the user's location tabs, including the numbering rules D-231 / D-232.
   - No key of v3 was removed or renamed.
   - The 4 classification changes are correct and history-safe.
3. **Binding and app.**
   - The D-544 alias default rules: B4 / B5, Admin noVisual precedence, explicit request unchanged.
   - The demo seed v3 -> v4 move.
   - Active v3 bindings and their history stay valid.
   - The test-helper changes in RepairU2y / RepairU2z do not hide a real regression.
   - The user's preview path (an existing v3 binding moved by an Admin validate / activate) works.
4. **Model quality.** Validator, floating parts, draw-call / triangle budget, and Overall vs Technical visibility. Open v4 and look at it (screenshots under tmp/).
5. **Records.** Consistent with the code; "not committed" wording corrected or flagged.

## Checks
- Build and test from the **main tree** (clean at `6a8f4f8` apart from untracked outputs/): a fresh worktree fails the reference-import checksums on this machine.
- Use `--artifacts-path tmp/u2ae-review/...` so the preview's bin/obj are untouched.
- Use your own LocalDB (EqU2aeR*, create then delete) and your own ports.
- Run the full .NET suite once (`EQ_REQUIRE_SQL=1`), because the builder did not rerun it after its last test fix. Also run web vitest `src/qc` and `src/admin`, typecheck and lint.
- Never touch the user's preview (ports 5174/5180/5310/5312, MSSQLLocalDB preview databases). documents/, outputs/ and "Drawings and manuals/" are read only.

## Final message
- The report text for docs/evidence/Repair-U2ae/review-20261205.md: verdict, checks with counts, findings with severity, evidence path, and what you did not check.
- Paths of any probe or screenshot files under tmp/.
- Last line: VERDICT: PASS or NEEDS FIXES.
