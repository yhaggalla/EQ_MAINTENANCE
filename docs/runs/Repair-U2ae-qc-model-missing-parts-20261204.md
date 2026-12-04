Runner: Claude subagent eq-build-opus-xhigh (Opus 5.5 / xhigh), started by the orchestrator (Claude agents only) | Repair-U2ae (U2-C64, U2-C65): QC model, parts for every workbook-list part and trolley travel clearance to the back reach

Builder in F:\CODEX\EQ_MAINTENANCE (branch main). Lane B: a new QC scene version. Next free decision number: D-538.

## Read first
- CLAUDE.md, the hard boundaries.
- docs/HANDOVER.md, the top sections.
- In docs/DECISIONS.md:
  - D-230..D-235: the QC list mapping. List rows without their own model part are shown at their unit.
  - D-446 (U2-C32): tags only on parts drawn in the model.
  - D-475: scene v2.
  - D-511..D-513: scene v3, catenary pose.
  - D-537: QC01 has 160 workbook-list positions without their own model node, now noVisual by default.
- docs/evidence/Repair-U2aa/REPORT.md and docs/evidence/Repair-U2ad/REPORT.md.
- Model source: assets/models/source/cict-j526a-sts/ (README, params.json, build.mjs, fitted-components.mjs, reference-components.mjs); tools/model-generator/.
- Drawings: "Drawings and manuals/As-bulit drawing/" (J526A*.pdf, drawing list) and "Drawings and manuals/Mechanical manual/". Read only, never edit.
- Register source: the 03_12 QC list (QC 341 parts x 14).

## User request (4 December 2026, verbatim)
- "go with option 2". Option 2 was to model the about 160 QC workbook-list parts that have no own part in the 3D model, so each gets its own shape, colour and Overdue / Due soon tag.
- Screenshot docs/evidence/Repair-U2ae/user-screens/qc01-trolley-backreach-blocked-20261204.png: "trolley cannot move to the back reach area as per this view.. check the drawings again and adjust it.."
- "ask questions and your recommendation if you cannot find the part location.. or for other issue.."
- Context screenshot: docs/evidence/Repair-U2ae/user-screens/qc01-few-tags-20261204.png.

## Step 1 (this run): survey only. No model or app changes.
1. **Missing parts.** List every QC workbook-list part (03_12 list) that has no own position node in scene v3 (`artifacts/models/cict-j526a-sts-scene/3/manifest.json`); the expected count is 160 for QC01. Check them all, not samples. For each part give:
   - list row, Mechanism > Major Assembly > Sub Assembly > name, and its current anchor;
   - the location from the drawings or manuals: sheet or page and item, or a ZPMC part number where shown;
   - the proposed geometry: a simple representative shape and size, and position (X / Y / Z in the README coordinate system);
   - confidence: drawing-measured, drawing-derived, estimated, or not found;
   - repeated parts (for example 1-4 or GH / SAGT, land / sea) and the numbering rule you would use, following D-231 / D-232 (corner order 1 land GH, 2 sea GH, 3 sea SAGT, 4 land SAGT) unless the list says otherwise;
   - which rows are not physical parts (for example oil changes, consumables or systems) and the representation you recommend for each, for example a hotspot or a part at the unit.

   Write the table as docs/evidence/Repair-U2ae/placement-plan.csv.
2. **Trolley clearance.** Find out from the drawings why the main trolley could not travel from outreach to the back reach in the model. The user's view looks from the back reach toward the water at the boom hinge and portal top, with the red box around the rear catenary trolley between the trolley rails. Check:
   - the main trolley envelope (width, height above the rail, headblock and spreader parked) along its whole travel;
   - every model part inside that envelope: the rear catenary trolley frame and cross members, the walkway crossing and stairs at the boom hinge, the portal-top platform, the beams and the rope rollers;
   - the real arrangement on the drawings: the trolley travel limits (J526A0000 / J526A2000 / J526A2200 / girder drawings), the catenary trolley frame height and shape (J526A220400 / J526A220500), and the height of the walkway crossing over the rails.

   Write a clearance report as docs/evidence/Repair-U2ae/clearance-survey.json: each clash, its source, and the proposed correction with its drawing source.
3. **Questions.** For every part you cannot place with confidence, and every other issue, give a short question to the user and your recommendation. Group similar parts so there are as few questions as possible.

Do not edit the model, the app, the records or the drawings in this step. Do not create LocalDBs unless you need one for the list; if you do, use EqU2aeS* and delete it afterwards.

## Final message
- Counts by confidence.
- The clearance findings.
- The numbered questions, each with your recommendation.
- The proposed plan for step 2: scene version 4; new nodes with stable `list.*` keys so the existing workbook positions bind by exact key; the catenary / trolley correction; the expected draw-call budget; the validator, floating-part and clearance checks; and the impact on bindings and demo seed. No RTG change unless you find a reason.

U2 NOT APPROVED.

## Step 2 (after the user's answers)
User, 4 December 2026, verbatim: "Accept all". This accepts the builder's recommendations Q1-Q13 in docs/evidence/Repair-U2ae/SURVEY.md, including Q1 Option A (the runway as drawn: the rails on the inner brackets at about 51.05 and the trolleys lowered by 1.37).

Build scene version 4 (draft revision 23) as proposed in SURVEY.md "Proposed step 2", working with the same builder.

### Model
- Add the 131 new `list.*` nodes and the 29 aliases.
- Make the Option A runway change:
  - geometry and bounds only, no key changes;
  - update the landmarks and validator, citing the drawing sources;
  - move the festoon platform, trim the stair landing and the busbar marker;
  - set both catenary trolleys' travel limits from J526A2200.
- Resolve Q2. Correct the swapped buffer limit-switch labels.
- **First cross-check the rail top** against the 45.0 lift and the 3,427 headblock upper limit (J526A0200). If the drawings contradict about 51.05, stop and report.
- Complete the cab back-reach sweep (X -56.43..-52.96).

### Checks
| Check | Target |
| --- | --- |
| Validator | Pass |
| Floating parts | 0 new |
| Clearance sweep, main / rear catenary / front catenary trolleys over their real travel | 0 clashes each |
| `meshStats` | ≤ 350 draw calls, ≤ 150k triangles |
| model_diff and mesh diff v3 -> v4 | Saved |
| `node tools/p03/check_bindings.mjs` | Pass |
| QC01 binding count against v4 (validate on a task LocalDB with the demo seed and the 03_12 QC import) | 0 workbook parts without their own node, D-499 parts excepted |
| .NET tests touching scenes / bindings / seeder (EQ_REQUIRE_SQL=1) | Pass |
| Web vitest for `qc/` | Pass |

Also make screenshots at 1440 px: overall, the back reach view from the user's screenshot with the trolley moved landside, and a few new parts.

### Demo seed
New demo QC bindings use v4. Active v3 bindings and their history stay valid.

### Records
- D-538.. under "2026-12-04 Repair-U2ae", with the user's decisions verbatim.
- One top line in IMPLEMENTATION_STATUS.
- A HANDOVER top section with the user's preview steps (register / promote v4, then Admin validate / activate for QC01).
- Update the model README.
- Return the REPORT text for docs/evidence/Repair-U2ae/REPORT.md in your final message.

### Boundaries
- Task LocalDB EqU2aeB* (create and delete); own ports; scratch under tmp/u2ae/.
- Never the user's preview; documents/, outputs/ and "Drawings and manuals/" are read only.
- No commit. Do not edit CLAUDE.md / AGENTS.md.
- **U2 NOT APPROVED.**
