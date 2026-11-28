Runner: Codex CLI gpt-6.2-sol / high, started by the orchestrator | Repair-U2p (U2-C30, U2-C31)

Builder in F:\CODEX\EQ_MAINTENANCE. No interactive approval. Lane A (D-418), minimal tokens (D-443): read only what is listed, reuse existing tests and tools/p11/equipment-layout.mjs; no evidence matrix.

Authority: docs/DECISIONS.md heading "2026-11-28 U2 viewer adjustments requested by the user (U2-C30, U2-C31)"; context D-421 (shared history table), D-425 (drawer follows selection), D-427 (canvas sizing), D-420 (full-height cards), D-409/D-412 selection colours. Screenshot docs/runs/U2-C30-user-image9-20261128.png.

Code entry points: src/eq-web/src/fleet/EquipmentPage.tsx (history drawer state/onHistory), src/eq-web/src/fleet/CurrentPanel.tsx (History button), src/eq-web/src/jobs/JobDetailPage.tsx or the shared history table component from D-421, src/eq-web/src/qc/QcView.tsx and src/eq-web/src/qc/viewerCore.ts (materials/highlight), src/eq-web/src/styles/u1/equipment-dashboard.css.

Do:
1. U2-C30: replace the floating history drawer with a history panel in the viewer column below the model card (toolbar and info line stay with the model). While open, the 3D stage shrinks so model + toolbar + panel fit the viewport (desktop) without page scroll; the table scrolls inside the panel. Use the shared D-421 table; title "History of <part> (<equipment>)"; Close button; Escape closes when focus is in the panel and returns focus to the History button. Keep D-425 follow/close behaviour and Reset/equipment-change closing. The renderer must resize correctly on open/close (D-427: no canvas under the right card). Phone/tablet: same panel under the model.
2. U2-C31: colour mesh(es) of positions whose spare line flag is overdue (#F4A3A8) or dueSoon (#F6D27A), always on, static, for QC and RTG in Overall and Technical; selection blue wins; restore original materials when flags change or the part is no longer flagged; do not mutate shared materials (clone per tint). Show a compact legend chip (Overdue / Due soon) in the model area while any part is coloured. Flag data must come from the same spare-part data the right card uses (no new API).
Add unit tests for the panel (opens below, follows selection, closes) and for the tint mapping (overdue/dueSoon/selection precedence).

Boundaries (D-352): isolated tmp/ outputs and task-owned LocalDB/ports for browser checks; never touch the user's preview 5174/5180/5310/5312, EqMaintenanceDisposable_Local, its storage or src/Cict.EqMaintenance.Api bin/obj/wwwroot; documents/, CICT-ENG_MAIN_PAGE, As-bulit drawing/, rtg-workbench/, artifacts/prototypes/p02-ui read-only; no network, deployment or secrets.

Checks: web unit tests, typecheck, lint, build; extend tools/p11/equipment-layout.mjs for: history open -> model + table within the viewport at 1440x960, canvas inside its column, closes cleanly; tinted overdue/dueSoon meshes on QC01. Screenshots at 1440 (QC01 with history open; QC01 with coloured parts; RTG01 coloured if it has flagged parts) into docs/evidence/Repair-U2p/screens/.

Records: next D-numbers after D-443 under "2026-11-28 Repair-U2p implementation" (one row each: what, why, files); prepend one line to docs/IMPLEMENTATION_STATUS.md; UX_SPEC where the drawer/colours are described; short docs/evidence/Repair-U2p/REPORT.md. Do not commit.

If you hit the Codex usage limit, stop at a safe point and write docs/evidence/Repair-U2p/handover-<stamp>.md (done / in progress / remaining / resources / checks run).

Final message: changes, files, checks with counts.
