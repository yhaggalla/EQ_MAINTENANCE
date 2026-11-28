# Repair-U2n — U2-C26 to U2-C28

28 November 2026 · Lane A · Codex CLI gpt-6.2-sol / high

## Part 1 — Open in Jobs

- **Spare part status:** the Jobs register opens for the equipment and selected main, submechanism or exact part. Opening a spare line still leaves the crane card list intact. Component filtering is client-side; Clear scope restores the equipment register, and scoped export is disabled rather than exporting extra rows.
- **Special/Projects:** the crane and part-record links use the normal Jobs board. A scoped link adds the existing history above it, with prefilled Add special job here for writers on active equipment and Clear scope. Invalid targets warn and leave the equipment board. Saved history URLs redirect; Jobs access and Management visibility rules are unchanged.
- **Web:** 231/231 tests (19 files, `--maxWorkers=1`); typecheck, lint, and isolated build passed. Vite emitted its chunk-size warning.
- **Authenticated loopback Chrome:** 2/2 navigation flows using synthetic QC01 data: [Spare line → exact register](screens/qc01-spare-parts-condition.png) (1440 × 960) and [Projects/Special → exact history and equipment board](screens/qc01-special-part-history.png) (1440 × 1451). The technical part-record link, prefill, permissions, invalid-target warning and redirect are covered by unit tests.
- **Isolation:** `tmp/repair-u2n` web output, prior isolated backend build, task-owned `EqRepairU2n` and ports `5836`, `5837`, `9466`. Database, storage and instance removed; task ports closed. User preview untouched. No commit, deployment or U2 approval.

## Part 2 — Inline history and equipment motion

- **D-440 / U2-C27:** the Jobs spare register shows history directly beneath its row without repeating the part name visually. The region is still named for the part and equipment; the Special/Projects heading and equipment history drawer are unchanged.
- **D-441 / U2-C28:** remove equipment Pause and its state; keep `motion=off`, reduced-motion and selected-line suppression. Fleet Pause is unchanged. `verify-card.mjs` had no assertion for the removed button and was not changed.
- **Web:** 231/231 tests (19 files); typecheck, lint and isolated build passed. Vite emitted its chunk-size warning.
- **Authenticated loopback Chrome:** 2/2 scenarios with synthetic QC01 data: [Jobs inline history](screens/qc01-jobs-inline-history.png) and [equipment card without Pause](screens/qc01-equipment-no-pause.png), both 1440 × 960. Verified normal pulse, static selected line, `motion=off` and reduced motion with computed animation styles.
- **Isolation:** reused the existing P11 harness and prior isolated backend build, with `tmp/repair-u2n/webroot-part2`, task-owned `EqRepairU2nPart2` and ports `5842`, `5843`, `9472`. Database, storage and instance removed; task ports closed. User preview untouched. No commit, deployment or U2 approval.
