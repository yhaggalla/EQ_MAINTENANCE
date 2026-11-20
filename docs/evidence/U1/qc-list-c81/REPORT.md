# U1-C81: model numbering from the user's adjusted location tabs

20 November 2026 | Direct U1 refinement (Claude Code, Opus 5.5) | Request: `docs/runs/Repair-U1-C81-20261120.md` | D-231

**U1 remains IN PROGRESS / NOT COMPLETE / NOT APPROVED. P04/P05 Not started.** Synthetic prototype data.

## 1. What the user changed in their file

These changes were compared with the committed version of `documents/QC Major Components Update 20_11_2026.xlsx`. Only the drawing tabs changed; the QC tab has the same cell values.

| Tab | Before (user's first file) | Now |
| --- | --- | --- |
| Trolley Wheel & Sheaves | Wheels / bearings 1 land GH, 2 land SAGT, 3 sea GH, 4 sea SAGT; sheaves 1 land GH, 2 land SAGT, 3 sea GH, 4 sea SAGT | Wheels / bearings and sheaves 1 land GH, 2 sea GH, 3 sea SAGT, 4 land SAGT |
| Catenery (front and rear) | Wheel 3 land GH, 4 sea GH, 2 sea SAGT, 1 land SAGT | Wheel 1 land GH, 2 sea GH, 3 sea SAGT, 4 land SAGT |
| Hoist Sheaves | One picture (group with labels) | Adds a labelled screenshot of the model: one sheave pair per corner, 01 land GH, 02 sea GH, 03 sea SAGT, 04 land SAGT; (i) on the gate house side of each pair, (ii) on the SAGT side |

The tab orientation is the one confirmed in C80:
- Trolley tab: left = gate house end, top = sea side.
- Catenery tab: top = gate house end (its own "Gate House End" label), left = land side.
- Screenshot: sea side at the top (the user's labels). Its highlighted "Trolley wheel 03" was sea / gate house in revision 16, so the gate house end is on the left.

Headblock sheaves were not relabelled. They stay 01 land GH, 02 land SAGT, 03 sea SAGT, 04 sea GH, as read from the first picture in C80.

## 2. Model (draft v1 revision 17)

`fitted-components.mjs`:
- **Hoist sheaves:** the loop numbers the eight sheave positions per corner pair. Lane 1, the outer sheave of the pair, is (i) at the gate house end and (ii) at the SAGT end.
- **Trolley sheaves 1-4:** they stay on the trolley corners in the new order.
- **Wheel bearings and catenary wheels / bearings:** the C80 `FROM` swap is removed, so these keys return to their C70 positions, which already were 1 land GH, 2 sea GH, 3 sea SAGT, 4 land SAGT.

`model-revision-diff.json` shows:
- 0 added, 0 removed, 0 identity changes.
- 25 changed: 7 hoist sheaves (01(i) did not move), trolley sheaves 2-4, wheel bearings 2-4, and catenary wheels and bearings 2-4 on both catenary trolleys.
- No geometry is added. The sheave and wheel positions are the same set; only which key sits where changed.

`numbering-top-view.png` plots the manifest positions in the screenshot's orientation.

## 3. App and corrected copy

- **`import_qc_list_c80.py`:** list rows 9-12, Trolley wheel 01-04, now map to `trolley.wheel.ls-b.1`, `ws-b.1`, `ws-a.1` and `ls-a.1`. The other rows map by number and follow the model. The hierarchy counts are unchanged: 400 / 118 / 11 / 205 / 195.
- **`correct_qc_list_c80.py`:**
  - It no longer renumbers the Catenery labels. It checks that the user's labels are present and keeps them as drawn.
  - The numbering notes on the three tabs are rewritten.
  - The user's screenshot is carried into the corrected copy.
- **`index.html`:** cache tag `qc-hierarchy.js?v=u1c81`.

## 4. Checks (actual results)

| Check | Result |
| --- | --- |
| `tools/p02b/check_u1_c80.mjs` (L5 updated to the new numbering, now also checks hoist sheave (ii) and the (i)/(ii) order) | 9/9 PASS (`checks.json`, screenshots 01-04 in this folder) |
| model `validate.mjs` | 26/26 PASS (revision 17, 411 nodes) |
| `find_floating_parts.mjs` | 0 islands (`floating-after-rev17.json`) |
| `tools/p03/check_bindings.mjs` | 11/11 PASS |
| `check_unified_viewer.mjs` / `check_u1_c66.mjs` / `check_u1_c69.mjs` / `check_u1_c68.mjs` | 11/11, 14/14, 17/17, 13/13 PASS |
| `check_u1_c63_browser.mjs` | 68/68 PASS |

The outputs of the older checks are copied in `regression/`. Their dated evidence folders were restored.
