# CICT EQ & FAC Asset Management approved requirements

**U2-C06 (25 November 2026, D-386/D-387; U2 not approved).** See the U2-C06 addendum in SOW V2 for the critical actions and exceptions. Engineering hierarchy and approvals are app-local and must not change Portal roles, tokens, access ceilings or G1. Approvals are scoped to the item's section (or Engineering-wide for HOD/Admin), pending until an independent approver acts, and atomic with the original version-guarded command. Already-authorized actors at approval level apply with reason and self-authorised audit. Show pending on the unchanged live value and a count on the Approvals inbox; permit reasoned rejection and requester withdrawal.

**Current scope:** SOW V2 revision 8 (U1-C63 with the accepted refinements U1-C64 and U1-C86..C89) supersedes every conflicting earlier CMMS, three-status, Unreported, blinking, four-KPI, Flat/3D and crane Maintenance-tab rule. The user confirmed implementation of revision 7; the U1 prototype implements revision 8. U1 remains NOT APPROVED.

Version 2.4 | 21 November 2026 | SOW V2 revision 8 | Accepted U1 refinements registered; U1 NOT APPROVED

## 1 Purpose and authority

Build a separate Engineering Portal application, displayed as **EQ & FAC Asset Management**, with two main sections:

- **EQ**: management sees fleet readiness; the EQ Team records special (major) repair and replacement work against equipment and its components, corrects the operational status and keeps the condition of major spare parts. CMMS/daily maintenance integration is removed; exactly Ready for OPS and Isolated are manually maintained and persist until another authorized manual change. A selectable QC model connects the visual equipment to the same records used in the mechanism tree.
- **FAC**: facility maintenance (electrical, mechanical and civil inspections and services across the terminal). The FAC Team updates progress on a master job list; management follows it on a constantly moving dashboard.

This contract combines the supplied SOW (V1), SOW V2 revision 8 (revision-7 management changes confirmed and implemented, plus accepted U1 refinements), the user's mechanism table, the facility job list, the engineering references, and the user's answers. It is not a request to reproduce every fabrication parameter or operate physical equipment.

Authority order: later explicit user instructions; the confirmed decisions below; SOW V2 (`documents/SOW_V2.docx`, same text in `documents/SOW_V2.md`) over SOW V1 where they differ; supplied mechanism source and facility job list; drawing observations; documented technical defaults in this pack. Where the SOW's broad all-equipment illustration differs from the confirmed staging, the confirmed staging wins. Never reinterpret legacy notes in the Portal repository as current deployment evidence.

The five confirmed decisions are:

| Decision | Confirmed choice |
| --- | --- |
| Stage 1 | QC and draft RTG interactive 3D (U2-C07, D-388); QC, RTG and ES in the equipment register and fleet dashboard |
| Integration | Separate app using existing ENG Portal authentication, roles, SQL Server technology and IIS application patterns |
| Work permissions | EQ Team creates and completes jobs; Admin manages and corrects them; retain history; no extra completion approval |
| Classification | Preserve codes; no main 10; 048 and 063 inactive; 061 Spreader; 062 Headblock; applicability configurable by equipment type |
| Models | Create simplified models from drawings, with accurate overall shape, major assemblies and simplified internal drill-down |

Four further decisions were confirmed on 21 October 2026 during the pre-implementation review:

| Decision | Confirmed choice |
| --- | --- |
| EAM/Maximo link | None in stage 1: no work-order reference field and no synchronisation. Jobs are standalone app records |
| Historical data | No bulk import. History starts at go-live; earlier work may be entered manually as completed jobs with past business dates |
| QC main parts | Derive the initial QC main-part positions from the as-built drawings; Admin reviews and edits the list before any history is recorded |
| Job cancellation | EQ Team can cancel uncompleted jobs they created, with a reason; Admin can cancel any uncompleted job; only Admin corrects or reopens completed work |

SOW V2 decisions, confirmed on 22 October 2026 (SOW V2 section 9). Where they differ from the rows above, they win:

| Decision | Confirmed choice |
| --- | --- |
| Sections | Two main sections, EQ and FAC, with a section switch; display name "EQ & FAC Asset Management"; technical identifiers stay `eq-maintenance` |
| Roles | Main roles assigned in the Portal: Admin, Management, EQ Team and the new FAC Team. Feature access (tab visibility and optional rights) is adjusted in app Admin under the role ceilings |
| FAC master list | Admin manages it; Admin can grant that right to FAC Team. Seeded once from `documents/Facility- Dashboard.xlsx` with a reviewable preview; blanks are imported and completed in Admin |
| FAC frequencies | Tri-annually = every 4 months; bi-annually = every 6 months; the user picks the frequency from an Admin-maintained list when adding a job; next due counted from the actual completion date, for recurring jobs only |
| FAC daily checks | One-tap "Done today" / "Done this week" for daily and weekly jobs |
| Management | Read-only in both sections; tab visibility adjustable in Admin |
| EQ Jobs tab | Projects/Special jobs, EQ status, Spare parts condition; no Daily work. Crane tabs: Spare part status first/default, Projects/Special, Technical; history stays in Jobs |
| CMMS removal | No connector, external account, sync, mappings, daily EQ jobs, automatic status or equipment-card blinking remains (the restrained Isolated-card pulse of U1-C64 is the only card motion); historical URLs stay unchanged |
| Manual EQ status | Exactly Ready for OPS and Isolated; explicit initial/user changes, actor/time/reason/history, no expiry or automatic update |
| Spare parts | Admin selects which part positions are major spare parts; next predicted replacement = replaced date + expected life in months; Original parts count from the equipment commissioning date |

## 1A Temporary pre-U1 management presentation

The user's 24 October 2026 request adds SOW V2 revision 6 section 2A only: Portal-style login at `http://127.0.0.1:5312/`, blank/arbitrary credentials accepted without validation, Portal-style launcher with the three existing cards as placeholders and a new EQ & FAC Asset Management card opening the unchanged prototype default. Portal administration, users, roles, passwords and real app/auth connections are outside this temporary work; the Portal repository stays read-only.

`TEMP_MANAGEMENT_WALKTHROUGH.md` defines TEMP01-TEMP06, TD01-TD08 and the build/removal prompts. Use `8303f8b8a55f41983bdcc77363ddbf13d2892383` through U1-C58 as the initial reference. Remove only temporary entry screens/assets/hooks/state **before recording U1 approval**, preserving all accepted EQ/FAC refinements. TD07-TD08 must prove full removal and direct app entry. U1 reviews the cleaned initial app plus accepted EQ/FAC refinements; login/Portal feedback is deferred to P05. See `docs/MANAGEMENT_FEEDBACK.md` in the EQ workspace. These temporary IDs are separate from S01-S29 and the 94 permanent acceptance cases. The permanent authentication, Admin and P05 requirements below still apply. Current status is documentation only; temporary build and removal checks are NOT RUN.

## 2 Scope and acceptance identifiers

| ID | Required result |
| --- | --- |
| S01 | Configurable QC/RTG/ES equipment register, model families and active/retired state |
| S02 | Fleet overview with type/search filters, current manual status, recorded duration and five KPIs: Active equipment, Ready for OPS percentage, Ready for OPS count, Long term isolated EQ count, Spare parts overdue (selecting it shows equipment with overdue parts; active cards show an Overdue n tag); no sync/source controls; no card blinking except the restrained Isolated-card pulse (U1-C64) |
| S03 | Exactly two operational statuses: Ready for OPS and Isolated; all initial/subsequent selections manual and persistent; no Maintenance or Unreported current state; Long term isolated EQ names the Isolated category |
| S04 | Authenticated, selectable QC overview model with named major assemblies, orbit/pan/zoom and reset/fit controls |
| S05 | Equipment -> main mechanism -> submechanism -> main part navigation, with the same selection accessible through a tree |
| S06 | Overall and Technical modes; Technical mode reveals useful simplified internals and verified specifications |
| S07 | Crane current-state tabs: Spare part status first/default, Projects/Special, Technical; remove Maintenance/daily-job panel; QC page in interactive 3D only (saved Flat links open 3D), spare-part lines that open to the current record with History for replaced parts (D-243), and scoped Open in Jobs; no work history in crane view |
| S08 | EQ Jobs: Projects/Special jobs, EQ status and Spare parts condition with scoped history; remove Daily work/daily imported jobs and their filters, badges, links and export |
| S09 | Admin/EQ Team create/progress/complete permitted Projects/Special repair/replacement work, explicitly update either operational status and maintain spare-part condition; no job event changes equipment status |
| S10 | Admin manages equipment, applicability, mechanisms, parts, model bindings and specifications, and makes audited corrections |
| S11 | Management is read-only across fleet, equipment details and permitted work evidence |
| S12 | Separate equipment-specific part positions and replacement events; retain previous installations/history |
| S13 | Auditable status transitions and material job/replacement changes, safe concurrent edits and atomic completion |
| S14 | Source-linked major technical parameters and authenticated access to supporting drawings/photos |
| S15 | Central Portal sign-in, explicit app/role registration, appropriate local profile provisioning and same-origin routing |
| S16 | Responsive, keyboard-accessible normal workflows with a useful non-3D fallback |
| S17 | Testable local implementation, reproducible model assets, measured performance and a reviewable release package |
| S18 | Two main sections EQ and FAC, shared Admin, permitted per-section tabs and last-used landing; display EQ & FAC Asset Management; preserve technical routes and role identifiers |
| S19 | Feature-permission matrix in Admin > Access: per-role tab visibility and optional rights within the Portal role ceilings, enforced on the server, audited |
| S20 | CMMS and daily EQ maintenance integration withdrawn: remove connector, account/configuration, schedules, mappings, sync controls/messages, imported daily jobs and exports, automatic status and equipment-card blinking throughout the app |
| S21 | Persistent manual two-status workflow with explicit initialization, authorized change, reason/actor/time/history, recorded duration, concurrency and no expiry/automatic source; legacy values require explicit review with history retained |
| S22 | Major spare-part condition register per equipment: Original/Replaced, brand, model/part no., serial, replaced date, expected life, next predicted replacement, due-soon/overdue flags, change history |
| S23 | FAC master job list with the short field set, deactivate-not-delete, and a one-time reviewable import of the supplied facility job list |
| S24 | FAC frequencies and cycles: Admin-maintained frequency list, next due from completion for recurring jobs, due-soon/overdue flags, one-time and continuous kinds, Done today/this week |
| S25 | FAC progress: Pending/In progress/Completed/On hold, quantity-based progress updates with note/photos, same-day undo, Admin correction with reason |
| S26 | FAC pictures: optional job picture and optional completion pictures (up to 5 per update), camera capture on phones, protected storage |
| S27 | FAC Dashboard for management: KPI strip without a Completed card, three discipline lanes as continuously moving lists, live updates ticker, latest-proof photo carousel, 8-week due load, TV mode, reduced-motion fallback, 60-second refresh |
| S28 | FAC Jobs tab for the FAC Team: My work, status board/list with filters, one-tap actions, job detail with timeline and previous cycles, one-time jobs, phone-first update form |
| S29 | Excel export of filtered EQ and FAC lists for roles allowed to export |

U2-C07 (D-388) extends the shared protected viewer to RTG. The local demo binds J526A to QC01–QC14 and the provisional ZP12-1874 workbench revision 2.8 to RTG01–RTG46. Each asset retains its own positions and history. Bound RTGs offer Flat and 3D views, Overall and Technical modes, and RTG specifications with source qualifications. Display **Draft model** for the RTG scene. ES keeps its 3D-unavailable thumbnail. A missing or failed model leaves the mechanism tree, current state, specifications and work and history available to permitted roles.

Stage 1 excludes live PLC/SCADA/IoT feeds, remote equipment control, structural stress calculations, load/safety certification, predictive maintenance beyond the simple expected-life date of S22, Maximo/EAM work-order references or synchronisation, bulk import of historical work records, procurement/stock control, full preventive-maintenance scheduling for EQ, costs/budgets, public user registration, and full RTG/ES 3D authoring. U2-C07 integrates the existing draft RTG model only. These exclusions are not implied by a graphical maintenance dashboard.

SOW V2 revisions 7-8 exclude all CMMS/daily EQ integration, automatic status, card blinking other than the Isolated-card pulse, running-hour/sensor/AI predictions, stock/purchasing, FAC notifications/budgets/GIS/offline and EQ links.

## 3 Classification and installed positions

The authoritative machine-readable definition is `reference/mechanisms-approved.json`. It contains 16 main mechanisms and 43 subcodes, of which 41 are selectable active definitions and two are inactive reserved entries. Preserve the original source separately in `reference/mechanisms-original.txt`.

- Store `01`, `011`, etc. as strings, never integers. A subcode is unique within this catalogue and retains its supplied parent.
- Do not invent main mechanism 10, fill unused slots, or merge the three separate steel-rope definitions 015, 024 and 033.
- Keep 048 and 063 inactive and unselectable for new records until an Admin gives them an explicit definition. Existing identifiers never change.
- The approved display names for 061 and 062 are Spreader and Headblock. Retain the original labels in metadata.
- Admin can add later definitions without renumbering existing entries. Used definitions are deactivated rather than deleted; historical work remains readable.
- Applicability belongs to equipment type/model templates. Editing a template does not silently rewrite installed component instances or old jobs.
- New equipment types remain Admin-configurable. Their future 3D assets are a separate capability.

The shared classification and a crane scene are different structures. For example, a machinery-house visual group contains parts from several mechanisms. Selecting an enclosing mesh must not invent a new main mechanism or assign every contained part the same maintenance identity.

Use equipment-specific instances. `QC-DEMO-01 / 011 / motor-A` and `QC-DEMO-02 / 011 / motor-A` have independent history even if they use the same template and geometry.

A main part is a maintainable position, such as a particular motor, brake, drum, gearbox, sheave, wheel, rope set, PLC cabinet or structural member. A replacement changes the installed item at that position; it does not erase the position or rename all previous work. Unknown serial numbers, original installation dates and model applicability remain unknown.

Assign structural members as main parts without creating a new main code: frame/legs/fixed structural access under 15/151 where consistent with its supplied steel-structure description; boom members under 03/031. Keep one maintenance identity per member, with additional visual grouping where useful. This is a technical default and is editable by Admin before history is recorded.

The initial QC position list is derived from the as-built drawings (the P03 node manifest and the P06 model template) and is presented to Admin as a reviewable template with source references. It becomes the installed-position set of a real QC only after Admin confirms it; before history exists Admin may add, rename or deactivate positions.

## 4 Roles and permissions

### 4.1 Portal roles (ceilings)

PortalAdmin assigns one or more of four roles in the ENG Portal. A user holding several roles gets the union of their rights.

| Portal role | Code | Ceiling |
| --- | --- | --- |
| Admin | eq-maintenance:admin | Everything in both sections, plus app Admin |
| Management | eq-maintenance:management | Read-only in both sections |
| EQ Team | eq-maintenance:eq-team | EQ work (special jobs, status correction, spare-part condition, EQ evidence); read FAC |
| FAC Team | eq-maintenance:fac-team | FAC work (progress, hold, photos, one-time jobs); read EQ |

| Action | Admin | EQ Team | FAC Team | Management |
| --- | --- | --- | --- | --- |
| Read fleet, equipment, work and allowed documents (subject to tab visibility) | Yes | Yes | Yes | Yes |
| Create special jobs and update Pending/Current EQ work | Yes | Yes | No | No |
| Complete a valid special job and its replacement lines | Yes | Yes | No | No |
| Set the equipment operational status (manual, persists until changed) | Yes | Yes | No | No |
| Update spare-part condition | Yes | Yes | No | No |
| Correct or reopen completed EQ work, with reason/history | Yes | No | No | No |
| Cancel an uncompleted special job, with reason | Yes, any job | Yes, jobs they created | No | No |
| Update FAC progress, Done today, hold, completion photos | Yes | No | Yes | No |
| Add FAC one-time jobs | Yes | No | Optional (default on) | No |
| Manage the FAC master list (recurring jobs) | Yes | No | Optional (default off) | No |
| Correct FAC cycles, remove any photo, with reason | Yes | No | No | No |
| Export to Excel | Yes | Optional (default on) | Optional (default on) | Optional (default on) |
| Add/update equipment, templates, classifications, main parts, spare-part selection and expected life | Yes | No | No | No |
| Set applicability, specifications, model bindings and verified technical settings | Yes | No | No | No |
| Attach EQ work evidence | Yes | Yes, to accessible work | No | No |
| Change the Access matrix | Yes | No | No | No |
| Alter central identities or grant arbitrary Portal roles | No implicit right | No | No | No |

Admin here means EQ & FAC Asset Management Admin. It does not automatically mean PortalAdmin. Central account/role provisioning continues to follow the Portal's current administrative contract; the four roles are not delegable in stage 1.

### 4.2 Feature permissions (Admin > Access)

App Admin adjusts a per-role on/off matrix (SOW V2 3.2). Defaults: every view tab (EQ Fleet and equipment detail, EQ Jobs, FAC Dashboard, FAC Jobs) is on for every role; the optional rights above have the defaults shown.

- A toggle applies to a role, never to an individual user, and can only narrow a role or switch on an optional right listed above. It can never give Management write access, give any right above the Portal role's ceiling, or make anyone an app Admin. Admin rights are fixed on.
- The server enforces the matrix on every page route, API endpoint, export and file/photo link. A hidden tab or button is not authorization.
- Every matrix change records actor, time and old -> new values and takes effect at the user's next refresh (within 60 seconds).
- A user whose tabs are all off sees a "No access - contact the EQ & FAC Asset Management Admin" page, not an error.

There is no invented departmental approval chain or per-equipment/per-discipline restriction. No second production login or local password database is required.

## 5 Operational status and work lifecycle

Operational status is exactly Ready for OPS or Isolated, initialized explicitly by Admin and changed only by an authorized Admin/EQ Team user. Long term isolated EQ is the Isolated business category, with no automatic time threshold. Initial selection and audit are atomic; do not default to Ready or show Unreported. Existing blank/old status values require explicit manual review; preserve prior events as labelled legacy history.

Every change records old/new values, actor, UTC instant, reason (required for Isolated; optional for Ready for OPS) and an optional related job whose scope includes the equipment. Preserve request idempotency, concurrency and retired-equipment rules. Current duration derives only from the recorded event. No job event, refresh, midnight, scheduler, external source, FAC due date or spare-part date changes EQ operational status. No automatic mode, one-day correction, expiry or Back to automatic.

Projects/Special work remains independent: Repair, Replacement and accepted Project kinds; Pending, Current, Completed; explicit valid completion, quantity-bearing and serialized replacement semantics, atomic installation/register/audit writes, cancellation with reason and Admin correction/reopen without destroying prior/later installation history. Preserve U1-C50 progress and U1-C51 shared type-wide scope. Scope/ancestor checks must keep every replacement tied to a real equipment-specific part position. Unknown serial and work dates stay unknown; no bulk historical import or invented downtime.

Record audit instants in UTC and show Asia/Colombo. Work dates without an event time remain business dates. Ready for OPS percentage is the current active-count ratio, not a promise of historical availability or reliability analytics.

## 5A CMMS removal and persistent manual status

S20 withdraws every CMMS integration feature and routine daily EQ maintenance feed, including connector, login/account configuration, hosted scheduling, mappings, unmatched queue, Sync now, sync records/health UI/messages, imported daily jobs/export and automatic source/override logic. S21 requires the persistent manual two-status workflow in section 5. Remove all equipment/status-card blinking, pause-blinking controls and Auto/Manual source selectors. Do not request credentials or contact CMMS in any phase or test.

Retain historical source/evidence URLs under zmms.lk without rewriting the external domain. Legacy imported/history records must not be hard-deleted or silently repurposed by the removal; any future data disposition needs a reviewable plan. FAC daily/weekly inspection/service cycles, moving lists/TV, manual EQ special work, spare-part status/history and technical records remain in scope. Full eight-request matrix and explicit implementation gate: `docs/MANAGEMENT_SCOPE_REVISION_20261028.md`.

## 5B Condition of major spare parts

- Admin marks which installed main-part positions are major spare parts (per template, adjustable per equipment). Each equipment has its own register over its own position instances (section 3 identity rules apply).
- Fields: condition (Original or Replaced), brand, model/part number (optional), serial number (optional), replaced date (blank for Original), expected life in months, next predicted replacement, remarks.
- Expected life is set per part type by Admin and can be overridden per equipment position. Next predicted replacement = replaced date + expected life; for an Original part the equipment commissioning date (an optional Admin field on the equipment) is used; if that date is unknown, no prediction is shown. Never fabricate a commissioning or replacement date.
- Flags: overdue past the predicted date; due soon within 90 days (Admin setting).
- The EQ Team updates the register directly or through a completed Replacement special job. Each change keeps the previous values (an append-only condition history per position), visible in the spare-parts part of the Jobs tab. The installation/replacement-event rules of section 5 remain the underlying identity model; the register is their current-state view plus the additional condition fields.

## 6 History and source parameters

Main-mechanism history includes work targeted directly at it and at its descendants. Submechanism history follows the same rule. Part history is exact-position history. De-duplicate jobs with multiple descendant replacement lines so the job count and timeline do not multiply. Show the matching lines within a job.

History must distinguish repair, replacement, job progress and operational status. A selected-part technical sheet shows its identity, position, latest known installation, verified parameters, references and timeline. Show empty history as No work recorded, never proof that a component is original or healthy.

`reference/major-parameters.json` records observations from the J526A00 drawing family. These are not an approved seed assignment to the current fleet. Store parameter code/name, value or source observations, unit, operating condition, drawing/page, verification state, model applicability and optional Admin correction history.

Required initial fields are lifting capacities, rail gauge, outreach, backreach and lift height. Major motor ratings, speeds, rail type and incoming supply can be available in Technical mode. Do not turn every drawing dimension, bolt torque or fabrication tolerance into a required form field.

The drawing's 63 m is total lift height, not overall crane height. General-arrangement gantry speed is 46 m/min while J526A0600 reports 45.5 m/min; keep this unresolved source conflict visible until an authorized technical decision records the intended value. It need not block unrelated features.

The cover refers to 12 STS cranes. Do not infer current fleet counts, specific QC identifiers, service dates or compatibility of later crane models from it. Admin registers actual equipment and assigns a verified model template. U2-C05 uses QC01-QC14, RTG01-RTG46 and ES01-ES07 as the development register, with each name equal to its code and `developmentFixture` origin. U2-C08 adds `seed-demo` for the U1 EQ and FAC records through the application workflows. Both seed commands require a marked, local disposable database and stay outside production and release migrations.

## 6A FAC section

The FAC section is specified in SOW V2 section 5, which is part of this contract. Summary of the binding rules:

- **Job fields (S23)**: discipline (Electrical, Mechanical, Civil; Admin-extendable), type (Inspection or Service), job name, frequency, quantity (default 1), kind (Recurring default, One-time, Continuous), PIC (FAC Team user or typed name, optional), in-house/outsource (optional), last done date (optional), job picture (optional), remarks (optional), active. Calculated, never typed: next due, completed/pending quantity, % complete, status, days overdue. Jobs are deactivated, never deleted.
- **Import (S23)**: `reference/fac-job-list.json` is the normalised seed derived from `documents/Facility- Dashboard.xlsx` (111 sheet rows, 114 jobs after splitting three two-frequency rows). Admin sees a preview with every row's saved form and its issues; nothing is saved until Admin confirms; the import can be repeated over the imported set until the first progress is recorded. Blank quantity imports as 1; blank PIC/mode/dates stay blank; sheet status and percentages are not imported as typed values but set the opening cycle state (Completed rows with a last date open their next cycle; Pending rows with a completed quantity open In progress; the row 14 remark opens On hold). Known source issues are listed in the JSON and shown in the preview.
- **Frequencies and cycles (S24)**: the Admin list in the JSON (Daily 1 day, Weekly 7 days, Monthly 1, Quarterly 3, Tri-annually 4, Bi-annually 6, Annually 12, Once in 2/3/5 years 24/36/60 calendar months; Running hours: next due entered at completion; As required: no due date). Recurring: next due = last done date + interval in calendar months/days; completing a cycle sets last done = completion date and opens the next cycle as Pending. One-time closes on completion. Continuous has no due date and is tracked by quantity until marked completed. Due soon = within 7 days (Admin setting); daily jobs are due today; overdue = past due and the cycle not completed. A job without a last done date has no due date until its first completion or an Admin-entered date. Daily/weekly jobs get one-tap Done today / Done this week; their cycles are the day/week.
- **Progress (S25)**: statuses Pending, In progress, Completed, On hold (reason mandatory); flags Due soon and Overdue computed on top. The normal action is one update form: quantity done now or All done, date (default today, not in the future), optional note, optional photos. Completed quantity never exceeds the job quantity. Reaching it completes the cycle after a confirmation. Every update is an append-only timeline entry (who, when, +quantity, note, photos). A user may undo their own last update on the same day; Admin corrects any cycle with a reason and the previous values are kept. Updates are idempotent per request and use concurrency tokens.
- **Pictures (S26)**: job picture optional, one per job, replaceable; completion pictures optional, up to 5 per update. JPG/PNG up to 10 MB each, validated by signature, resized (long edge 1920 px) with thumbnails, stored in the protected storage, shown only to users allowed to view FAC. The uploader can remove their own photo the same day; Admin any photo with a reason; removals recorded.
- **Dashboard (S27)** and **FAC Jobs (S28)**: as SOW V2 5.5 and 5.6, including the order of the moving lists (Overdue, On hold, In progress, Due soon, Pending, completed in the last 7 days), pause on hover/focus/Pause button, page-flip every 8 s under reduced motion, TV mode signed in as a normal Management user (no anonymous view), 60-second refresh with "Updated hh:mm" and a stale-data warning, filters kept in the URL, phone layout without auto-scroll, and the phone-first update form with camera capture.
- **Export (S29)**: filtered FAC lists export to .xlsx with the source sheet's columns plus the calculated ones; filtered EQ Projects/Special, manual status and spare-part lists export likewise.

## 7 Screens and interaction

0. Top bar: section switch (EQ | FAC), the tabs of the current section, Admin for Admin; only permitted sections/tabs are shown; the switch is hidden when only one section is permitted. Landing: last used section/tab; first visit EQ Fleet for EQ Team, Management and Admin, FAC Dashboard for FAC Team.
1. Fleet: five reconciled Active/Ready percentage/Ready count/Long term isolated EQ/Spare parts overdue KPIs, type/search/status/overdue filters, status cards with an Overdue n spare-part tag (static except the restrained Isolated pulse, U1-C64), recorded duration and last app refresh. No CMMS/source controls/Maintenance/Unreported cards.
2. Equipment: QC in interactive 3D only (saved Flat links open 3D), Mechanisms tree collapsed by default with Excel items only checked, retained header; three tabs Spare part status first/default, Projects/Special, Technical; scoped current data/actions/search/Open in Jobs. No Maintenance/daily-job panel.
3. EQ Jobs: Projects/Special, EQ status, Spare parts condition. Retain accepted work/progress/history/cancellation/part predictions. Two manual statuses with authorized reason/actor/time/history. No Daily work/sync/automatic/source filter/imported export.
4. FAC Dashboard and FAC Jobs: section 6A.
5. Admin: retained equipment/models/applicability/mechanisms/positions, explicit initial manual status, part designation/life/specifications/bindings, FAC settings/import/corrections and Access. No CMMS configuration/account dependency.

Use existing Portal visual tokens and recognizable navigation where available. Use restrained colours, clear typography, visible focus, labelled controls, and status text/icons as well as colour. Keep the actual red crane paint in normal mode; selection or work overlays have a separate legend. Management's read-only state must be clear without disabling navigation.

Desktop target: 1920x1080 with usable behaviour at 1366x768. Tablet: collapse the tree/panel into accessible drawers. At phone width, prioritize fleet/job forms and the text hierarchy, with 3D optional. A 3D context loss must not remove access to records.

## 8 Technical implementation defaults

These are recommended choices to verify in Prompt P00, not user requests to upgrade neighbouring applications.

- React + TypeScript + Vite frontend; Three.js with compatible React Three Fiber/Drei packages for the model viewer. Prefer React 19/Fiber 9 for an independent new app if shared-component constraints allow; React 18/Fiber 8 is an explicit compatibility alternative. Pin the selected compatible set.
- ASP.NET Core and EF Core with SQL Server, using a supported LTS runtime. Prefer .NET 10 for a new October 2026 app after proving SDK, shared-auth package and eventual hosting compatibility. Do not copy net8.0 from the current Portal without evaluating its lifecycle, and do not upgrade the Portal as an incidental change.
- One deployable EQ host serving its SPA and API; clear application/domain/data boundaries within that app, not microservices.
- Separate EQ-owned database and migrations on SQL Server. Use external runtime configuration, no embedded credentials and no automatic shared/live migrations.
- Protected files outside public static roots; authenticated handlers for source drawings, work photos and technical models. Bundle needed fonts, icons, decoders and dependencies for intranet use.
- Prefer reproducible procedural Three.js geometry or an authored/exported GLB pipeline, selected after checking tools. Both must produce stable semantic mappings and the same visual result; a PNG is not an interactive model.
- No CMMS connector/scheduler/account/parser/external dependency is registered; no background/work/date event changes EQ operational status.
- Poll lightweight fleet data at a configurable interval, with a 60-second default plus refresh after writes. No push infrastructure is required in stage 1. Show freshness and preserve last good data with a stale/error indicator on failures.

Proposed technical identifiers, to use unless an actual collision is found:

| Item | Proposed value |
| --- | --- |
| Application code | eq-maintenance |
| Browser base path | /eq-maintenance |
| Public API base | /eq-maintenance/api |
| Token audience | urn:cict-eng:eq-maintenance |
| Display name | EQ & FAC Asset Management |
| Roles | eq-maintenance:admin; eq-maintenance:management; eq-maintenance:eq-team; eq-maintenance:fac-team |
| Local binding claim if required by the current Portal contract | cict:binding:eq-maintenance:local_user_id |

The existing Portal's shared validation library has explicit registered audiences/roles. Central issuance, the shared contract, launcher registry, profile provisioning and every relevant consumer must be tested together. An old validator can reject a shared token containing an unknown new audience or role. Do not weaken that validation to onboard this app; plan compatible consumer packages and rollout sequencing instead.

## 9 Definition of stage 1 completion

S01-S29 must be implemented or have an explicit user-approved scope change, and the required acceptance cases in `ACCEPTANCE_CHECKLIST.md` must have evidence. Real data persistence, role enforcement, drill-down history and replacement transaction behaviour are required; attractive fixtures alone are not completion.

The QC model must be recognizably matched to the supplied general arrangement in side/end/top views, with source-based proportions and working main/sub/part navigation. Simplified internals are labelled where dimensions or vendor shapes are not established.

Finish with a working local build, test results, visual evidence, source/model manifest, unresolved technical-source issues, and a prepared IIS release/rollback package. Building that package does not establish production or engineering acceptance. A later explicitly authorized deployment must verify authenticated user outcomes in the target environment.

## 10 Reference notes

The local source review is `F:\CODEX\EQ_MAINTENANCE\documents\EQ_MAINTENANCE_REQUIREMENTS_REVIEW.md`. Core originals remain in `documents\SOW.docx`, `documents\SOW_V2.docx`, `documents\Facility- Dashboard.xlsx` and `As-bulit drawing`; do not edit those to make an implementation easier.

Technical references checked on 21 October 2026:

- [.NET support policy](https://dotnet.microsoft.com/en-us/platform/support/policy/dotnet-core): .NET 10 LTS is supported through 14 November 2028; .NET 8 support ends 10 November 2026. Recheck at implementation time.
- [React Three Fiber installation](https://r3f.docs.pmnd.rs/getting-started/installation): match the Fiber and React major versions.
- [Three.js GLTFLoader](https://threejs.org/docs/pages/GLTFLoader.html), [Object3D](https://threejs.org/docs/pages/Object3D.html), and [Raycaster](https://threejs.org/docs/pages/Raycaster.html): model loading, scene hierarchy and picking.
- [React Three Fiber performance guidance](https://r3f.docs.pmnd.rs/advanced/scaling-performance): demand rendering and shared resources.
