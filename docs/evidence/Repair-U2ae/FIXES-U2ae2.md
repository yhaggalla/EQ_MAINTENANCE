# Repair-U2ae2: fixes of the Repair-U2ae focused review (L1-L4) · 5 December 2026

| | |
| --- | --- |
| Builder | Claude subagent eq-build-opus-xhigh (claude-opus-5-5, xhigh) |
| Review | [review-20261205.md](review-20261205.md): PASS with Low L1-L4 and notes |
| Lane | B (scene geometry, repository tests) |
| Records | D-546..D-550; top line in IMPLEMENTATION_STATUS; top section in HANDOVER; model README |
| Checks | [checks-u2ae2.txt](checks-u2ae2.txt) |
| Saved by | The orchestrator, from the builder's final message |

The scene stays **version 4** (not registered yet), regenerated as revision **24**. Keys are unchanged: 553 nodes, 0 added, 0 removed, 0 identity changes. **U2 NOT APPROVED.**

## L2: rail head (D-546)
- **Drawings.** The drawing vectors of J526A0100 Z1-Z1 and Y1-Y1 put the rail support beam top (the inner bottom bracket) at 537 above the box underside in both sections, with the drawn rail head at 630.
  - J526A0104 A-A / B-B gives a ZGD190 pad of 8 plus an A75 rail of 85: 537 + 93 = 630.
  - So the 555 used in Repair-U2ae was the seat, as the reviewer thought.
- **Rail.** `trolleyRailTopAboveGirderUnderside` is now 630 (drawing-derived). The rail head is at 51.130, 75 higher.
- **On the rail.** Everything that rides on the rail moves up 75 rigidly (158 nodes):
  - the rails and clips;
  - the main trolley and both catenary trolleys;
  - the rope runs on the runway;
  - the tail and boom-tip rope equipment;
  - the trolley limit switches.
- **Cab.** The cab hangs from the trolley, so it rides on the rail and keeps the J526A0200 3285 between rail and floor.
  - Its floor is at 47.845, exactly the J526A5100 third elevator landing (47845), which is the cab boarding level. `cabinFloorElevation` is now 47845 measured; it was 47800 estimated.
  - The cab moves +45 (19 nodes). The hanger frame stays 505 under the rail.
  - New generator checks: rail minus cab floor is 3285, and the cab floor equals the landing.
- **Tail platform.** The deck rests on 40 bearers on the box tops, clear of the rear catenary trolley.

## L3: rope runs (D-547)
- **Hold-down idlers** (J526A2100 Detail IV; dia 160, estimated):
  - under the backstay-foot cross member: the main hoist drum runs and the landside trolley-rope runs;
  - under the landside upper portal beam: the seaside trolley-rope runs.
  - The runs then stay under the girder and boom top lacing and cross members as far as their sheaves.
- **Hoist drum-run lanes** at |z| 2.04 / 2.24, between the catenary sheaves and the catenary roller boxes. They pass the rear catenary trolley at its back-reach limit, then enter the tail sheave planes.
- **Rope openings** where the ropes pass:
  - the machinery-house end walls and floor;
  - the girder-tail end frame;
  - the tail cross beam;
  - the apex deck and its end rail;
  - the boom Z3 member;
  - the TLS anchor support.
- **Result.** The reviewer's `ropes.mjs` finds **0 rope crossings of structure** (r23: 12 pairs). Against every non-rope node there is no new pair, and 16 fewer.

## Proximity switches (D-548)
`trolley.limit.proximity-switches.1/.2` now sit on the rail support beam beside the rail. They were on the box top, 1.25 m above the rail.

## L4: tests (D-549)
New test `RepairU2ae/QcSceneV4MoveTests`:
- **QC01 move.** A v3 default binding with 160 noVisual parts moves to v4:
  - ok, 310 exact, 30 alias, 0 unaccounted, 0 errors;
  - 341 of 341 workbook parts on a node;
  - the v3 bindings are superseded;
  - a repeat QC import is "unchanged".
- **D-544 skip branches:**
  - an Admin noVisual note is kept;
  - B4: a node of another sub mechanism is skipped;
  - B5: a node already bound is skipped.

## L1: records (D-550)
- HANDOVER and IMPLEMENTATION_STATUS are corrected: Repair-U2ae was committed as `6a8f4f8`, and the review's full suite was 481 (480 passed, 1 opt-in skip).
- `equipment-layout.mjs`, and the reconcile guard it calls (`qc-register-reconcile.mjs`), now accept `EqU2ae*` instance names. The probe was run.
- The EqU2aeB folder is removed. EqU2ae2B was deleted after the run.
- The CLAUDE.md / AGENTS.md status line is updated by the orchestrator at commit time.

## Checks
| Check | Result |
| --- | --- |
| Validator | 26/26 |
| Floating parts | 0 |
| Checksums | 19/19 |
| Draw calls / triangles | 302 / 101,572 |
| Model diff r23 -> r24 | 0 added / 0 removed / 191 changed / 0 identity changes |
| `check_bindings` | 11/0 |
| Builder travel sweeps | 0 / 0 / 0 / 0 clashes |
| Reviewer `mysweep.mjs` | Designed contacts only (same categories as r23) |
| Reviewer `ropes.mjs` | 0 rope crossings of structure |
| Full .NET suite (`EQ_REQUIRE_SQL=1`) | 482 tests: 481 passed, 1 opt-in skip, 0 failed |
| QC01-QC14 on v4 | 341/341 workbook parts on a node |
| Web | vitest `src/qc` 65/65, `src/admin` 7/7; typecheck 0; lint 0 |
| Layout probe | 27 PASS; v4 branch 28 PASS (QC01 on scene version 4 in the running app) |

The full suite ran before the decision numbers in the source comments were renumbered. The builder rebuilt the pre-renumber version (all 5 saved hashes matched) and diffed it: the regenerated GLB is byte-identical, and the manifest differs only in 4 decision-number strings.

The optional `EQ_U2W_SCREEN_DIR` probe branch fails at its first step: QC01 has 99 Overdue / Due soon parts and only 76 tags fit the home view. This is recorded since Repair-U2aa and not caused by this repair.

Screenshots are in [screens-u2ae2/](screens-u2ae2/).

## Open
- Inside the house, the landside trolley-rope drum run passes hoist machinery (simplified drum layout, not structure).
- The optional U2w probe branch: 99 flagged QC01 parts, 76 tags fit the view (pre-existing since Repair-U2aa).
- The 30 aliases, four reclassifications and estimated positions are for the walkthrough.
- The rear catenary trolley display pose (D-512) is unchanged.
- A focused re-check is recommended.
