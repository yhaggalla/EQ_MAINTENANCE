Runner: Codex CLI gpt-6.2-sol / high, started by the orchestrator | Repair-U2o (U2-C29 Add spare part prefill)

Builder in F:\CODEX\EQ_MAINTENANCE. No interactive approval. Lane A (D-418): minimal tokens; reuse existing tests; no new script or evidence matrix.

Read only: docs/DECISIONS.md heading "2026-11-28 User decision on Repair-U2n Q2 (U2-C29)" and D-437 (scoped spare register). U1 reference (read-only): artifacts/prototypes/p02-ui/js/views-eqjobs.js around line 200 (Add spare part prefill).

Do: in src/eq-web/src/jobs/SparePartsPart.tsx (and the spare-part add dialog it opens), when the register is narrowed by main/sub/part, "Add spare part" prefills that main mechanism, submechanism and part position in the form, in addition to the equipment; the user can still change them; with no narrowing behaviour is unchanged. Respect existing role rules (EQ Team/Admin only). No server or permission change. Add a unit test for main, sub and part prefill.

Boundaries: no preview ports 5174/5180/5310/5312, no databases unless task-owned under tmp/; documents/ and prototypes read-only; no network or secrets.

Checks: web unit tests, typecheck, lint, build. No screenshot needed unless cheap.

Records: next D-number after D-441 under "2026-11-28 Repair-U2o implementation" (one row: what, why, files); prepend one line to docs/IMPLEMENTATION_STATUS.md. Do not commit.

Final message: changes, files, checks with counts.
