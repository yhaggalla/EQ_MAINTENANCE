# CICT EQ & FAC Asset Management prompt pack

Version 2.4 | 21 November 2026 | SOW V2 revision 8 | U1-C63 with U1-C64 and U1-C86..C89

Management's eight changes (U1-C63) were confirmed and are implemented in the U1 prototype; revision 8 records the accepted refinements U1-C64 and U1-C86..C89. U1 remains IN PROGRESS / NOT COMPLETE / NOT APPROVED; P04/P05 Not started. Existing review PASS results apply to earlier snapshots.

## Current scope

- Display EQ & FAC Asset Management; retain eq-maintenance technical paths/roles and stable equipment/part/work/history identities.
- Remove all CMMS/daily EQ maintenance integration, sync messages/settings/controls, automatic status and equipment-card blinking; the only card motion is the restrained Isolated-card pulse (U1-C64). No phase contacts CMMS or needs its account.
- Exactly Ready for OPS and Isolated, initialized explicitly and manually updated with persistent audit/history. Long term isolated EQ replaces Breakdown category; no timer threshold, Maintenance or Unreported current status.
- QC equipment page in interactive 3D only (no Flat view; saved Flat links open 3D); Mechanisms panel collapsed by default; Excel items only checked by default. Crane tabs: Spare part status first/default, Projects/Special, Technical; each spare part is one line that opens to its current record, and replaced parts offer History (D-243). EQ Jobs: Projects/Special, EQ status, Spare parts condition; no Daily work.
- Five Fleet KPIs: Active equipment, Ready for OPS percentage, Ready for OPS count, Long term isolated EQ count, Spare parts overdue (selecting it shows equipment with overdue parts); active cards show an Overdue n tag; rearrange responsively with retained type summaries/filters. The FAC Dashboard has no Completed KPI card.
- Retain EQ/FAC roles/Access, manual EQ work/progress/replacements/spares/technical/history, FAC inspection/service cycles/progress/photos/moving dashboard/reduced motion/TV, QC-first staging and synthetic-data boundaries.

Complete change matrix and confirmation/initialization/legacy-history rules: [management scope revision](MANAGEMENT_SCOPE_REVISION_20261028.md).

- U2-C05 and U2-C08 use a guarded development register of 67 U1 asset codes and a separate `seed-demo` command for U1 EQ and FAC work data. See [local development](../../docs/LOCAL_DEVELOPMENT.md).

## Run controls

Read [requirements](APPROVED_REQUIREMENTS.md), [implementation prompts](EQ_MAINTENANCE_IMPLEMENTATION_PROMPT_PACK.md), [acceptance](ACCEPTANCE_CHECKLIST.md), [model guide](MODEL_AND_EFFORT_GUIDE.md) and current project records. One phase per run, after its gates. Bootstrap/Master apply to extracted phases; Resume repeats the confirmation gate.

Retain 18 build prompts, six independent reviews and 27 model profiles. Repurpose P07B to CMMS removal/manual-status verification; S20/S21 retain IDs with revised scope. Retire ZM01-ZM08 and add AM01-AM11: 97 active permanent acceptance cases (94 - 8 + 11), all specified for future working-app acceptance. Eight temporary TD cases stay separate.

## Open U1 checkpoint

After user confirmation, perform the affected prototype Repair, verify requested outcomes and retained flows, obtain fresh independent review, then resubmit U1. No P04 until explicit U1 approval in DECISIONS.md. Remove temporary login/launcher and verify TD07-TD08 first; retain accepted app refinements. [Temporary walkthrough](TEMP_MANAGEMENT_WALKTHROUGH.md) BUILD is historically complete; removal pending. Old hashes/labels remain historical. Portal feedback stays deferred to actual P05 integration.

## Package records

[Changelog](CHANGELOG.md), [validation](PACK_VALIDATION.md), PACK_MANIFEST.json, [QC brief](QC_3D_MODELLING_BRIEF.md) and unchanged source reference data accompany the pack. SOW V2 Markdown/Word copies are synchronized. Original SOW/workbook/drawings, historical ZIPs/evidence/exact prompts remain protected; historical zmms.lk URLs unchanged. No external service is accessed.
