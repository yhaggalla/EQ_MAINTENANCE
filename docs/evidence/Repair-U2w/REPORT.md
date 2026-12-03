# Repair-U2w — 3 December 2026

Lane B, Codex CLI. D-473–D-475 cover label mode, hidden spare tags and the QC SAGT decal. U2 remains unapproved.

## Model and binding

- Draft scene v2/revision 21 adds `container.machinery-house.logo-cict-sagt`. It shares the gate-house logo artwork, size, height and seaside offset and faces +Z with the UVs reading normally from outside. Overall only; not a bindable position.
- Diff against v1/revision 20: one decal added, zero removed or changed; 423 existing manifest nodes (388 positions) and all instance maps unchanged. Validation 26/26, 18 checksum entries match, zero floating islands at 30 mm. The protected registrar and promoter use the v2 manifest/GLB checksums. v1 remains unchanged.

## Local checks

- Web: 263 Vitest tests passed across 23 files. Typecheck, lint and production build passed (Vite chunk-size advisory only). The dense-label test keeps 36 hidden spare tags and checks isolation and leaders.
- .NET: solution build 0 errors / 0 warnings. 435 tests passed; one opt-in live issuer test skipped; no failures. Legacy seed regression checks prebound v1 QC and newly seeded v2 QC together.
- Browser: `tools/p11/equipment-layout.mjs` passed all 28 reported checkpoints (desktop 1440 px and mobile 390 px); the task database and storage were dropped. QC01 rendered all 12 mapped flags in Key parts and Selection, with 8 anchored to hidden parts in Overall. Clicking a hidden tag opened Technical with one selection label and no flag overlays; Reset restored Key parts. RTG01 rendered its one flagged mapped part (visible geometry in this fixture) in both label modes. The hidden-anchor and cap logic is shared by QC and RTG.

1440 px evidence: [pressed label control](screens/qc-label-bar-1440.png), [hidden tags in Overall](screens/qc-overall-hidden-spare-tags-1440.png), [Selected only](screens/qc-selected-only-1440.png), [SAGT-side decal](screens/qc-sagt-logo-1440.png).

## Local preview steps

1. Use a new isolated development preview and run the usual reference/fixture setup and `seed-demo`; new QC bindings use v2. The existing preview, IIS and databases were not changed by this repair.
2. For an already seeded local QC that must be upgraded without losing history, run Admin CLI `register-scene-version` then `promote-scene-assets`, both with `--dir artifacts/models/cict-j526a-sts-scene/2` and the authorized disposable target. In Admin > Equipment > 3D model binding, validate **v2 (rev 21)** and activate only a clean draft. If validation reports unaccounted positions, use the Admin validation API with the prior reviewed mappings and `noVisual` entries; do not create, reassign or delete positions. Rerunning `seed-demo` does not switch active v1 bindings.
3. Open QC01 at 1440 px. In **Overall / Key parts**, check the dark pressed button and the coral/amber **Technical** tags on mapped internal parts. Click one; the viewer switches to Technical and **Selected only**. Change to Selection, choose a mechanism, then a different part; the mechanism preserves the mode and the part restores Selected only. Reset restores Key parts. Check RTG01 in Overall as well.
4. Open the machinery house in **Overall** (or append `?container=machinery-house` to the QC equipment URL), choose **Selected only** to clear the overview tags, and face the +Z/SAGT end wall. Check the logo is legible. Switch to Technical: the decal is not shown.
