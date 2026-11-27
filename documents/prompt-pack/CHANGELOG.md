# Prompt pack changelog

## Version 2.4 amendment 27 November 2026

On the user's instruction (D-418): Master control adds "Change lanes". Small changes (Lane A) are checked only in the adjusted part and documented with one decision entry and one status line; major changes (migrations, contracts, auth, evidence, imports, Portal) keep the full Repair process; one full independent review runs before the U2 approval. Phase IDs, model profiles, requirements and acceptance cases are unchanged.

## Version 2.4 21 November 2026

Documentation-only SOW V2 revision 8 on the user's instruction ("Yes, update them", 21 November 2026). It registers the accepted U1 refinements already in the U1 prototype: U1-C64 / D-212 restrained Isolated-card background pulse (the only card motion); U1-C86 / D-237 Fleet card Overdue n spare-part tag; U1-C87 / D-238 fifth Fleet KPI Spare parts overdue and the RTG heading "Rubber-tyred gantry cranes (RTG)"; U1-C88 / D-239 no FAC Dashboard Completed KPI card; U1-C89 / D-240 QC equipment page in interactive 3D only (saved Flat links open 3D), Mechanisms panel collapsed by default, Excel items only checked by default, Specs/History on Spare part status cards.

Updated: SOW V2 Markdown/Word (header, 4, 4.1, 4.7, 4A, 5.5, 7, 8, new 9.7), README, APPROVED_REQUIREMENTS (scope notice, S02, S07, S27, sections 1, 2 and 7), ACCEPTANCE_CHECKLIST (AM03, AM08, AM09, AM10, FDB01; still 97 active cases), Bootstrap, Master control and the P01B, P02B, R02B, P09 and P12 blocks, a revision-8 note in MANAGEMENT_SCOPE_REVISION_20261028.md (matrix kept as recorded) and QC_3D_MODELLING_BRIEF. The revision-7 implementation gate now records the user's 28 October confirmation. Phase IDs, the 27 model profiles, S01-S29 and reference data are unchanged. U1 remains NOT APPROVED; no phase advanced.

Same-day amendment (D-243, user decision "Change requirement" after the R02B finding F1): the expandable spare-part line (U1-C78) replaces the Specs action; replaced parts keep History. SOW 4.1/9.7, README, S07 and AM08 updated.

## Version 2.3 28 October 2026

Documentation-only U1-C63, SOW V2 revision 7: EQ & FAC Asset Management; remove CMMS/daily EQ work/sync/source/automatic/card blinking; exactly persistent manual Ready for OPS/Isolated and Long term isolated EQ category; Spare part status first/default among three crane tabs; three EQ Jobs tabs without Daily work; four rearranged Fleet KPIs. Retain FAC cycles/motion/TV, manual EQ work/spares/history, IDs/routes/permissions.

Reconcile active prompts/contracts/SOW copies and records. Repurpose S20/S21/P07B with stable profiles. ZM01-ZM08 retired; AM01-AM11 added, 97 active cases. Refresh manifest and new 2.3 ZIP; old entries/packages remain historical. Implementation awaits user confirmation; U1 unapproved, no phase/runtime change.

## 2.2 | 24 October 2026 | SOW V2 revision 6 management feedback handling

Accepted EQ/FAC management feedback is normal U1 refinement work and is retained after the temporary presentation is removed. Login/Portal feedback is deferred to actual integration in P05/relevant later phases. Add an initially empty management feedback register, trace each accepted request to its requirements, checks and cleaned checkpoint, and record the user's decision on new scope. TD07-TD08 now verify selective removal plus retained refinements; exact equality to the initial commit applies only if no accepted app changes exist. Never restore an old whole file over accepted app changes. B-23 / D-204 supersede the earlier strict restoration interpretation. No runtime implementation or U1 approval is introduced.

## 2.1 | 24 October 2026 | SOW V2 revision 5 temporary management walkthrough

- Add U1-T01, a temporary local Portal login/launcher presentation at port 5312: blank/arbitrary credentials always proceed; UMMS, PayPrep and Safety are inert cards; the new EQ & FAC Maintenance card enters the unchanged prototype default.
- Add TEMP01-TEMP06 and eight separate TD01-TD08 checks with build/removal prompts in `TEMP_MANAGEMENT_WALKTHROUGH.md`. Runtime implementation is not part of this documentation update.
- Pin the app baseline to `8303f8b8a55f41983bdcc77363ddbf13d2892383` through U1-C58. Before U1 approval, remove every temporary screen/asset/hook/flag/state and prove baseline runtime restoration/direct app entry. Keep documentation/evidence history.
- Preserve all permanent V2 roles, real authentication/Portal integration and EQ/FAC workflows. No Portal source edits, live-app links, user administration or production work. Keep the 18 build phases, six reviews, 27 profiles, S01-S29 and 94 permanent acceptance cases.
- Update SOW copies, requirements, Master control, run-order guidance, acceptance notes, UX/Portal plans, decisions, status and handover. Refresh manifest and package as a new version; older ZIPs stay historical.

## 2.0 | 22 October 2026 | SOW V2 revision 4

The user confirmed SOW V2 revision 4 (`documents/SOW_V2.docx`, same text in `documents/SOW_V2.md`) and the facility job list `documents/Facility- Dashboard.xlsx`. Their decisions are recorded in `APPROVED_REQUIREMENTS.md` section 1.

| Area | Change |
| --- | --- |
| Requirements | Version 2.0. S03, S07, S08, S09 changed; S18-S29 added (sections, Access matrix, ZMMS, automatic status, spare parts, FAC list, cycles, progress, pictures, FAC Dashboard, FAC Jobs, export). New sections 4.2 (Access), 5A (ZMMS and automatic status), 5B (spare parts), 6A (FAC). Four roles; display name "EQ & FAC Maintenance"; technical code unchanged |
| Run order | New phases P01B (V2 contracts), P02B (V2 prototype) and R02B (their review) before U1, so U1 reviews the QC model and the V2 prototype together; P07B (ZMMS) after P07; P08B (FAC jobs) after P08. P00-P03, R01 and R02 stay valid |
| Prompts | Bootstrap lists SOW V2 and the facility list and the settled V2 decisions; Master control adds the ZMMS boundary (only P07B contacts ZMMS; account never requested, committed or printed) and V2 invariants; P04-P06, P09-P13, R03-R05 extended for four roles, the Access matrix, FAC and ZMMS; P07 covers special jobs and spare parts; P08/P10 move history from the crane view to the EQ Jobs tab |
| Acceptance | 94 cases: ACC01-05, ZM01-08, SP01-04, FAC01-12, FDB01-06 and HIS06 added; AUTH03, JOB02 and VIS03 adjusted; demonstration steps 9-12 added |
| Reference | `reference/fac-job-list.json`: normalised seed of the 111 sheet rows (114 jobs), frequency list and known source issues |
| Model brief | Version 1.1: right panel shows current state; history opens in the EQ Jobs tab |
| Profiles | 27 profiles (P01B, P02B, R02B, P07B, P08B added) |
| Runner | `tools/extract-phase.ps1` accepts the B phases; the `/eq-phase` map and run order are updated |

## 1.2 | 21 October 2026 | Pre-implementation review

Reviewed the SOW, requirements review, every pack document and the reference data against each other. The mechanism catalogue parsing, drawing register and parameter observations were re-checked and are unchanged.

Decisions confirmed by the user and recorded in `APPROVED_REQUIREMENTS.md` section 1:

- No EAM/Maximo work-order reference field or synchronisation in stage 1.
- No bulk import of historical work. History starts at go-live; earlier work can be entered manually as completed jobs with past dates.
- QC main-part positions are derived from the as-built drawings and confirmed by Admin before any history is recorded.
- EQ Team can cancel uncompleted jobs they created, with a reason. Admin can cancel any uncompleted job. Only Admin corrects or reopens completed work.

Changes:

| Area | Change |
| --- | --- |
| Requirements | Added the four decisions; cancellation is now required (was an optional default); status changes need a reason for Breakdown and Maintenance and may link a job on the same equipment; fleet and equipment views show time in current status from recorded history; drawing-derived position template needs Admin confirmation |
| Run order | Added user checkpoints U1 (prototype and QC model, after R02) and U2 (working-app walkthrough, after P11). Approval is recorded in `docs/DECISIONS.md` |
| Prompts | Bootstrap reads AGENTS.md or CLAUDE.md and lists the new settled decisions; P06 adds the reviewable position template; P07 adds cancellation and status-reason rules and tests; P09 shows time in status; R02 and P11 hand over to U1/U2; Repair no longer re-runs its own review; Resume checks U1/U2 approvals |
| Acceptance | JOB12 is now required (EQ Team/Admin cancellation rules); added JOB13 (status reason, related job, time in status). 58 cases |
| Runner | README and run instructions point to the Claude Code runner (`/eq-phase`, `tools\run-phase.ps1`) |

Open source facts, unchanged and still to be settled by the user when convenient: the gantry speed (46 m/min on J526A00 vs 45.5 m/min on J526A0600), the real equipment register, and which current QCs the J526A drawing family covers.

## 1.1 | 21 October 2026

Added per-phase Codex and Claude model/effort recommendations.

## 1.0 | 21 October 2026

Initial pack.
