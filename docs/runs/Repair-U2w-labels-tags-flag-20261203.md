Runner: Codex CLI gpt-6.2-sol / high, started by the orchestrator | Repair-U2w (U2-C51..C53): 3D label modes, Overall spare tags, SAGT-side house logo

Builder in F:\CODEX\EQ_MAINTENANCE. Lane B. Keep records short. Next free decision number: D-473.

User requests of 3 December 2026 (answers to the orchestrator's questions included):

U2-C51 Label modes (src/eq-web/src/qc/QcView.tsx, sceneIndex.ts, spareTags.ts, styles/u1/equipment-dashboard.css; restores D-215):
- The pressed Labels button (Key parts / Selection / Selected only) is hardly visible (white on the light tile, equipment-dashboard.css line ~74). Make the active button clearly visible (e.g. dark `--pa-ink` background, white text, like the Fleet filters `.pa .filters .seg > button[aria-pressed="true"]`) for the label group; keep the other model-bar segments consistent if they share the rule.
- Default stays Key parts.
- Selecting a single PART (scope 'part', or a workbook item / spare part opened from the tree, the right panel, the spare part status list or Jobs via focusPart) sets the label mode to Selected only, so only the selected part's name shows. Mechanism / sub / group / area selections keep the current mode. The user can still choose another mode afterwards; a later new part selection sets Selected only again.
- In Selected only the coral/amber Overdue / Due soon tags of other parts stay hidden (current withSpareTags behaviour).
- Reset returns to Key parts (already in reset(); keep it, also when a part was selected).

U2-C52 Overdue / Due soon tags in Overall:
- In Overall mode some overdue / due-soon parts get no tag because their parts are hidden inside the crane (spare tags use allowHidden: false) and/or the 30-label cap in viewerCore.layoutLabels drops them. In Key parts and Selection modes, every flagged part must show its tag in Overall as well as Technical: pin the tag at the hidden part's manifest location (allowHidden: true, the same anchoring as hidden mechanism labels; respect isolation), and do not let the 30 cap drop spare tags (spare tags are exempt from the cap or counted separately; declutter/leaders still apply). Clicking such a tag selects the part as today (Technical when needed). Applies to QC and RTG.

U2-C53 SAGT-side logo on the QC machinery house (assets/models/source/cict-j526a-sts/build.mjs ~line 622):
- Add the same CICT logo decal on the +Z (SAGT) end wall of the machinery house: same artwork, size, height and distance from the seaside wall as the existing -Z (gate house) logo, facing outward (+Z) so it reads correctly (not mirrored text), Overall mode only, new decal key (e.g. 'logo-cict-sagt'), estimated provenance noting it mirrors the gate-house logo on the user's instruction of 3 Dec 2026.
- Regenerate the QC model as the README describes (next draft revision), run the generator validation, tools/u1/find_floating_parts.mjs and model_diff.mjs (expect 1 added decal key, nothing else changed). Bring the new GLB/manifest into the app the way earlier model revisions were (artifacts/models, scene assets, DemoSeeder.Scenes / SceneAssets checksums, binding) so existing bindings and history stay valid; no position key changes. Document in the model README.

Boundaries: task LocalDB EqU2wU*, own ports, ArtifactsPath under tmp/; never the user's preview (5174/5180/5310/5312, MSSQLLocalDB databases, EqMaintenanceDisposable_Local, src/Cict.EqMaintenance.Api bin/obj/wwwroot); documents/ read-only; outputs/ unchanged; no network or secrets. No migration expected; if one is needed it is new and idempotent.
Checks: web vitest (update/add tests: part selection -> Selected only, mechanism selection keeps the mode, Reset -> Key parts, hidden flagged parts tagged in Overall, more than 30 labels keeps all spare tags), typecheck, lint, build; dotnet build + tests if any .NET file or the seeded model changed; model validation/floating/diff; tools/p11/equipment-layout.mjs. Screenshots at 1440 px into docs/evidence/Repair-U2w/screens/: label bar with active button, QC Overall with tags on hidden parts, a part selected (Selected only), QC SAGT end wall with the logo.
Records: D-473.. under "2026-12-03 Repair-U2w"; one IMPLEMENTATION_STATUS line at the top; docs/evidence/Repair-U2w/REPORT.md with the user's preview steps. Do not commit. Usage limit: write tmp/repair-u2w-handover.md and stop.
Final message: changes, files, model revision and diff, checks with counts.
