# U1-C90 — machinery-house label placement

21 November 2026 · D-244 · Local synthetic prototype

The user requested that the Overall-view machinery-house label move onto the actual house. The mechanism candidate previously used its workbook components, including long rope sets, to choose a representative visible anchor. That placed the anchor at X = 7.446 m, outside the machinery house (X = -43.590 .. -30.840 m).

`artifacts/prototypes/p02-ui/js/qc-viewer.mjs` now uses `container.machinery-house` for the `m-mhouse` label's anchor keys. The anchor is the enclosure's top centre, [-37.215, 59.225, -0.600] m. Navigation still uses the same mechanism ID; open-work count and workbook/part identities remain unchanged. No model generation or source workbook edits.

Validation:

- Visually inspected `after.png`: the label appears above the actual house. `before.json` and `after.json` record the measured anchors and enclosure bounds; the corrected anchor equals the house top centre.
- Existing `node tools/p02b/check_u1_c66.mjs http://127.0.0.1:5345/index.html docs/evidence/U1/machinery-house-label-c90/label-regression`: **14/14 PASS**, including mechanism/part selection, label modes, isolation, reset, phone layout and no browser errors.
- `node --check artifacts/prototypes/p02-ui/js/qc-viewer.mjs`: PASS.

Captures used a fresh headless Chrome profile at 1600 × 1000 on a local read-only server. Reproduction capture script: `tmp/inspect-house-label.mjs` (local scratch). This is prototype evidence only. U1 remains NOT APPROVED; no phase advancement or deployment.
