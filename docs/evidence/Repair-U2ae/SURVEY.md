# Repair-U2ae step 1: survey of missing QC model parts and trolley clearance · 4 December 2026

| | |
| --- | --- |
| Builder | Claude subagent eq-build-opus-xhigh (Opus 5.5 / xhigh) |
| Mode | Survey only: no model, app or records change |
| Run prompt | [Repair-U2ae-qc-model-missing-parts-20261204](../../runs/Repair-U2ae-qc-model-missing-parts-20261204.md) |
| Saved by | The orchestrator, from the builder's final message |

Outputs:
- [placement-plan.csv](placement-plan.csv): 160 rows, 25 columns.
- [clearance-survey.json](clearance-survey.json).

Scratch work is in `tmp/u2ae/`. **U2 NOT APPROVED.**

## Classification
The QC01 workbook list (341 rows) was checked against the scene v3 manifest:

| Result | Rows |
| --- | --- |
| Own model node | 172 |
| Remapped to a node (D-503) | 9 |
| Missing a node | 139 |
| No mapping (random position keys) | 21 |

The last two groups, 160 rows, need a model part.

## Counts by confidence

| | Measured | Derived | Estimated | Not found | Total |
| --- | --- | --- | --- | --- | --- |
| Alias to an existing v3 node | 0 | 1 | 28 | 0 | 29 |
| Carved out of v3 geometry | 1 | 18 | 8 | 0 | 27 |
| New merged-mesh node | 0 | 1 | 4 | 1 | 6 |
| New primitive instance | 0 | 23 | 65 | 10 | 98 |
| **Total** | **1** | **43** | **105** | **11** | **160** |

- **Aliases:** the 21 rows without a mapping are aliases, mostly land / sea wheel brakes 01-08 (rows 180-187 and 190-197).
- **New nodes:** 131, keyed with the exact `list.*` keys.
- **Not found:** rows 33, 64, 163, 189, 244, 249, 260, 267, 268, 301 and 310.

## Trolley clearance
**Root cause.** v3 places the trolley rails on top of the girder boxes, with the rail top at 52.42 (simplification U-19 / U-28). The drawings place the rails on brackets on the inside bottom of the girder boxes, with the rail top at about 51.05, so the trolleys run through an open passage:
- J526A0100 (view B, C-C / D-D, Y1-Y1, Z1-Z3);
- J526A0104 (rail support beam);
- J526A220400 F-F (anti-lift rollers under the rail plate).

That passage runs under the top cross beams, both portal upper beams (underside about 53.0) and the machinery-house floor (about 53.4, J526A3000 B-B). In v3, all of these sit in the trolley path.

**The user's view.** Going landside, the rear catenary trolley first hits the waterside portal upper beam. v3 draws that beam as a solid box from Y 51.15 to 53.69, so it cuts through the catenary trolley's wheels, bearings and sheaves 7 / 8. The main trolley is blocked by the boom bottom lacing and the boom-block side plates, then by the same beam. The walkway crossing and the portal-top platform are not in the path.

**Clashes found** (64 across the main, rear catenary and front catenary trolleys):

| Group | Count | Cleared by |
| --- | --- | --- |
| Portal beams, house, hoist equipment, A-frame braces, lacing and others | 48 | Option A |
| Festoon / cab platform at the back reach, stair landing, busbar marker | 3 | Their own fix |
| Beyond the rear catenary trolley's estimated travel limit | 6 | No change needed |
| At the front catenary trolley's display pose | 7 | Question 2 |

**Other findings:**
- The `gantry.buffer.limit-switches.1` / `.2` labels are swapped against their Z positions.
- The catenary trolleys' travel limits are not modelled.

## Questions for the user (builder's recommendations)
1. **Runway: Option A (recommended), the as-drawn arrangement.**
   - Girder boxes outboard, rails on the inner brackets at about 51.05, cross members on the box tops, portal beams above the girders.
   - The trolley, both catenary trolleys and the rope runs move down 1.37 m; the cab stays at about 47.8.
   - No key changes.

   Option B would cut openings at the v3 rail height; that is not true to the drawings.
2. **Front catenary display pose:** re-read J526A2000 detail I and J526A2200 and trim the estimated boom-tip envelopes. If that is not enough, park the trolley slightly landside.
3. **Representation rules (43 rows):**
   - one shape for a set of identical pieces;
   - internal parts shown as a marker on their housing;
   - oil and consumable rows linked to the existing oil-change markers;
   - estimated positions accepted.
4. **Duplicate rows:** link rows 165 and 199 to the unbound HPU and anti-creeper oil-change markers; place row 189 on the landside station.
5. **Landside anti-creeper station (row 244):** mirror the seaside unit on the landside sill beam, SAGT side.
6. **Transformer internals (rows 170-179):** a typical cast-resin layout, with the enclosure drawn as an open frame.
7. **Cab SCR drive group (rows 61-65):** the 600 x 1800 reel-control panel is used as the drive panel, with the boards on its door and the braking resistor outside the cab's rear wall.
8. **GCR drive panel, resistor and feed point (rows 267, 268, 260):** placeholders in the electrical room, plus a ground-level junction box for the feed point.
9. **Parts not found:**
   - row 28: idler on the trolley frame's landside end beam;
   - row 33: sheave cover over the side B sheaves;
   - row 163: inner boom sheave on the centreline at Z2;
   - row 310: E-brake 2 on the drum disc rim;
   - row 340: roller system on the rear catenary trolley;
   - row 249: move `limit-switches.1` instead of adding a part.
10. **Rows overlapping existing parts:**
    - row 34: wheel and axle carved out of existing geometry;
    - row 35: bearing on the inner housing;
    - row 36: pillow blocks as instances;
    - row 37: linked to `trolley.frame`;
    - row 296: linked to the existing tail sheave.
11. **Numbering (48 rows):**
    - boom-tip sheaves from the GH side;
    - boom blocks in D-231 order;
    - wheel brakes 01-08 from GH;
    - motor brake N on motor N's drive;
    - the SCR / GCR motor 1 / 2 assignment;
    - joystick left = -Z;
    - buffer limit-switch labels swapped to match their position.
12. **Hotspot overlaps (rows 113, 288, 290, 291):** keep the `emergency.drive.main` and `trolley.skew-system.main` hotspots, shrunk around the new parts.
13. **User-added parts (D-499):** they stay at their unit; they can be placed later with the Admin scene binding.

## Proposed step 2
- **Scene v4 (draft revision 23):**
  - 131 new nodes keyed with the exact `list.*` keys;
  - 29 aliases through `modelPartKey`;
  - Option A for the runway;
  - fixes for the platform, stair landing and marker;
  - travel limits for both catenary trolleys.
- **Budget:** about 300 of 350 draw calls; about 111k of 150k triangles.
- **Checks:** validator, floating parts, a clearance sweep with 0 clashes over each trolley's real travel, and the mesh / model diff from v3 to v4.
- **After the build:** register and promote v4 as for v3. QC01 should have 0 Excel parts without a shape, apart from user-added parts. No RTG change. Focused independent review.

## Still to check in step 2
- The rail top of about 51.05 is scaled from J526A0100. It must be checked against the 45.0 m lift to the spreader underside and the headblock's upper limit, 3,427 below the rail (J526A0200).
- The catenary trolleys' travel limits must be read from J526A2200.
- The sweep of the cab's back-reach end (X -56.43..-52.96) is not complete.
