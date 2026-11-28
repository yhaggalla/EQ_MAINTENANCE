# Repair-U2p — equipment history and spare colours

28 November 2026 · Lane A · Codex CLI gpt-6.2-sol / high · D-444, D-445. Local only; U2 not approved.

- **History:** the equipment view uses the Jobs revision table below the model. At 1440×960, the QC01 stage shrank from 606 to 336 CSS px and returned to 606 px on close. The table stayed inside the viewport and the canvas stayed inside its column. Chrome verified selection-follow, automatic close with no history, Escape/focus return, and stacking and Close/focus return at 390 and 900 px.
- **Colours:** Chrome checked QC01 against the existing spare current-state rows and scene binding: one visible tint in Overall, two in Technical (coral and amber). Selecting a flagged part removed its tint in favour of blue; selecting another part restored the tint. RTG01 had no fixture flags with bound geometry, so no RTG tint screenshot or live tint verification was possible.
- **Checks:** web unit tests 239/239 across 20 files; typecheck, lint, and the isolated production build passed. The Vite chunk-size warning remains. The isolated API and Admin CLI builds and `tools/p11/equipment-layout.mjs` passed. Harness confirmed test database and storage removal. No deployment, commit or protected-preview changes.

Screenshots (1440×960): [QC01 history open](screens/qc01-history-1440.png) · [QC01 spare colours](screens/qc01-spare-colours-1440.png).
