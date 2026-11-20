# U1-C82: headblock sheaves 02 and 04 swapped

20 November 2026 | Direct U1 refinement (Claude Code, Opus 5.5) | D-232

**U1 remains IN PROGRESS / NOT COMPLETE / NOT APPROVED.** Synthetic prototype data.

User request: "use attached.. need to swap 2 and 4 numbering..". The attached image is a crop of the C81 numbering plot. In it, Headblock Sheave 04 (seaside, gate house end) is marked "2" and Headblock Sheave 02 (landside, SAGT end) is marked "4".

## Change

- **`fitted-components.mjs`:** headblock sheaves are now 01 land GH, 02 sea GH, 03 sea SAGT, 04 land SAGT, the same corner order as the trolley wheels, bearings, trolley sheaves and hoist sheave pairs. The previous order, read in C80 from the first Hoist Sheaves picture, was 01 land GH, 02 land SAGT, 03 sea SAGT, 04 sea GH.
- **Model draft v1 revision 18:**
  - `model-revision-diff.json`: 0 added, 0 removed, 2 changed (`headblock.hoist-sheave.2`, `.4`), 0 identity changes.
  - The positions are the same, swapped between the two keys.
- **Corrected copy:** the Hoist Sheaves note gives the new headblock order.
- **`check_u1_c80.mjs` step L5:** the headblock must now follow the wheel order.
- **`numbering-top-view.png`:** the plot from the revision 18 manifest.

## Checks (actual results)

| Check | Result |
| --- | --- |
| `check_u1_c80.mjs` | 9/9 PASS (`checks.json`, screenshots here) |
| model `validate.mjs` | 26/26 PASS (revision 18) |
| `find_floating_parts.mjs` | 0 islands (`floating-after-rev18.json`) |
| `check_bindings.mjs` | 11/11 PASS (dated P03 file restored) |
| `check_unified_viewer.mjs` | 11/11 PASS (dated folder restored) |
