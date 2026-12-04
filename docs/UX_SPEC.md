# UX specification

## 78 Repair-U2ac2: back-dated floor, Commissioned on and job-line reason (4 December 2026; U2 not approved)

- **Update condition > Record replacement** (D-532, D-533, D-536; refines section 77): the dialog reads the position's `dateFloor` (`GET .../installations`). The Replaced on `min` is the hard floor (`eventFloorOn`; none without app events). A date before `latestRecordedOn` but not before the hard floor shows the section 77 notice "Earlier than the latest recorded date (dd Mon yyyy)." with the server's `latestRecordedOn`, also for a part whose app event is older than the workbook date (Send for approval / Save condition with **Reason (required)**). Below the hard floor: "Not before the latest recorded date (dd Mon yyyy)." (field error, Save disabled). A back-dated date before the equipment's Commissioned on: "Not before the equipment's Commissioned on date (dd Mon yyyy)." (field error, disabled) for every role. While the floor loads the row's own dates apply as in section 77. The hint reads "..., not before the latest recorded replacement or fitted date." when the hard floor equals `latestRecordedOn`, otherwise the section 77 hint.
- **Complete job / Update progress at 100 %** (D-534): each replacement line's Replaced on has `min` = the line position's hard floor; a back-dated line shows "Back-dated: before the latest recorded date of this part (yyyy-mm-dd)." under the current item text; a date below the hard floor shows "Not before the latest recorded replacement at this position (yyyy-mm-dd)." and a back-dated date before the Commissioned on "Not before the equipment's Commissioned on date (yyyy-mm-dd)." (field errors, Complete job disabled). With a back-dated line an Admin / HOD / EQ Section Head sees a warning "A replacement line is dated before the latest recorded date of its part. Enter a reason: you record it directly (self-authorised) and the reason is kept in the audit." and a required **Reason for the back-dated line \*** (sent as `reason`); anyone else sees "... Only an Admin, HOD or EQ Section Head completes such a line. Change the date, or record the back-dated replacement in Jobs > Spare parts > Update condition > Record replacement with a reason (it waits for approval)." and Complete job stays disabled.

## 77 Repair-U2ac: back-dated replacement through approval (4 December 2026; U2 not approved)

- **Jobs > Spare parts condition > Update condition > Record replacement** (D-528, D-530; revises the D-515 bullet of section 74): for a part without an app installation (`currentInstallationId` null) the Replaced on input has no `min` (only `max` = today); the hint reads "Business date, not in the future. A date before the latest recorded date needs a reason and approval." A date before the row's current fitted / replaced date shows a warning notice "Earlier than the latest recorded date (dd Mon yyyy)." followed by, for an EQ user, "This back-dated replacement is sent for approval; the register stays unchanged until it is approved." (button **Send for approval**) or, for an Admin / HOD / EQ Section Head, "You save this back-dated replacement directly; the reason is recorded (self-authorised)." (button **Save condition**). **Reason (required)** appears and blocks the button until filled; the body carries `reason`. On or after that date nothing changes (no reason, immediate).
- A part with an app installation keeps the D-515 block for everyone: `min` = the current date and "Not before the latest recorded date (dd Mon yyyy)." (aria-invalid, Save disabled).
- The row and the dialog show the existing **Awaiting approval** badge while the request is pending. **Approvals** shows it as "Back-dated replacement: <asset> · <part> (<date>, latest recorded <date>)" with the comparison open: "Replaced on (latest recorded → requested)", item description, brand, model, serial.
- A non-Admin job completion with a back-dated line shows the server message (409) pointing to Record replacement.

## 76 Repair-U2y step 3b: right-card note for unticks ended by a new date (4 December 2026; U2 not approved)

- **Admin > Component hierarchy > Preview QC / RTG workbook** (D-526): the right-card note adds, when k > 0, " k recorded part(s) a user had hidden show(s) again because this import changes their (its) predicted replacement date (D-526)." after "Parts hidden while Not recorded show again once they get a condition." Older reports without `unticksEndedByDate` show nothing extra.

## 75 Repair-U2y step 3: workbook import preview notes (4 December 2026; U2 not approved)

- **Admin > Component hierarchy > Preview QC / RTG workbook** (D-521..D-525): the summary reads "n workbook history events · m to add · k wait for held parts" (the last part only when k > 0). Under the table, muted notes: "Left as they are while an approval is pending: QC08 2 parts. The first import after the request is decided applies them (D-506, D-521)."; a list "Waiting for pending approvals" with one item per reason ("QC08: Restore waits: <part> (pending approval)", "QC07: Commissioned on waits: 2 pending requests on parts predicted from it (...)"); "Commissioned on, set once from the QC workbook rule: QC05 2010-05-05 → 2013-02-01, QC04 2013-02-01 unchanged, QC07 2011-01-01 → 2013-02-01 (waits for pending approvals) (D-507). Life-based predictions of original parts follow this date." (RTG: "RTG workbook rule ... (D-523)"); and always "Right card (D-472): n parts get a condition from this import and newly appear by default[, including m a user had hidden while Not recorded]. Parts hidden while Not recorded show again once they get a condition." Older reports without these fields show the commissioning date alone and 0 parts on the right card.

## 74 Repair-U2ab: replacement date floor and void result (4 December 2026; U2 not approved)

- **Jobs > Spare parts condition > Update condition > Record replacement (D-515; revised by section 77, D-528):** the Replaced on date input has `min` = the row's current fitted / replaced date (the latest recorded replacement, the workbook's last replacement or fitted date, or the corrected date) and `max` = today. An earlier date shows "Not before the latest recorded date (dd Mon yyyy)." under the field (aria-invalid) and disables Save; the hint reads "Business date, not in the future, not before the latest recorded replacement or fitted date." The server refuses the same dates (409 `out_of_order_installation`), and Record Original on a part with a recorded condition (409 `condition_already_recorded`; the dialog already offers it only without a condition).
- **Void latest entry (Admin) / Admin job correction void (D-514):** on a QC / RTG workbook part whose only app record is voided, the row shows the workbook's condition, dates, brand, next replacement (and so the Overdue / Due soon flag, KPI counts and right-card listing) again right after the void; the history keeps the voided record and the correction. Repair-U2ab2 (D-520): the row shows its state just before the voided entry, so an earlier Edit current data (date, brand, serial) and a manual next replacement date set before it are shown again, not the workbook values.

## 73 Repair-U2aa: 3D label word (4 December 2026; U2 not approved)

- **Hidden-part labels (U2-C60, D-511):** a 3D label of a part that is hidden in the current mode (QC and RTG) shows only the part name (plus any explicit badge, Overdue / Due soon flag and work count); the former "Technical" word is removed. The dashed border (also on coloured Overdue / Due soon tags of hidden parts), the tooltip "(inside; opens in Technical mode)" and the click that opens Technical and selects the part stay. The Admin legend explains the dashed border.

## 72 Repair-U2y step 2: workbook import preview (4 December 2026; U2 not approved)

- **Admin > Component hierarchy > Preview QC / RTG workbook** (D-506..D-508): the per-crane table has Crane, Rows, Matched, New, Retire, Restore, **Refresh** (matched rows whose workbook facts change; tooltip lists quantity, type / spec, life, next due, dates, history events, and the current condition, brand and remark where no one recorded them in the app) and, for QC only, **3D remap** (rows bound to the mesh their approved mapping names). A muted note under the table lists parts not refreshed while an approval is pending ("Not refreshed while an approval is pending: QC03 1 part (D-506)") and, for QC, the commissioning dates the import sets ("Commissioned on, set once from the QC workbook rule: QC05 2013-02-01 (D-507)"). After Confirm the status line adds the refreshed count. A report without the new fields shows 0.
- Spare part status / Jobs: QC parts that are still the original now show condition Original with the commissioning (or specific earlier) fitted date, and the workbook Next Due (floor 2027-02-01 QC, 2027-04-01 RTG) as the next replacement, so they are listed in the right card by default (D-472) and carry a History entry.

## 71 Repair-U2w..U2-C57 (3 December 2026; U2 not approved)

- **3D labels (U2-C51, D-473):** the pressed model-bar segment (Labels, Overall/Technical, Flat/3D) is dark ink with white text. Default Key parts. Selecting a part or workbook item (tree, right card, spare list, Jobs) sets **Selected only**, which shows only that part's name and no other spare tags; a mechanism, group or area keeps the mode; Reset returns to Key parts.
- **Spare tags in Overall (U2-C52, D-474):** in Key parts and Selection every Overdue / Due soon part has its tag, also when the part is inside the crane (pinned at its location with a dashed border, no "Technical" word since D-511, respects isolation); tags do not count against the 30-label limit. Clicking opens the part in Technical. QC and RTG.
- **QC model (U2-C53, D-475):** the CICT logo is on both machinery-house end walls (gate house and SAGT), Overall only; scene version 2 / revision 21.
- **Update condition (U2-C54, U2-C55, D-476, D-477, D-479..D-485):** actions in order Record Original (Not recorded only), Record replacement, **Change next replacement** (a new date or a new expected life for this part on this equipment; shows the current and resulting next replacement; a date before the fitted date is refused), **Edit current data** (description, brand, model / part number, serial, fitted / replaced date; only changed fields are sent), Edit remarks only, Void latest entry (Admin). The button reads **Send for approval** when the user's level needs approval, else **Save condition**; a pending change shows Awaiting approval on the part. The Approvals inbox shows old -> requested values. The register and right card show "Set manually" for a fixed date and `*` for a life set for this equipment.
- **Status reason (U2-C56, D-478):** the equipment header reason line and the Fleet card tooltip (and TV) show the reason only for Isolated equipment. Jobs > Status board and Admin equipment detail are unchanged.
- **Previous / next equipment (U2-C57, D-486):** the equipment header has "‹ QC14" and "QC02 ›" before Fleet: same type, Fleet order, wrapping; the right-card tab is kept and the selection cleared.

## Spare part right-card visibility (U2-C50, D-472)

- Jobs > Spare parts condition has a **Card** column with one tick per part: ticked parts are listed in the equipment page's Spare part status tab. Hidden rows carry a dashed **Hidden** tag. A **Right card** filter (All / Shown / Hidden, with counts; default All) sits before Flag; the tiles and Flag counts follow it. Export is unchanged.
- EQ Team and Admin change the tick; Management and FAC Team see it read-only. A shown Overdue or Due soon part is disabled for EQ Team with the tooltip "Overdue and Due soon parts stay in the right card. Only an Admin can hide them." The tooltip also gives the current basis (default; shown again because the first condition was recorded, the part became Overdue or Due soon, or its next replacement date changed) and the last change (who, when). An untick that has ended does not come back. A refused change shows the server message above the table.
- The equipment page's Spare part status list leaves hidden parts out, except a part selected in 3D, the tree or a list line. A muted note under the list gives the number not listed. The count chips, 3D tints and tags, Fleet tags and KPIs, Jobs, history and exports are unchanged.

## Major component register (U2-C39..C44)

- The QC Mechanisms tree and scoped Spare part status / Technical / Projects/Special cards use the same Major Component selection. The tree shows all 341 approved rows per crane without an Excel-only toggle. Technical shows Type / Spec, Qty and Brand, and keeps protected drawing links. A part without its own approved node uses the subgroup anchor where rendered.
- EQ Jobs **Add major component** selects equipment, Mechanism, Major Assembly and Sub Assembly and captures the component name, quantity, specification, brand, expected life and condition. **Register existing position** designates a confirmed position for equipment without a workbook and keeps its model binding. A retired target is marked read-only in its special job, with scoped history available.
- Admin > Component hierarchy manages the three shared levels per equipment type, with rename and deactivate/reactivate. The existing Equipment page remains the asset entry point. For QC, the Admin previews the approved workbook counts and confirms before applying an import.

## Engineering approvals (U2-C06)

- Admin > Access adds an Engineering hierarchy panel with profile search, section, level, version-guarded assignment, and assignment history. The form explains the matching Portal Team/Admin role requirements and shows assignment errors without closing. The role matrix stays separate; the shell displays the signed-in user's assignment.
- An eligible user below approval level submits a reason and sees a pending confirmation, not a successful live update. The affected display keeps the original value with an **Awaiting approval** badge. At-level users supply a reason and apply immediately.
- Approvals shows an actionable count, scoped decision cards, and My requests. The cards show the requester, reason, before/requested values and decision status. Approve, reject (reason required), and withdraw use the shared accessible dialog. A stale confirmation leaves the card available and explains that nothing was applied.
- Management can read the live values and relevant pending markers but never sees an approval action or an inbox entry point. The approval views use the existing U1 controls and stack comparisons/buttons at phone width.
- The EQ edit dialog explains that clearing or moving an existing planned date later requires approval. FAC edits that extend an open due date or convert recurring work to one-time use the same reason/pending flow. First EQ technical entries save immediately; changes to a recorded value use the approval flow.

For the disposable U2 demo, Fleet displays the 67 U1 asset codes as equipment names. The Admin equipment record can
show Development fixture as the data origin. The demo uses the existing equipment and work screens, including
draft RTG viewer and records-only ES pages (D-388). Only ES retains the Fleet group label "3D not available in stage 1".

**Current U1-C64 override (28 October 2026):** D-212 explicitly authorizes the Isolated card pulse described in section 57. It supersedes only earlier blanket no-blinking language. C63 implementation is confirmed and complete in the local prototype; its dated documentation-only notes below are historical. U1 remains NOT APPROVED; fresh independent C64 review and TD07-TD08 are pending.

## Current management scope 28 October 2026

**U1-C63 / SOW V2 revision 7 / prompt pack 2.3: documentation only; implementation awaits the user's confirmation. U1 remains IN PROGRESS / NOT COMPLETE / NOT APPROVED; P04/P05 Not started.** Read `docs/MANAGEMENT_SCOPE_REVISION_20261028.md` for all eight outcomes. This section and the revision-7 contracts supersede conflicting earlier descriptions throughout this file. Earlier dated reviews/addenda/evidence describe their snapshots and do not validate the new scope.

Display EQ & FAC Asset Management with unchanged eq-maintenance technical paths/roles. Exactly Ready for OPS and Isolated are explicitly initialized and manually updated; values persist until another authorized manual action. Long term isolated EQ is the Isolated category, with no timer threshold. Remove Maintenance/Unreported current states, all CMMS/daily EQ work/sync/account/mapping/automatic/override dependencies, source selectors and equipment-card blinking. Crane tabs: Spare part status first/default, Projects/Special, Technical. Jobs: Spare parts condition first/default, Projects/Special, EQ status (U1-C69). Fleet: Active, Ready percentage, Ready count, Long term isolated EQ count with one filtered active population; dash for zero denominator.

Preserve existing IDs and truthful legacy history; old/blank status values require explicit human review at implementation, never automatic conversion or guessed Ready/duration. Retain accepted EQ work/progress/shared-scope/replacement/spare/technical/Flat/3D behavior, roles/Access and all FAC cycles/progress/photos/moving/reduced-motion/TV rules. FAC and spare-part computed flags do not change EQ status. No external access, live database change or implementation is authorized by this revision.

Current status (24 October 2026): **U1 IN PROGRESS; NOT COMPLETE / NOT APPROVED.** Sections 26-28 define the current shared viewer and supersede earlier separate-page/SVG, camera Reset and physical-area control descriptions. All refinements remain U1 work; P04 is Not started.

Prepared in P02 on 21 October 2026; extended in P02B on 22 October 2026 to SOW V2 and the P01B contracts (sections 13-19 below; where they differ from sections 1-12, **sections 13-19 win**). Status: **design contract for R02B and the U1 repeat checkpoint**, backed by a runnable prototype (`artifacts/prototypes/p02-ui`, run instructions in its README) with the shared equipment-page viewer for both camera modes (sections 26-28). Authorities: `documents/prompt-pack/APPROVED_REQUIREMENTS.md` s4, s5, s7, `QC_3D_MODELLING_BRIEF.md` s5, `docs/DATA_CONTRACT.md`, `docs/API_CONTRACT.md`, `docs/ARCHITECTURE.md` s6-s7. Decisions made here are D-45 to D-54 (P02) and D-129 to D-138 (P02B) in `docs/DECISIONS.md`.

**What is real and what is not.** Real: the mechanism catalogue (16 main, 43 sub, 41 active, 048/063 inactive, no main 10, 061 Spreader, 062 Headblock) and the drawing observations (J526A00 family, including the unresolved 46 / 45.5 m/min gantry-speed conflict). Synthetic and labelled so on every page: all equipment (`*-DEMO-*`), positions, jobs, history, users, CMMS daily jobs and sync runs, spare-part register, FAC progress, photos and updates, and the simulated server rules. The only real data in P02B besides the mechanism catalogue is the FAC job list (114 jobs from `reference/fac-job-list.json`, with their issues). The QC viewer now uses the drawing-derived P03 model in both Flat and 3D modes (U1-C32/C33); its equipment bindings remain synthetic. Nothing is persisted, no sign-in exists, and the role switch is a simulation; a reload restores the fixtures.

## 1 Roles and permission states

The UI reads capabilities (`GET /session`, API s4.1) and the prototype simulates them with a role switch. The server remains the authority: in the prototype every action goes through one rule layer (`js/store.js`) so a button, a form and a direct call behave identically, and the checks prove refusals for Management (403) on every write.

| Capability | Admin | EQ Team | Management | How the UI shows it |
| --- | --- | --- | --- | --- |
| Read fleet, equipment, history, jobs, parameters | yes | yes | yes | all screens, no restriction |
| Add / edit / start / return job, complete job and lines | yes | yes | no | buttons absent for Management (not merely disabled); the persistent chip "Read-only access" in the top bar and "Read-only: Management cannot change records" in the equipment header explain why |
| Set operational status | yes | yes | no | "Update status" absent for Management |
| Cancel uncompleted job | any | own jobs only; never a reopened (previously completed) job | no | button shown with `aria-disabled` and a visible reason line when not allowed ("EQ Team can cancel only jobs they created ..."); Admin cancel of a reopened job needs its committed lines voided first |
| Reopen / correct completed work | yes | no | no | "Reopen (Admin)..." only for Admin; correction records (before/after, reason, actor) are shown to everyone |
| Equipment, models, catalogue, positions, specifications, bindings | yes | no | no | Admin top-bar link only for Admin; a direct link by another role shows a "403 - EQ Maintenance Admin only" explanation, because hiding the tab is not the control |
| Attach work evidence | yes | yes | no | evidence panel states the rule; upload itself is P08 |
| Central identity / Portal role administration | none | none | none | absent; the Admin intro says it is managed in the Portal |

Management is never blocked from navigation: it can open every screen, filter, select, read history and technical sheets and use the 3D placeholder.

## 2 Navigation and routes

> **P02B:** the single top bar of this section is replaced by the EQ | FAC section switch with per-section tabs (section 13). The P02 paths below still resolve and redirect to `/eq/...` (D-89).

Top bar (Portal pattern: navy bar, gold CICT mark, gold underline for the current page): **Fleet**, **Jobs**, **Admin** (Admin only), user/role chip, read-only chip. The skip link is the first focus stop. Routes (hash routes in the prototype; the same paths under `/eq-maintenance` in production, ARCHITECTURE s6):

| Route | Screen | URL state |
| --- | --- | --- |
| `/fleet` | Fleet dashboard | `type`, `status`, `lifecycle=all`, `layout=table` |
| `/equipment/{id}` | Equipment detail | `main`, `sub`, `part` (instance IDs), `mode=technical`, `panel=technical`, `container=machinery-house` |
| `/jobs` | Jobs workspace | `status`, `equipment`, `type`, `kind`, `main`, `dateField`, `from`, `to`, `includeCancelled=1`, `layout=tabs` |
| `/jobs/{id}` | Job record | none |
| `/admin/{equipment,models,catalog,positions,parameters,bindings}` | Admin sections | `equipment` |

Rules: every query value uses only `[A-Za-z0-9_-]` (D-20: the Portal return-URL validator rejects `%`), so selection survives a sign-in redirect; free-text search is not in the URL. A link to an ID that does not belong to the equipment (`part=` of another crane) shows a notice and the whole-equipment view (the server would answer 422 `target_not_in_equipment`). A route change moves focus to the page and announces the page name in a polite live region; a selection change inside the equipment screen keeps focus where it was (the tree item stays focused).

## 3 Screens

### 3.1 Fleet dashboard (S02, S03, S16)

Revision 7: four cards Active equipment, Ready for OPS percentage, Ready for OPS count, Long term isolated EQ count. Use active type/search-scoped population for totals/type summaries/percentage; status filters detail rows; retired excluded; empty ratio is dash. Retain type/search/Include retired/Cards/Table/Refresh/TV and static cards/table with manual status, recorded duration and permitted work/model summaries. No CMMS/source/automatic/blink/pause-blinking controls or Maintenance/Unreported card. No Fleet WebGL canvas. Reflow desktop/phone/TV without empty removed-card slots or overflow; details in section 56.

### 3.2 Equipment detail (S04-S07, S14)

Header: eyebrow "QC equipment", code, status badge, time in status and since-time, the recorded reason for Isolated, model association, link "N open jobs"; writers get **Update status** and **Add job**. Below it: breadcrumb (Fleet / code / main / sub / part), on tablet and phone the **Mechanisms** and **Details** drawer buttons.

Three regions at desktop width:

1. **Mechanism tree** (left): "Whole equipment" > 16-code mechanism > submechanism > part position. Only mechanisms applicable to the equipment's model appear. Each node shows its code, name and an "N open" count. A filter box narrows the tree. Draft positions carry a "draft" tag.
2. **Model area** (centre): Overall / Technical toggle, zoom in/out, Fit, Reset, "Open-work markers", status badge outside the geometry, a tag "Placeholder schematic, not the P03 model", a collapsible legend, and an **Assemblies** button row that selects the same things as the scene (Portal frame, Machinery house (container), Boom, Trolley, Operator cabin, Spreader, Headblock, Gantry bogies, Main hoist).
3. **Right panel**: scope title and kind, and (P02B, U1-C19) exactly four current-state tabs **Maintenance**, **Projects/Special**, **Technical**, **Spare parts**; **no work history** (section 14). The History tab of P02 is replaced.

QC, RTG and ES use the same equipment detail layout. Bound RTGs have Flat and 3D controls, a **Draft model** label on the scene and source-qualified RTG specifications in Technical. ES keeps the type thumbnail and the "3D view not available in stage 1" message. QC and RTG without a verified model association show the reason and offer Admins a link to associate a model.

### 3.3 Jobs workspace (S08, S09)

- Header text: moving a job uses the same rules as the forms; completing never changes operational status. **Add job** for writers.
- Filters: equipment, type, kind, main mechanism, date field (planned or completion), from, to, search, **Include cancelled**. Layout **Board** (default; stacks to one column below 1280 px) or **Tabs** (Pending, Current, Completed with counts, one column visible at a time). *Superseded for EQ Jobs by section 16.1 (U1-C79).*
- Job card: number, kind tag, status tag, title, equipment link, target path, planned or completion date, responsible, creator ("you" for the signed-in user), replacement-line count, cancel details when cancelled. Actions as buttons (no drag and drop): Open, Edit, Start / Return to Pending, Complete..., Cancel..., Reopen (Admin...).
- Cancelled jobs leave the three columns and appear in a separate Cancelled section when included; never as Completed.

### 3.4 Job record

Details (target, kind, priority, planned, responsible, creator, version, completion data), a note that the job does not change equipment status, progress timeline, Admin corrections with prior values, replacement lines (links to the exact position history), and the evidence statement.

### 3.5 Admin (S10)

Sub navigation with six sections. **Equipment**: register, verify model association (needs a note; creates draft positions), retire (refused while uncompleted jobs exist), duplicate codes refused, new equipment starts Unreported with no model, serial or date. **Models and applicability**: per model, applicable / not applicable / unknown for every catalogue definition (unknown is never treated as applicable; 048/063 locked), explanation that editing raises the template revision only. **Mechanism catalogue**: real data with counts, "Main 10 intentionally absent", original labels, deactivate/activate (never delete), reserved entries unusable. **Main-part positions**: per equipment, semantic key (lock once confirmed), kind, state, provenance and source; draft banner with Confirm all / Confirm ticked (B-08); identity check showing one template resolving to separate position IDs for two QCs. **Specifications**: drawing observations with conflict states and a reason-required resolve dialog. **Model bindings**: validation preview (exact-key matching only, orphans, no-visual entries, draft positions block activation); nothing can be activated in the prototype.

## 4 Selection and history rules

One selection state (the URL: `main`, `sub`, `part`, or `container`) is written by the tree, the breadcrumb, the Assemblies buttons and the scene, and read by all of them (S05, S07). Back and forward restore it.

| Action | Result |
| --- | --- |
| Click a tree node, breadcrumb crumb, assembly button or scene element | same `select()`: URL updated, tree node selected, scene highlight, right panel scope, breadcrumb |
| Select a main mechanism | highlights the union of its bound positions; camera fits the union; history includes work at the main and all descendants |
| Select a submechanism | same at sub level (union of its positions) |
| Select a part | exact-position history; installed item now; installation events (voided ones kept and marked) |
| Click the machinery house | spatial container: no maintenance selection, camera fits the house, panel lists contained positions grouped by mechanism, each a link; it is never a mechanism and owns no history (DATA s10.10) |
| Select something with no visible representation in the current mode | camera does not move; a notice says so and suggests Technical mode |
| Click empty background | does nothing to the selection; an open job form is a modal dialog, so an unsaved form is never lost by a background click |
| Newer selection or a drag during a camera move | the running transition is cancelled; with reduced motion the fit is instant |

Scope rules (DATA s9), implemented and checked in the prototype: a job appears once per result with its matching lines; an equipment-level job appears only at equipment level; part scope is exact-position so a same-named position elsewhere never leaks in; cancelled jobs are excluded unless "Include cancelled jobs" is ticked. Sections: Installed now (part scope), Open work, Completed work, Installation events (part), Operational status changes (equipment scope). Empty results say **No work recorded** and, for a part, **Installed item unknown**, and state that this is not evidence the item is original, healthy or never replaced.

Out-of-order protection (HIS05): each history request is keyed by equipment, scope and target; a response renders only if its key is still the current selection, otherwise it is discarded and logged. The panel shows "Loading history for <selection>..." with skeletons while pending.

## 5 Visual language

- Operational status appears as icon + text + color: Ready for OPS (green/check), Isolated (red/isolation icon). Long term isolated EQ names the Isolated category. No Maintenance/Unreported current choice or blinking. Model red paint is distinct from status.
- Crane appearance is separate: red structural paint and a light machinery house exist only inside the model area. Selection is a dashed navy outline with a glow; open work is a gold circle with the job count (tooltip and tab-reachable list in the tree); location-approximate items are dashed circles. The legend has three groups (Appearance, Selection and work, Operational status) and states that red paint is never a Breakdown indication. The status badge sits outside the geometry.
- Labels are always visible (never hover-only): fixed-position assembly labels at constant pixel size at every zoom, plus the Assemblies buttons and the tree. Technical mode adds internal labels and the note "Internals: layout approximate / simplified".
- Provenance wording is exact: "Location approximate / simplified representation" for hotspot-type positions; parameters say "visually read from the drawing, not independently verified"; 63 m is shown as total lift height with "not the overall height of the crane"; the gantry speed shows both observations until an Admin decision.

## 6 State catalogue

| State | Where | Treatment |
| --- | --- | --- |
| Loading | fleet, equipment, jobs, viewer, history | skeleton blocks with `aria-busy` and a status message; tree and records remain reachable when only the viewer loads |
| Empty | fleet (no equipment), jobs, history | explanation and, for Admin, a register action; "No work recorded" |
| Invalid input | all forms | linked error summary (role alert, focused), per-field messages with `aria-invalid` and `aria-describedby`, nothing saved |
| Conflict (409) | job edit | current values beside the user's edit; keep my edits on the current version, or reload current values |
| Stale | fleet, jobs, equipment | last good data stays, banner "Showing the last good data from hh:mm", retry; nothing is reset to Ready |
| Error | fleet, jobs, equipment | no data shown, explicit "could not be loaded", retry |
| Required initial status | equipment creation/activation | explicit Ready for OPS or Isolated; missing selection rejected atomically |
| Non-WebGL, context lost, model request failed | model area | message and Retry/Restore where meaningful; tree, history and permitted work stay fully usable |
| No verified model | QC | message; no model facts assumed |
| RTG | detail | Bound draft 3D with Flat, Overall, Technical and Isolate and a **Draft model** tag. Without a verified association or active binding the QC fallback messages apply; equipment records remain available if the model fails. |
| ES | detail | "3D view not available in stage 1", type icon only |
| Draft positions | equipment, admin | tree tag, notice, cannot be targeted, scene binds nothing |
| Retired | fleet, equipment | excluded from counts by default; no new jobs or status changes |

## 7 Forms

All forms are native modal dialogs with a header, scrolling body and footer; Escape and the close button ask "Discard unsaved changes?" when the form is dirty; Tab stays inside the dialog. Server-style errors (`422`, `409`) map to fields.

- **Add / edit job**: equipment, kind (radio), title, description, scope target (Whole equipment / Main / Sub / Part with cascading selects limited to the equipment's active positions), planned date, priority, responsible, initial status. Editing locks equipment. No EAM/Maximo field exists (B-06).
- **Complete job**: completion date (business date, not in the future, Asia/Colombo), completion note, replacement lines for Replacement jobs (position chosen from the active positions inside the job target, grouped by submechanism; removed item Unknown or known; installed item description, manufacturer, part number, serial that may stay unknown, quantity fixed at 1 ea for serialized positions and free for lot positions, replacement date, note), Add/Remove line, evidence statement, a warning that completing never changes status, and the retry-safe request key. Duplicate positions, positions of another equipment, lines older than the latest event at that position and an invalid line together with a valid one all fail without saving anything. The submit button shows a busy state to prevent a double submit.
- **Cancel**: reason required.
- **Update status**: exactly Ready for OPS and Isolated; Isolated reason mandatory; optional related job whose scope contains the equipment; actor/time/history at server time, no backdating or expiry. Management/FAC Team cannot write EQ status.

## 8 Responsive behaviour

Breakpoints: three-column desktop at 1280 px and above, drawers below 1280 px, phone layout below 768 px.

| Size | Equipment screen | Other screens |
| --- | --- | --- |
| **1920 x 1080** (measured) | tree 330 px, model area about 904 px, right panel 440 px inside a 1760 px content width; whole crane, legend row and the first history cards visible without scrolling the page | fleet: five cards per row, the six-item QC and RTG groups wrap to a second row, page about 1370 px tall (one scroll to survey all 16 active items); jobs board three columns; admin tables full width |
| **1366 x 768** (measured) | tree 260 px, model area about 616 px, right panel 340 px; header compacted to two lines; the whole crane silhouette and the Overall/Technical, zoom, Fit, Reset and work-marker controls are visible in the first screen | fleet: five narrower cards per row, page about 1415 px tall (the count strip, filters and the QC group are in the first screen); jobs board three columns; admin tables scroll inside their panel |
| **Tablet** (1024 x 768, 768 x 1024) | model area full width; **Mechanisms** and **Details** open drawers (closed drawers are `visibility: hidden`, so they are not tab stops); Escape closes and returns focus to the opener; a scrim closes on tap | jobs board becomes one column; admin sub-navigation becomes a horizontal strip |
| **Phone** (390 x 844) | header stacks, drawers as above, the model area is optional content below the header (preview can be skipped); records and forms come first in the reading order | fleet is one card per row; dialogs are full screen; job and completion forms are fully usable |

No page overflows horizontally at any tested size (checked at 1920, 1366, 1024, 768 and 390 px wide).

## 9 Accessibility

- Skip link first; one `h1` per page; landmarks (banner region, main, nav, aside) with names.
- Tree: ARIA tree (`tree`, `treeitem`, `group`, `aria-level`, `aria-expanded`, `aria-selected`), roving tabindex; Up/Down move, Right expands then enters, Left collapses or goes to the parent, Home/End, Enter or Space selects. Tree is the keyboard alternative to the scene.
- Scene elements are focusable buttons with accessible names and `aria-pressed`; the Assemblies buttons duplicate the major ones. There is no pointer-only or hover-only function.
- Focus indicator: two-tone ring (2 px navy line plus 4 px Portal gold ring), so it keeps at least 3:1 on both light surfaces and the navy bar.
- Every input, select and textarea has a visible label; hints and errors are tied by `aria-describedby`; required fields are marked and `aria-required`.
- Colour is never the only signal for status, selection, errors or work markers. Contrast: 37 declared pairs checked, all at or above their thresholds (`docs/evidence/P02/contrast-report.json`).
- Reduced motion: camera fits are instant and shimmer and drawer transitions are disabled.
- Text size: body 16 px, 1.45 line height; standard controls 40 px high, compact buttons 34 px (above the 24 px minimum target size of WCAG 2.2 AA).

## 10 Viewer placeholder contract (for P03 and P10)

What P03 and P10 keep: one selection model and URL parameters; node keys as the only scene identity (the placeholder resolves `data-key` -> equipment binding -> position ID); Overall/Technical semantics; container policy; union-bounds fit with a 0.5 m minimum extent for thin items and a "no visible representation" notice; constant-size labels, decluttering and the Assemblies buttons; the legend; open-work markers by position; fallback states; zero canvases outside the equipment detail; the history request guard. What the real viewer replaces: the SVG geometry (illustrative vertical proportions; horizontal spans use the verified 30 m gauge, 70 m outreach, 20 m backreach), and the pointer-to-selection code with Three.js raycasting.

## 11 Contract observations from this phase

| ID | Observation | Proposed handling |
| --- | --- | --- |
| UX-1 | `JobSummary` (API s2) has `createdBy` but no field telling the UI that a job was previously completed (reopened) or holds committed lines. The UI wants to explain "EQ Team cannot cancel a reopened job" before a failing request | add `reopenCount` (or `previouslyCompleted`) and `committedLineCount` to `JobSummary` in P07; not a blocker, the 409 `job_previously_completed` still protects the rule |
| UX-2 | The fleet response (`openJobs: { pending, current }`) and tree counts (`openJobCount`) cover every count the prototype shows | none |
| UX-3 | "Add job for this selection" and the job form need the selected ancestors; the position and instance IDs already carry them | none |

## 12 Review prompts for the U1 checkpoint

1. Is a placeholder schematic acceptable until P03 delivers the Three.js model, and is the "Assemblies" button row the right text alternative to hover labels?
2. Should Management also see the Admin screens read-only, or is the 403 explanation enough? (Requirement s4 grants Management read of fleet, equipment, work and documents, not Admin configuration.)
3. Is "Include cancelled" in the History panel and the Jobs filter the right place, or should cancelled work have its own view?
4. Does the Fleet group row layout scan well at 1366 x 768 for the user-confirmed fleet quantities (14 QC, 46 RTG, 7 ES; U1-C54, section 48)? Real per-unit identities/models remain under U-07.


---

# P02B additions (SOW V2, P01B contracts, U1-C19)

Prototype-level design contract. Everything below is synthetic and in memory: no persistence, no sign-in (the persona switch simulates the Portal role assignment), no live CMMS connection. Evidence: `docs/evidence/P02B/`.

## 13 Sections, tabs, personas and Access states (S18, S19; DATA s14)

Top bar: CICT mark and **EQ & FAC Asset Management**, the **EQ | FAC** section switch, the tabs of the current section, **Admin** (only with `admin.access`), the persona chip and the persistent **Read-only access** chip for read-only users. EQ tabs: **Fleet**, **Jobs**. FAC tabs: **FAC Dashboard**, **FAC Jobs**. Routes: `/eq/fleet`, `/eq/equipment/{id}`, `/eq/jobs/{special|status|spare-parts}`, `/fac/dashboard`, `/fac/jobs`, `/fac/jobs/{id}`, `/admin/{eq|fac|access}/...`.

| Persona (simulated Portal roles) | Switch | Tabs | Landing on first visit | Notes |
| --- | --- | --- | --- | --- |
| Admin | EQ, FAC | Fleet, Jobs, FAC Dashboard, FAC Jobs, Admin | EQ Fleet | all rights fixed on |
| Management | EQ, FAC | the four view tabs | EQ Fleet | read-only chip in both sections; no write control anywhere |
| EQ Team | EQ, FAC | the four view tabs | EQ Fleet | works in EQ, reads FAC |
| FAC Team | EQ, FAC | the four view tabs | **FAC Dashboard** | works in FAC, reads EQ |
| EQ Team + FAC Team | EQ, FAC | the four view tabs | EQ Fleet | union of rights |
| All tabs switched off (Management with the four view tabs off) | hidden | none | **No access** page | "No access - contact the EQ & FAC Asset Management Admin", explicitly "not an error"; no 403 shell |

Rules: the switch is hidden when only one section is permitted; a switch link opens the last used tab of that section; the last used tab route (path only, no query or record data) is kept in `localStorage` under `eq-maintenance:last-route:<profile>` and used when still permitted, otherwise the role default, otherwise the first permitted tab; blocked or failing storage falls back to the role default (checked). A switched-off tab that is opened by link answers **403 feature_disabled** with an explanation; Admin pages for a non-Admin answer **403 forbidden_role**. The UI re-reads its session at most every 60 seconds, on a persona switch and after a 403 `feature_disabled`; the simulated server reads the live matrix on every call, so a switched-off tab is blocked before the UI has caught up (ACC02).

**Access matrix (Admin > Access)**: 12 features by four roles. Cell states: **Always** (fixed by the Portal role, green lock tag), **Not allowed** (above the role ceiling, dashed tag, no control), **On/Off** (checkbox with a visible On/Off word; 13 toggleable cells). Save is atomic with the matrix version (409 on a stale version) and an optional reason; a request containing a non-toggleable cell is refused as a whole (422 `access_cell_not_toggleable`); the change log lists version, time, actor, role, feature and old -> new. A "check the ceiling" panel sends refused changes on purpose.

## 13a QC tree from the component workbook (U1-C70, D-220)

For QC equipment of the CICT-J526A-STS family the Mechanisms tree shows the component workbook: the 8 workbook assemblies (Trolley, Main Hoist, Catenary, Gantry, Boom, Backreach, Apex, Other) with their sub assemblies and parts, in workbook names and row order, then the approved mechanisms that have no workbook group (05 Control Power, 07, 08, 12, 13, 15, 16). Parts not in the workbook are kept (muted text). A tick "Excel items only" under the filter shows only the 136 workbook parts and their assemblies (count "136 of N"); it also limits the 3D labels. Selecting an assembly or sub assembly selects all its parts in the model (breadcrumb Whole equipment / assembly / sub assembly / part; panel eyebrow Assembly / Sub assembly; Technical tab lists the parts with workbook row, location and approved code); it keeps the camera mode unless none of its parts is drawn in Overall. 3D labels follow the same hierarchy; at part level larger units are labelled first. Old main/sub/part links keep working. RTG and ES keep the approved mechanism tree.

## 14 Crane view right panel current state revision 7

Exactly three full-name tabs in order: **Spare part status** (first/default), **Projects/Special**, **Technical**, in Flat/3D. Preserve keyboard tablist/roving focus, selection-echo and late-response protection. Fresh equipment entry and equipment/selection changes use Spare part status as the default; stale saved Maintenance selection cannot reopen removed content. Scoped search stays below retained tabs with correct placeholder/actions. Remove Maintenance search/panel, CMMS daily jobs, sync messages/source badges and card blinking.

Spare part status retains Original/Replaced/current installation, designation, life/prediction/flags, selected-position Add versus Update and Open in Jobs. Projects/Special retains accepted eligible current/completed summaries, Show rules, Add actions/shared scopes and scoped history links. Technical retains parameters/references/conflicts. Keep exact stable target identity and compact equipment status/header. Full installation/status/progress/correction history stays in permitted Jobs payloads. History beside Update condition (with `eq.jobs.view`) opens below the model with the shared Jobs revision table (U2-C30, D-444; see s69). Display the registered, overdue and due soon count chips between the tabs and search; only Jobs has a flag filter (D-433). Phone/tablet keep the Details drawer and accessible touch targets.

## 15 Fleet and equipment manual status revision 7

Show one manual Ready for OPS or Isolated badge, duration since the recorded event and authorized Update status. Isolated requires reason; history records actor/time. No Auto/Manual selector, correction expiry, Back to automatic, CMMS job count/freshness, Maintenance/Unreported state or blink/pause-blinking. Retain meaningful app refresh/last-record timestamps and errors unrelated to removed sync.

## 16 EQ Jobs three tabs revision 7

Spare parts condition (first and default: bare Jobs links and the Jobs navigation open it, U1-C69 / D-218), Projects/Special, EQ status. Its registered / overdue / due soon chips set the Flag filter (counts stay those of the whole selection; D-219). Remove Daily work, its rows/filter/badges/export/navigation; stale links safely fall back. Retain shared filters, Projects/Special progress/work/cancellation/shared scopes and spare register/history/actions under role permissions. EQ status rows show current value, recorded since/duration, reason and actor; Admin/EQ Team manually update, Management/FAC Team read only. No CMMS-source/automatic/override fields or controls. All history remains truthful/scoped; no job action changes operational status.

### 16.1 EQ Jobs layout matches EQ Fleet (U1-C79 / D-229, supersedes the chip / Flag-dropdown / Board-Tabs layout above)

Every tab uses the Fleet pattern: **KPI tiles that filter** (select again to clear), **one filter bar** (Type All / QC / RTG / ES, Equipment, the tab's own fields, Search, Clear when a filter is set, then Export and the Add action on the right) and **groups**. Explanations are tooltips, not page text.
- **Spare parts condition**: tiles Registered / Overdue / Due soon / Not recorded (counts of the whole selection; the replacement-estimate rule is the tooltip of the Overdue, Due soon and Next replacement headings). No date filter on this tab. One compact table grouped by equipment (group row: type art, code, part count, overdue and due-soon counts). One line per part: Part, Condition, Brand · model, Fitted, Life (`*` = equipment override), Next replacement (date · days), Flag, icon buttons History and Update condition. Type, mechanism codes and remarks (remarks marker) are in the Part tooltip; serial number and description in the Brand tooltip.
- **Special/Projects**: tiles Pending / Current / Completed (select to show one column, cards in a grid), High priority (open) and Cancelled (lists cancelled jobs below the board; replaces "Include cancelled"). The Board/Tabs layout switch and "Apply date range to" are removed: From/To apply to the planned date of Pending/Current jobs and the completion date of Completed jobs. Compact card: title (number, creator, responsible and line count in its tooltip), kind tag, High tag, Hidden tag when hidden, eye switch for dashboard / 3D visibility, equipment, target, planned/done date, one-line progress (update date and latest note in its tooltip), **Update progress** and a **more (...)** menu with Edit details, Start or Return to Pending, Complete..., Cancel... (disabled with its reason as tooltip). A completed job shows only the Admin Reopen in the more menu, in the card header. The job record page is unchanged.
- **EQ status**: tiles Ready for OPS / Long term isolated EQ (filter); tables grouped by QC / RTG / ES like Fleet, Isolated first and tinted; columns Equipment, Status, In status (since date as tooltip), Reason, Updated by, Update. From/To apply to the status history only. **Status history** is collapsed with its count and opens on click.

## 17 FAC screens (S23-S28; SOW V2 5.5, 5.6)

**FAC Dashboard** (management): title with "Updated hh:mm Asia/Colombo - refreshes every 60 s", Pause, Static view, Export (when permitted), Refresh, TV mode; filters Discipline, Type, In-house/Outsource, PIC (all in the URL, with KPI focus); **KPI strip** of eight figures (active, completed this cycle, in progress, on hold, overdue, due in 7 d, on time 30 d, today's checks) where the five that describe job states (completed, in progress, on hold, overdue, due soon) are buttons that filter the lanes (`focus=`, in the URL); **three discipline lanes** (Electrical, Mechanical, Civil) each with a completion ring and rows in the order Overdue, On hold, In progress, Due soon, Pending, then completed in the last 7 days (type icon, name, frequency, PIC, mode, progress bar with quantity and %, status pill with icon + text, due countdown, picture or icon); **live ticker**; **latest-proof carousel** (previous, pause, next, "Photo n of m"); **due load** (8 weeks stacked by discipline, with a text table for screen readers); a collapsible **static list** of every job. Synthetic data is labelled (tag in the title and a note at the foot).

**FAC Jobs**: view switch **My work** (default; overdue, due soon and in-progress, own PIC first with a "Yours" tag), **Board** (Pending, In progress, On hold, Completed this cycle) and **List**; filters Discipline, Type, In-house/Outsource, PIC, Frequency, Kind, Flag, Status (list), search, all in the URL; **one-tap actions**: Done today / Done this week (period jobs), Update progress, Hold / Release; the **Update progress** form (quantity or All done, work date, note, photos with a camera-capturing file input `capture=environment`, up to 5, JPG/PNG, 10 MB; confirmation dialog when the quantity completes the cycle; next due date field for running-hours jobs); hold dialog with a mandatory reason; **job detail** (fields, job picture, current cycle, undo, Admin correction, timeline with who/when/quantity/note/photos, previous cycles with on time / late by n d); **Add one-time job** (FAC Team default on) and **Add recurring job** (only when the master-list right is granted); **Export** (CSV stand-in for the server .xlsx) of exactly the filtered rows. Management sees no action buttons and a read-only tag. On a phone the filters fold, cards are one column, tap targets are 44 px and the update form is full screen.

## 18 Motion and readability rules for moving content (S27; FDB02-FDB06)

- **Steady, measured speed**: the lanes scroll at the Admin setting in px/s (default 20, range 5-80) scaled by the measured row height; frame time is clamped; the loop is seamless (the list is repeated once, the copy is `aria-hidden` and has no tab stops). Measured: declared and measured speed match within 1 % (about 15 rows a minute at the default) with no window deviating by more than 20 %. The ticker moves horizontally at 2.5 times that speed.
- **Stops**: a lane stops while the pointer is over it or focus is inside it; the ticker likewise; the **Pause** button stops all motion and the carousel. Releasing resumes. A background tab does not animate.
- **No layout jump**: the dashboard DOM is built once and patched in place on every refresh. Unchanged rows keep their nodes, boxes keep their rectangles (checked to 0.6 px), the scroll anchor row keeps its place when rows above change, and fixed row heights with clamped text (name 2 lines, hold reason 2 lines) keep the scroll arithmetic exact. A changed row glows for a few seconds and moves to its new group; a new update slides into the ticker with a glow.
- **No focus trap**: one tab stop per lane and one for the ticker (roving tabindex; arrows, Home/End inside); Tab continues to the proof controls, the static list and the rest of the page; Shift+Tab walks back.
- **Static accessible alternative**: skip link "Skip the moving lists to the static list", a collapsible table of every dashboard job in dashboard order with links, and the **Static view** button (`motion=off`) which removes all transforms.
- **Reduced motion**: `prefers-reduced-motion` switches the lanes to a page flip every 8 seconds with a "Page n of m" indicator, the ticker and the carousel stay static, glow becomes a static highlight.
- **TV mode** (`tv=1`): navigation and filters hidden, larger text, whole dashboard in one screen at 1920 x 1080 (and at 1366 x 768 with a compact bottom row), Exit TV mode, signed in as a normal Management user (a role without the tab sees the No access page).
- **Phone** (< 768 px): KPI strip and one combined list without auto-scroll; tablet: lanes in one column.
- **Stale and error**: a failed refresh keeps the last data with "Updated hh:mm ... STALE" and a warning banner; an error shows no data and never presents jobs as completed; empty explains the import.

## 19 Admin additions (S10, S19-S23; ARCHITECTURE s6)

Sub-navigation groups **EQ settings** (Equipment, Models and applicability, Mechanism catalogue, Main-part positions, Specifications, Model bindings, **Spare parts**), **FAC settings** (**Master list**, **Import preview**, **Lists and settings**) and **Access** (Access matrix, section 13).

- **Mechanism catalogue** (U1-C22): **Add main mechanism** (new two-digit code, name, description), **Add submechanism** / **Add sub** per main (main code plus one digit, name, description), **Edit** on every main and sub (name and description; `061` Spreader and `062` Headblock show a lock and keep their names), Activate/Deactivate on mains and subs, "Added by Admin" / "Renamed by Admin" tags and a **Catalogue changes** list with before -> after. Counts stay "16 main / 43 sub" for the delivered catalogue plus "n added by Admin".
- **Main-part positions** (U1-C22): **Add position** (draft, this equipment only: name, submechanism, binding key, kind serialized / quantity lot with unit, source reference) and **Edit** per row (name and source always; key and mechanism disabled once confirmed; kind and unit disabled once history exists), plus a **Position changes** list.
- **Specifications** (U1-C22): **Add specification** (name, value, unit, condition, use Major / Technical, optional main mechanism, source, reason) labelled "Admin-entered"; **Set value... / Change value... / New value...** on every non-conflict row and **Resolve...** on conflicts (value, source, reason); **Edit** on Admin-entered rows; "Earlier values and edits" under a row. Drawing observations are never edited.
- **Spare parts**: spare-part types with default expected life (months, blank = none), **Add type**, rename in place and **Retire / Reactivate** (U1-C22); **Add spare part** and per-position **Add with condition** / **Edit entry** (the register actions of EQ Jobs); a position list per equipment with designation, type and per-equipment life override (1-600 months), reason, and the resulting prediction. EQ Team and Admin can also add spare parts from EQ Jobs and the crane view (U1-C21).
- **CMMS**: removed completely; no Admin page/configuration/sync health or account dependency.
- **Master list**: all FAC jobs, filter and search, add, edit, deactivate (reason) and reactivate; never deleted.
- **Import preview**: counts (111 sheet rows, 114 jobs), the opening-state summary, issues by type with sheet rows and the way each is saved, the known source issues (U-30), the frequencies in the sheet, and a collapsible table of **every job as it would be saved** (blank quantity 1, blank PIC/mode/date stay blank, calculated first due date, opening state, issues); Confirm is simulated and a re-run is refused once progress exists.
- **Lists and settings**: due-soon window, refresh seconds, dashboard scroll speed (validated), frequencies with intervals (tri-annually 4 months, bi-annually 6 months), disciplines and types.

## 20 Contract observations from P02B

Historical P02B observations. CMMS discovery/mapping observations are withdrawn by revision 7; retained unrelated issues still apply.

| ID | Observation | Proposed handling |
| --- | --- | --- |
| UX-4 | The Maintenance tab shows the same CMMS list for every selection because CMMS jobs are equipment-level (DATA s18.1). A user may read this as a defect | the tab says so in one sentence; keep it, confirm at the U1 repeat |
| UX-5 | U-31: Projects/Special lists open jobs only and counts the rest. If the user wants completed special jobs listed too, S07 changes | closed 23 Oct: the user wants completed jobs listed (U1-C23, section 23) |
| UX-6 | The real export has equipment codes such as QC002 and spreader codes SQ0xx; spreaders are separate equipment in CMMS but a part of the crane here | spreader codes stay in the unmatched queue or are mapped by Admin to the crane; P07B/P06 decide (U-33) |
| UX-7 | FAC dashboard lanes show 18 / 55 / 36 listed jobs; jobs completed earlier and not yet due are counted in the ring and KPIs but not listed (D-119) | closed 23 Oct: "dont hide"; they are listed last as "Done, up to date" (U1-C24, section 23) |

## 21 Repair-R02B changes (23 October 2026)

Sections 21-55 are historical accepted refinements; revision 7 supersedes CMMS/automatic/old statuses/blinking/four-tab/six-card details. Preserve unrelated accepted behavior. See section 56 for current proposed scope and confirmation gate.

- **Crane view with the EQ Jobs tab switched off** (D-139): the four tabs keep their current-state content; Projects/Special still lists the open special jobs and the open/completed/cancelled counts, but job numbers are plain text, no tab shows "Open in Jobs" (a short note says the EQ Jobs tab is not available for the role), the header's open-job count is not a link and no job card shows correction history. With the tab on, nothing changes.
- **FAC dashboard row, ticker item and proof caption** (D-140): they open the FAC Jobs record when the user holds FAC Jobs; otherwise the read-only dashboard detail `#/fac/dashboard/jobs/{id}` (same fields, current cycle, previous cycles and timeline; no actions, no picture upload, no photo removal; breadcrumb back to FAC Dashboard). The dashboard **Export** button appears only when the user holds both Export and FAC Jobs, because the export is the FAC Jobs list's export.
- **Dashboard readability** (R02B finding 6): ticker items are two lines (time, who and quantity; then the full job name), 30 em wide, so names are readable (the longest sheet name, 69 characters, still ends with an ellipsis and a tooltip); the due-load chart is drawn flatter (720 x 140) with larger week, count and bar labels (about 14 px at 1920 x 1080 and 18 px in TV mode); on screens at least 1200 x 900 the lanes and the bottom row share the height so the ticker, latest proof and due load are on the first 1920 x 1080 screen with four rows still visible per lane.
- **Status cause text**: an automatic Breakdown/Maintenance shows "Caused by CMMS job N in the plan of <date>"; an automatic Ready for OPS shows "Not in the CMMS plan for <date>"; the status history shows the sync run and its plan date, with no reason for automatic rows.

## 22 U1 round 5 changes (23 October 2026)

- **U1-C20**: EQ Jobs has four tabs; Special/Projects (manual) and Daily work (CMMS) (read-only CMMS) are separate (section 16). Crane-view Maintenance "Open in Jobs" opens Daily work (CMMS).
- **U1-C21**: "Add special job" is the label everywhere (Special/Projects, scoped history, crane-view Projects/Special tab for the whole equipment and any selection, equipment header). EQ Team and Admin add spare parts from Spare parts condition and the crane-view Spare parts tab; Management and FAC Team see neither action and the server refuses them.
- **U1-C22**: Admin adds and adjusts items in Mechanism catalogue, Main-part positions, Specifications and Spare parts (section 19); every change is audited and keeps the previous values.

## 23 U1 round 6 changes (23 October 2026)

- **U1-C23** (answer to U-31): the crane-view **Projects/Special** tab (flat view and 3D page) lists the open **and completed** special jobs of the selection, newest first (completion date for completed jobs, creation date for open ones), each job once; a completed card shows "Completed on <date> (business date)" and its matching positions, never the completion note, corrections or installation details. Cancelled jobs stay a count; at most the 50 most recent completed jobs are listed, with a note when more exist in Jobs. Counts "N open / N completed / N cancelled" are unchanged.
- **U1-C24** (answer to UX-7, "dont hide"): the FAC Dashboard lanes list every active job. Jobs completed earlier than 7 days ago that are not yet due again form the last group, **Done, up to date**, with a green pill and "Next due <date>" (the year is shown when the date is not in the current year) or "No due date". The lane header reads "N in the list · N active".
- **U1-C25** (answer to U-23): the 013 load cell is drawn in the horizontal main hoist rope at the boom tip: in the flat view an in-line link on the rope just landside of the tip with its junction box and signal cable; in the 3D model (draft v1 rev 5) in-line load cells on the four horizontal hoist ropes about 2.6 m from the tip with one junction box per rope side. Labelled "Location approximate". The rope-end anchors stay drawn with the boom-tip sheaves.
- **U1-C26**: every special job and every FAC job has a **Show on dashboard / 3D** (special jobs) or **Show on dashboard** (FAC jobs) switch (`role="switch"`, with a one-line note of where the job appears). One shared setting: what one user switches, everyone sees (Management and TV mode included). Who can switch it: Admin for all jobs; EQ Team for special jobs (job record); FAC Team for FAC jobs (FAC job detail). Management, and the other team, see the state as read-only text. A hidden job carries a "Hidden from dashboard / 3D" or "Hidden from dashboard" tag in the Jobs tabs and stays there, in the history, the job record and the exports (new column "Shown on dashboard"). It disappears from the FAC Dashboard (KPIs, lanes, ticker, latest proof, due load, TV mode, the dashboard-only detail), from the crane view (Projects/Special list and counts, tab badge, tree and label work badges, flat and 3D) and from the fleet-card open-job count. CMMS daily work has no switch. Default for every job: shown.

## 24 U1 round 7 change (23 October 2026)

- **U1-C27** (user reference image of the place; closes U-36): the 013 load cells are at the **boom tip end**. Flat view: the horizontal hoist rope line ends in the in-line load cell at the end of the boom, with its junction box and signal cable. 3D model (draft v1 rev 6): in-line load cells on the horizontal cross-over of the main hoist ropes at the very end of the boom, two per rope side, one junction box per side. Technical mode only; labelled "Location approximate" (D-161). Supersedes the U1-C25 position about 2.6 m inboard.

## 25 U1 round 8 changes: EQ Fleet dashboard (23 October 2026)

Scope: the EQ Fleet dashboard only (`#/eq/fleet`). The FAC Dashboard keeps its current look until the user has reviewed the EQ result (U1-C31); the new rules live in `css/eq-fleet.css`, scoped to the EQ Fleet page, and change no existing token (D-166).

- **Look (U1-C31)**: flat and pastel, professional: light warm neutral page, white cards and tiles with 12-14 px radius and soft shadows, dark slate ink for figures and the selected segment, restrained status accents. No gradients, glow, neon, glass or blur. Order: freshness line (Refreshed, Refresh, CMMS data from, status-meaning chip) with the blink legend, **Pause blinking** and **TV mode** on the right; **KPI tile row** (Active equipment with the three illustrations and counts; Ready for OPS share now, a donut plus the figure, derived from the shown counts; Ready for OPS, Breakdown, Maintenance, Unreported tiles that remain the filter buttons with `aria-pressed`); filters panel; QC, RTG and ES groups. U1-C02 density is kept: cards are at most 60 px high and the whole synthetic fleet fits one 1366 x 768 screen. Tablet: three KPI columns; phone: KPI tiles in two columns (Active and Ready share full width), one card column.
- **Illustrations (U1-C29)**: in-house flat SVGs of a ship-to-shore quay crane (J526A proportions, CICT red, light machinery house), a rubber-tyred gantry crane and an empty container stacker on the cards, group headers and the Active equipment tile (D-164). They are decorative (`aria-hidden`); the type is in the group heading and the card text.
- **Motion: blink (U1-C30)**: active Breakdown cards pulse rose (2.5 s cycle, solid left stripe) and Maintenance cards pulse amber (3.5 s cycle, dashed left stripe), whole card, also in TV mode; Ready for OPS, Unreported and retired cards are still. Below 3 flashes per second; only background, border colour and an inset ring change, so the layout never moves. The status stays as the icon + text badge and in the card's accessible name. **Pause blinking** (`aria-pressed`) and **Pause** in TV stop it and show a steady highlight; `prefers-reduced-motion: reduce` and `motion=off` in the address show the same steady highlight (fill, ring and stripe) without animation; with `motion=off` the control is disabled and shown pressed (D-165).
- **TV mode (U1-C28)**: `#/eq/fleet?tv=1`, also opened by the **TV mode** button with the current type, status and source filters (full screen is requested). Top bar hidden, visible title "EQ Fleet", "Updated hh:mm Asia/Colombo - refreshes every 60 s" on the same poll, CMMS freshness, KPI tiles, groups, larger type (code 24 px, KPI figures about 46 px, card text 16 px at 1920 x 1080), a footer with the status meaning and the blink legend. Read-only for every role that can see EQ Fleet: cards are not links and there are no filters, search, layout switch or Register button; only **Pause** and **Exit TV mode**; **Esc** also exits. The whole synthetic fleet fits one 1920 x 1080 screen; when a fleet does not fit (measured, e.g. at 1366 x 768 or with a larger fleet) the cards are split into pages that each fit, with "Page n of m" and a turn every 10 s; the KPI tiles stay on every page; Pause stops the turn, the data keeps refreshing (D-163). A role without EQ Fleet gets the 403 / No access page and no TV.


## 26 U1-C32: one crane viewer (23 October 2026)

This section supersedes the SVG viewport and separate P03 page descriptions in sections 5 and 10 and the separate flat/3D implementation requirement. The QC equipment detail now has a **3D / Flat** button group using one drawing-derived model. Flat is a fixed side elevation (landside left, waterside right), with rotation disabled and pan/zoom retained. 3D restores perspective orbit. Overall/Technical is a separate display choice. Tree, selected equipment/part, information tab, labels, isolation and work-marker settings stay shared across the camera switch.

The four tabs remain Maintenance, Projects/Special, Technical and Spare parts. Reset clears selection/isolation, restores labels and folds the tree, keeping the current Flat/3D camera mode (U1-C34 / section 28), Overall/Technical and the active tab. Zoom and Fit are explicit buttons as well as pointer gestures. The mode is addressable as `view=flat` or `view=3d` in the equipment route; reload and saved links preserve it. The Isolate area dropdown opens a physical area with its manifest descendants (section 27); these containers are separate from the maintenance mechanism hierarchy.

The disposable development register offers the reviewed model on QC01 and QC02 after binding activation. Unverified/other equipment retains its records-only fallback. Both camera modes need WebGL; unavailable graphics, failed model loading and context loss retain tree/panel access, with Retry for load/context failures. No second drawing is loaded as a fallback. The model and renderer are disposed on leaving the equipment page. No canvas is allocated for fleet/FAC/jobs routes. Legacy P03 links redirect into the shared detail using exact semantic keys.

Local prototype only; existing drawing approximations and synthetic fixture notices apply. Production acceptance remains NOT RUN.


## 27 U1-C33: default Flat and area isolation (24 October 2026)

User request: default Flat; fill the available viewport on default/reset; extend yard/sea with sea 5 m below rail; replace physical-assembly buttons with a dropdown that isolates the chosen area and all included parts.

As implemented for C33 (Reset superseded by section 28 / C34): Flat is the default and Reset returns to the full Flat crane. Full-crane camera framing uses crane bounds (excluding scenery) with 8% margin, adapts to viewport aspect and refits on resize. The Isolate area dropdown replaces both the machinery-house-only control and bottom chips; all 11 manifest containers open in Technical mode, fitted with their descendant parts. Part selection retains isolation; selecting an unrelated mechanism exits it. Whole crane exits isolation; Reset also restores labels and clears selection. The environment is hidden during isolation.

The extended yard and sea are decorative viewer context, outside maintenance identity and camera bounds. Rail/yard level is y=0; sea surface is y=-5 m per the user. The quay edge remains at x=5.3 m as in the existing drawing context; horizontal extents are illustrative. Crane GLB, manifest and original source authorities are unchanged.

Checks: `node tools/p02b/check_flat_isolation.mjs` (18 assertions: default, framing, levels, 11 areas, part selection, reset, phone width, no browser errors). Shared-viewer regression: 11/11 after replacing the old isolate-button test with the dropdown and applying the new Reset rule. Desktop and isolated-area screenshots inspected. Evidence: `docs/evidence/U1/flat-isolation/`. Local synthetic prototype only; U1 approval remains pending, no production acceptance or deployment.

## 28 U1-C34: area tabs, compact toolbar, sea and 3D home (24 October 2026)

All four tabs work for a selected physical area. Maintenance shows today's equipment-level CMMS work with source/freshness (compact panel copy per section 31). Projects/Special lists open and completed jobs targeted at included part positions or with committed replacement lines at those positions, each job once, with the existing hidden-work exclusions and current-state fields. Spare parts shows registered included positions. Counts match those lists. Technical lists included parts by mechanism; selecting a part retains isolation and opens the part's own scope. Empty areas show the relevant empty-state message. A physical area does not acquire a history identity; jobs targeted only at whole equipment or broad mechanisms are not assigned to an area by inference.

Desktop: one compact control row, with Isolate area and its dropdown inline, Fit, labelled + / minus zoom buttons, Reset, Labels and Open work. Accessible names preserve the full actions; button targets remain 44 px. On phones the controls wrap and the inline area field occupies a separate row. Any narrow-desktop overflow scrolls within the toolbar, not the page.

Flat is still the initial default. Entering 3D starts at the supplied three-quarter view with boom to the right and the quay/sea below. Reset preserves the current camera mode: 3D returns to that reference framing; Flat returns to the full side elevation. Selection/isolation clear, labels turn on and tree folds reset; display mode and panel tab stay selected. This supersedes C33's forced-Flat Reset. Framing responds to aspect ratio, including selected/isolated areas after resize.

Yard/rail stays at 0 m; sea stays at -5 m. The water surface now has restrained static wave detail and waterline colour, with a quay coping strip. Context is decorative, unpickable, excluded from crane bounds and hidden in isolation. No crane geometry, source authority or manifest change. U1 remains incomplete and unapproved. Current local prototype evidence: `docs/evidence/U1/viewer-refinements-c34/REPORT.md`.

## 29 U1-C35: update a spare part from the selected view (24 October 2026)

An already registered selected part shows **Update condition** in its spare-part card, including when its condition is Not recorded. This opens the same condition dialog used in Jobs, for that exact equipment-specific position: record Original when appropriate, record a replacement, amend the current item, or edit remarks. Saving closes the dialog and refreshes the current card, dates, predicted replacement and flags from shared state, without navigation or a duplicate registration. Selection, camera mode and area isolation remain intact. Previous values stay in the register's history. Cancel and invalid submissions leave records unchanged.

An unregistered selected part retains **Add spare part**, prefilled with the selected position; after saving, its card shows the new state and Update condition. Whole-equipment, mechanism and area summaries keep Add for registering other positions and offer Update condition on each registered card. Management remains read-only; EQ Team/Admin write permissions and Admin-only type/life settings remain as specified. This is in-memory prototype behavior; reload restores fixtures. U1 remains incomplete/unapproved. Evidence: `docs/evidence/U1/spare-panel-c35/REPORT.md`.

## 30 U1-C36: compact equipment summary card (24 October 2026)

Only the equipment name/summary card is compacted. Desktop uses a small identity/status row with actions at the right and a full-width metadata row underneath. Type, name, status, duration/since, model, freshness, manual reason and open-work link remain visible; the source explanation remains on the source chip's tooltip, avoiding a repeated long sentence in the header (Maintenance copy further shortened by section 31). Smaller padding, typography and status badge reduce height. Phones wrap metadata and actions inside the card and retain 44 px action targets. Manual-correction and read-only states remain supported. Blue app navigation and EQ/FAC job headers are unchanged. U1 remains incomplete/unapproved. Evidence: `docs/evidence/U1/compact-header-c36/REPORT.md`.

## 31 U1-C37: concise crane information panels (24 October 2026)

The user's annotated Maintenance paragraph identifies the text to clean up: repeated explanations about automatic status, scoping, history locations and prototype implementation. Maintenance now shows status/source badges, meaningful manual reason when present, today's actual equipment jobs and the last-success time. A compact Stale badge remains visible when required. Remove the automatic source/cause paragraph and repeated equipment-level scoping/footer text; causes and historical details remain in EQ Jobs.

Projects/Special leads with scoped counts and job cards. Spare parts leads with counts and current registered parts, dates, predictions, missing-data reasons and Update/Add actions. Remove introductory tutorials and repeated estimate footnotes; Next predicted replacement retains its calendar-estimate qualification in a tooltip. Empty selections keep concise factual labels. Technical retains identity, values, drawing references and unresolved conflicts, including both gantry-speed observations and the total-lift-height qualification. Remove implementation-binding and drawing-handler paragraphs; source/family/reference qualifications use compact labels and tooltips. Physical areas show the included-position count and the real grouped part links.

These presentation rules apply to the same four panels in Flat and 3D without changing their data scopes, current-state projection or permissions. Global prototype provenance remains visible. U1 remains incomplete/unapproved; P04 is Not started. Evidence: `docs/evidence/U1/panel-cleanup-c37/REPORT.md`.

## 32 U1-C38: FAC Dashboard follows the EQ style (24 October 2026)

Use EQ Fleet's warm grey page, separate white rounded cards, subtle borders/shadows, dark figures and compact headings. The supplied image informs the selective yellow accents: progress bars, completion rings and the TV control. Avoid coloured discipline header bands, full tinted rows, decorative gradients and oversized introductory copy. All eight existing figures remain, now above the filters, with a number-first layout. Desktop uses three discipline columns with individual job cards; each card keeps its picture/icon, two-line name, frequency/PIC/mode, status/due and quantity progress or hold reason. Full names and metadata remain in accessible labels/tooltips.

Retain continuous vertical movement, the updates ticker, pause/resume, keyboard handling, photo carousel and 60-second refresh. Static view and the full table remain available. Reduced-motion mode uses discrete pages; phones show a static combined list. TV hides navigation/filters and uses larger type in a bounded grid, including proof and the eight-week due load on one 1920x1080 or 1366x768 screen. Normal wide desktop shows three cards per lane; this replaces the older four-row density target while preserving all jobs in the moving loop. Smaller normal screens scroll vertically. Colours/styles are scoped to FAC Dashboard; shared shell, EQ and FAC Jobs retain their styles. Evidence: `docs/evidence/U1/fac-dashboard-c38/REPORT.md`. U1 remains incomplete/unapproved.

## 33 U1-C39: compact search below all four information tabs (24 October 2026)

Maintenance, Projects/Special, Technical and Spare parts share a single-row search immediately below the tabs. It has a contextual placeholder/accessible label, a small shown/total count when searching and an accessible clear button. Desktop fields are 32 px high; phones retain 44 px targets. Filter locally on input without rebuilding the viewer. Match all words without case sensitivity against each displayed job/part record or technical field; do not retrieve additional history. Technical labels and values stay paired, and source qualifications remain with matching specifications. Hide groups with no matching items and show a concise no-match message. Status context, total scope badges and actions are retained.

Each equipment/scope/tab keeps an independent in-memory query; camera changes and refreshes reuse it, while another scope starts with its own value. Clear and Escape restore the panel; Escape with text does not close the phone drawer. The same implementation serves Flat and 3D. Evidence: `docs/evidence/U1/panel-search-c39/REPORT.md`. U1 remains incomplete/unapproved.

## 34 U1-C40: Fleet in the equipment summary (24 October 2026)

Place the Fleet navigation link, styled as a button, immediately before Correct status in the top equipment card. Remove the repeated equipment-code breadcrumb and its empty desktop row when the whole equipment is selected. For a selected mechanism, part or physical area, keep useful ancestor breadcrumbs and a Whole equipment root link. Keep phone Mechanisms/Details controls reachable. Fleet uses the same compact desktop and 44 px phone heights as adjacent actions. Both Flat and 3D use this header. Evidence: `docs/evidence/U1/header-nav-c40/REPORT.md`. U1 remains incomplete/unapproved.

## 35 U1-C41: compact EQ/FAC Jobs workspaces (24 October 2026)

Remove visible page introductions and redundant section headings/descriptions; retain accessible h1/region names. EQ starts with its four tabs and shared filters, followed by special-job filters with Export/Add aligned at the right. FAC keeps collapsible filters and a layout/count/action toolbar below them; phone actions remain outside the collapsed filters. Phone fields use two columns with full-width search and no intrinsic date-field overflow.

Put the shared visibility checkbox at the top right of job cards, visibly labelled Show, and in the FAC list. Explain its shared dashboard/3D effects, audit and retained history/export in a tooltip on hover or keyboard focus, associated with the control through aria-describedby. Keep compact controls in detail headers for direct links, removing the old block below Details. Read-only roles see Show: On/Off. Reuse existing audited setters and query scopes. Phone targets are 44 px. Evidence: `docs/evidence/U1/jobs-cleanup-c41/REPORT.md`. U1 remains incomplete/unapproved.

## 36 U1-C42: plain FAC cards and direct quick edits (24 October 2026)

FAC cards use equal thin neutral borders without status-coloured left stripes, modest corners and neutral icon backgrounds. Retain meaningful status/due labels and progress. Writers can toggle Show from the card; a read-only state must not be mistaken for writer mode. Leave review previews in FAC Team mode when demonstrating editable FAC work.

Quick edit opens the existing authorized form without navigating away: progress/date/note/photos for FAC work, or job details where master-list or eligible own one-time editing is already allowed. When Quick edit edits job details, Update progress stays separate. Preserve held/finished-cycle restrictions, independent capabilities and existing EQ card Edit. Saving refreshes the card in the same board/list view. Evidence: `docs/evidence/U1/jobs-cleanup-c42/REPORT.md`. U1 remains incomplete/unapproved.

## 37 U1-C43: one-row EQ/FAC card actions (24 October 2026)

Keep all card actions on a single compact line. Desktop controls are 32 px high; phones retain at least 44 by 44 px targets. FAC phone buttons use clear text labels without redundant icons. EQ Open/Edit/Cancel use labelled icons with tooltips; Start/Pending/Complete remain concise text, and Pending retains its full Return to Pending accessible name. Keep full detail-page labels. Preserve disabled cancellation explanations and all dialog/command behavior. Extremely narrow rows may pan horizontally within the card instead of wrapping or widening the page.

Retain the explicit Update progress label, replacing C42's progress-form Quick edit alias. Keep Quick edit for job details where authorized and leave Show unchanged. Evidence: `docs/evidence/U1/job-actions-c43/REPORT.md`. U1 remains incomplete/unapproved.

## 38 U1-C44: compact FAC filters and manual lane scrolling (24 October 2026)

Keep the filter row hidden by default with no reserved height. Put a 44 px labelled filter icon in the toolbar; expose expanded state, the controlled form and active-criteria count. Collapse without clearing criteria; Escape collapses and returns focus. Retain visible labels for Discipline, Type, In-house/Outsource and PIC when expanded. Add Search jobs without a visible syntax hint (user follow-up): case-insensitive substring matching, `*` any text and `?` one character; punctuation otherwise literal. Search job description/number, PIC and discipline/type/mode/frequency/remarks; combine with existing filters and use the same population for all dashboard blocks and export.

Each discipline viewport accepts vertical wheel scrolling independently while hovered or paused. At a boundary allow the page to scroll; preserve browser zoom gestures. Static view scrolls natively, reduced-motion mode moves by discrete pages and phones retain the combined static list. Keep keyboard roving focus, auto-resume after pointer leave and TV layout. Evidence: `docs/evidence/U1/fac-controls-c44/REPORT.md`. U1 remains incomplete/unapproved.

## 39 U1-C45: completed FAC progress colour (24 October 2026)

In FAC Dashboard, completed quantity bars and their quantity/percentage text use the same green as Completed/Done status labels when done reaches a positive target. Partial progress keeps yellow; zero targets do not imply completion. Apply to discipline lanes, duplicate moving rows and the phone combined list. Keep job statuses, quantities and FAC Jobs styling unchanged. Evidence: `docs/evidence/U1/fac-completed-c45/REPORT.md`. U1 remains open and unapproved.

## 40 U1-C46: short, clear interface explanations (24 October 2026)

Fixed help text should explain one idea per sentence. Use short labelled points when several rules must stay visible, including automatic/manual status, replacement estimates, role limits, catalogue/position editing and import constraints. Keep action labels consistent with their buttons. Retain important warnings and prototype/source qualifications; do not shorten actual job descriptions or technical observations. Keep internal phase IDs, implementation details and request keys out of ordinary guidance. Desktop and phone copy must wrap inside its notice. Evidence: `docs/evidence/U1/status-copy-c46/REPORT.md`. U1 remains open and unapproved.

## 41 U1-C47: spare-register action row (24 October 2026)

Keep History and Update side by side in the spare-register Actions cell. Allow enough intrinsic width for both buttons without shrinking or wrapping their labels. On narrow screens the existing table wrapper scrolls horizontally. Management retains History only. Evidence: `docs/evidence/U1/spare-actions-c47/REPORT.md`. U1 remains open and unapproved.

## 42 U1-C48: EQ job-card links (24 October 2026)

Use each EQ job title as the job-details link, like FAC Jobs. Remove the separate card number link; retain numbers in record headings, search and accessible card identity. Omit the visible cancellation-unavailable paragraph on cards. Keep its reason available through the Cancel tooltip and screen-reader description, without changing cancellation eligibility. Apply to Board and Tabs; retain Show, status/kind badges, actions and detail-page information. Evidence: `docs/evidence/U1/job-links-c48/REPORT.md`. U1 remains open and unapproved.

## 43 U1-C49: first-row EQ job titles (24 October 2026)

Place the linked title first in each EQ card header, with badges and Show to its right. The title can wrap naturally, while badges wrap within a bounded group. Keep full names, clear separation, keyboard links and existing controls on desktop and phone. Board and Tabs share the same header. Evidence: `docs/evidence/U1/job-heading-c49/REPORT.md`. U1 remains open and unapproved.

## 44 U1-C50: EQ special-job progress (24 October 2026)

Cards and details show a compact percentage bar, latest work date and note (up to two lines on cards, full history in details). Completed progress uses green. Pending starts at 0%; existing Current jobs without a recorded estimate show Not updated. Keep the first-row title link as the route to details and remove the separate Open job details action. Preserve Show, badges, metadata, existing edit/state controls and one-row actions with local panning on narrow screens.

Update progress is the primary action for writable, active, noncancelled jobs. Require a whole percentage from 0 to 100, work date and note. At 100%, the same form becomes completion, requiring existing replacement-position/item/quantity/date fields when relevant; repairs take no replacement lines. Completed cards have no progress action. Partial updates start Pending work when above zero, preserve operational equipment status and append previous/new estimates with actor/date/note. Show clear field errors and preserve typed values on stale-version conflicts. Read-only users see summaries without mutation controls. Reopened jobs retain history/installations, clear their active estimate, and can re-complete with committed lines without duplicates. Prototype data remains in memory for the current page view; evidence uploads are not implemented. Evidence: `docs/evidence/U1/job-progress-c50/REPORT.md`. U1 remains open and unapproved.

## 45 U1-C51: Projects and shared type-wide jobs (24 October 2026)

Add Project to Kind, filters, cards and current-state panels. Put labelled EQ type and Equipment fields first in Add special job. Selecting a type filters Equipment to active members plus All [type] equipment; changing type clears prior equipment/component targets. Keep individual equipment selection and its existing component scope. All equipment uses whole-equipment scope and a short notice: one shared job, shared progress/completion, including equipment added later. The same choices fit phones and retain keyboard/label/error behavior.

Type-wide jobs have one Jobs card/count/export entry with an All [type] equipment label and member count. Each active member's current-state page shows the same job and title/detail route. Shared detail links current members and explains future inclusion. Progress, completion, Show, cancellation and reopening update the one record across pages. Later equipment sees the existing shared state, including completion; it gets no invented installation. Scope/type cannot change after creation. Retired equipment is outside the live type scope and open shared work prevents member retirement. Project replacement lines are optional; Replacement keeps required lines and Repair takes none. Fleet replacement choices identify equipment codes and real positions, with atomic scope validation. Keep prior progress, role/creator permissions, one-row actions and the current-state/history boundary. Evidence: `docs/evidence/U1/fleet-jobs-c51/REPORT.md`. U1 remains open and unapproved.

## 46 U1-C52: equipment workspace dashboard styling (24 October 2026)

Use the approved mockup's existing dashboard palette: warm-neutral page, white cards, equal neutral borders, dark text, restrained shadows and navy/gold shell. Keep one compact equipment identity/status/source/model summary with existing actions. Use a quieter selected tree row and neutral count badges. Place Flat/3D, Overall/Technical and area selection above the model, with label/work/camera controls below. Overall starts with six key assembly labels; Technical and selected scopes retain all relevant labels. Preserve geometry, camera interaction, selection, isolation, source qualification and legend.

Consolidate the information tabs, search and one All/Open/Completed filter row into a sticky header. Hide repeated whole-equipment headings visually on desktop while retaining accessible names and visible selected-scope context. Use independent neutral title-first special-job cards; kind/target is plain metadata and status is explicitly labelled. Keep dates and current matching positions. Store record numbers in search, accessible link identity, tooltips and details. Search and status filtering combine in place and retain criteria across Flat/3D; announce results and no matches. Cancelled is a count/link to the existing authorized Jobs list, not an expansion of current-state data. View in Jobs/title links and scoped Add retain existing permissions. Do not add private progress/history to these panels.

Phone Mechanisms/Details drawers remain opaque, full height and closable with 44 px targets and no page overflow. Keep reduced motion, keyboard tab/title navigation and Escape search clearing. Apply the same neutral borders to RTG current-job summaries while preserving its model availability boundary. Evidence: `docs/evidence/U1/equipment-style-c52/REPORT.md`; approved mockup: `artifacts/mockups/equipment-dashboard-c52/`. U1 remains open and unapproved.

## 47 U1-C53: fleet toolbar cleanup (24 October 2026)

Omit the Breakdown/Maintenance cards-blink legend from the normal fleet toolbar and TV footer. Put Refresh first in the right-aligned action group, followed by Pause blinking and TV mode; wrapped phone actions remain right-aligned. Keep the left-side refreshed timestamp, CMMS freshness and automatic-status explanation. Error-state Refresh uses the same placement; TV remains read-only with its existing Pause/Exit controls. Actual card blinking and pause/reduced-motion rules are unchanged. Evidence: `docs/evidence/U1/fleet-toolbar-c53/REPORT.md`. U1 remains open and unapproved.

## 48 U1-C54: complete fleet quantities (24 October 2026)

Use 14 QC, 46 RTG and 7 ES members (67 active in the default prototype), ordered numerically within type. Fleet cards/table, the total/type/status KPIs, search, type filters, EQ status board, all four EQ Jobs equipment filters, job creation, shared type-scoped membership, Admin equipment and CMMS mapping choices read the same register. Normal mode can scroll; TV retains measured paging with all 67 members reachable without page scrolling at 1920x1080 and 1366x768. Phone search reaches the last member of each type with no horizontal page overflow. No layout-specific equipment totals are hardcoded.

Use the user-approved QC01-QC14, RTG01-RTG46 and ES01-ES07 business codes (U1-C61). Added equipment and the former retired RTG 07 example start active/Unreported with no assumed model/part positions/history/commissioning date/CMMS mapping. Existing demonstration records retain their stable IDs and synthetic provenance. Equipment-level jobs are available immediately; component/spare-part work still requires verified model/confirmed positions. The 67-member population supersedes earlier measured 17-row/16-active fixture descriptions, not the retained historical evidence. The register remains configurable with later additions and retirement. Evidence: `docs/evidence/U1/fleet-size-c54/REPORT.md` and `docs/evidence/U1/equipment-codes-c61/REPORT.md`. U1 remains open and unapproved.

## 49 U1-C55: compact FAC dashboard header (24 October 2026)

Remove the duplicate visible FAC Dashboard title and its Prototype, synthetic progress badge. Retain a screen-reader h1 and the refresh timestamp, with no extra timestamp margin. Normal top padding is 8 px; keep the existing action sizes, wrapping, dashboard sections and TV layout. The shared header remains compact in TV mode. Evidence: `docs/evidence/U1/fac-heading-c55/REPORT.md`. U1 remains open/unapproved.

## 50 U1-C56: compact proof/due-load cards and taller feeds (24 October 2026)

Omit the visible due-load explanatory footnote. Latest proof uses an image at left with controls/photo count above the caption at right; the controls no longer consume a separate full-width row below the image. Desktop photo controls are 28x28 px with accessible names, keyboard behavior and focus rings; phone/coarse-pointer controls stay 44x44 px and the photo count can wrap. Captions and job links remain readable. Shorten the normal desktop bottom row to 152 px and increase main feed height by 56 px at 1920x1080; TV uses 144/128 px bottom rows at 1920/1366 while its feed grid takes remaining space. Keep normal narrow-screen page scrolling, chart data/legend, all carousel actions and current filters. Evidence: `docs/evidence/U1/fac-bottom-c56/REPORT.md`. U1 remains open/unapproved.

## 51 U1-C57: full-width charts and three-card row (24 October 2026)

User-approved order: Latest proof / Completion trend · 4 weeks / Due in the next 8 weeks. Use three equal columns on desktop/TV with the existing 152 px normal and 144/128 px TV row heights. Main feeds retain their C56 height. Normal screens below 1200 px and phone TV stack cards; each phone chart is 120 px high. Keep proof controls beside the image and readable captions within the narrower card.

Both SVG charts use actual plot width/height after layout; bars span the available horizontal space and labels keep their pixel sizes rather than shrinking/stretching in a fixed-ratio box. Resize and refresh redraw geometry without resetting the feed offsets. Preserve chart accessible names, eight due weeks, four completion weeks, discipline legend/segment titles and equivalent screen-reader tables. Empty searches render zero weeks, not fabricated bars or percentages. Trend definition and filters: DATA section 18.4 / D-201; current week is explicitly week-to-date in the heading tooltip and accessible chart name. No new footer guidance. Evidence: `docs/evidence/U1/fac-charts-c57/REPORT.md`. U1 remains open/unapproved.

## 52 U1-C58: larger proof photo within fixed card (24 October 2026)

Desktop/TV proof figures fill their available height with a responsive left image column, bounded between 128 and 184 px in normal/tall layouts. Short TV layouts use a smaller share to retain readable full captions. Images use contain sizing, preserving the whole photo and its proportions. Controls/count stay above the caption at right, with existing sizes and actions. Card/row/feed heights stay fixed; phones retain their earlier dimensions and touch targets. Evidence: `docs/evidence/U1/proof-preview-c58/REPORT.md`. U1 remains open/unapproved.


## 53 Temporary management walkthrough before U1 approval

24 October 2026, U1-T01 / B-22 / D-203; requirements only, BUILD not started. Follow `documents/prompt-pack/TEMP_MANAGEMENT_WALKTHROUGH.md` and SOW V2 section 2A. At root port 5312 show the existing Portal login design; blank, single-field and arbitrary inputs all proceed without validation, configuration, credential requests or storage. Show the same Portal launcher with UMMS, PayPrep and Safety as inert cards plus EQ & FAC Asset Management. The fourth card opens the unchanged default EQ Fleet using the existing EQ Team persona and landing rules; subsequent EQ/FAC workflows remain as committed.

Use the Portal's existing branding/layout/styles as the visual reference; do not implement Portal administration, users, roles, password features or real app/auth integration. Preserve existing prototype state/permissions, Flat/3D parity, FAC TV/motion and responsive behaviour. Temporary files/wiring must be isolated and manifest-listed. Before U1 approval remove the temporary layer and verify direct EQ/FAC entry. The initial reference is `8303f8b8a55f41983bdcc77363ddbf13d2892383`; retain all accepted EQ/FAC U1 refinements and remove only temporary wrapper edits. Verify the cleaned app against that initial commit plus accepted changes, then record its exact commit/tree for U1. Login/Portal feedback is deferred to P05 actual integration. TD01-TD08 are separate temporary checks and remain NOT RUN. Earlier statements that no sign-in exists describe the committed app; the proposed presentation screen establishes no authenticated session and is removed before U1 acceptance.

## 54 U1-C59: equipment summaries and compact KPI icons (25 October 2026)

Active equipment, Ready for OPS, Breakdown and Maintenance show QC/RTG/ES text counts beside the headline. Type filters scope both headline and summary; other filters keep existing KPI scoping. Include zero status counts for selected active types. Percentage is Ready divided by active total (zero when empty). Retain four keyboard-operable status-filter buttons in normal mode and read-only cards in TV.

Use a single 14 px decorative icon beside each visible KPI label, per the user's later "add KPI icons" instruction. Remove large icon bubbles, equipment illustrations and donut from this strip. Percentage and Unreported use narrower desktop columns; medium screens keep three columns and phones use a full-width total plus paired cards. Allow count rows to wrap locally without page overflow. Preserve TV paging and no page scrolling. Evidence: `docs/evidence/U1/fleet-summary-c59/REPORT.md`; D-208. Retain through temporary-wrapper cleanup; U1 remains open/unapproved.

C59 correction / D-209: the user's "?? no icons?" feedback supersedes removing equipment illustrations in the preceding paragraph. Show existing QC/RTG/ES illustrations above their code/count pairs on the total and three status cards (30x19 px desktop/TV, 26x17 px phone). Preserve visible type codes/counts and decorative SVG semantics. Small label icons remain; large bubbles/donut stay removed. Evidence: `docs/evidence/U1/fleet-equipment-icons-c59/REPORT.md`, 27/27 focused checks.

## 55 U1-C62: compact demo banner (26 October 2026)

Display only the PROTOTYPE label and Prototype controls button in the shared EQ/FAC banner. Remove the long synthetic-data/persistence/sign-in/CMMS/persona sentence per the user's instruction. This replaces earlier visible-banner wording; the underlying prototype behavior and documented limitations remain. Controls retain accessible expanded state, keyboard operation and close action. D-210; evidence `docs/evidence/U1/compact-demo-banner-c62/REPORT.md`. U1 remains open/unapproved.


## 56 U1-C63 management revision 7 documented 28 October 2026

This is the proposed UX, not an implemented refinement. Apply the eight-request scope matrix only after user confirmation. Replace former Breakdown category with Long term isolated EQ (= manual Isolated, no duration threshold). The only operational statuses are Ready for OPS/Isolated, explicitly initialized with no guessed Ready or Unreported. Preserve legacy events while requiring manual review of old current values.

Fleet has four cards across the available width: Active equipment, Ready for OPS percentage, Ready for OPS count, Long term isolated EQ count. Remove Maintenance/Unreported cards and obsolete source controls, sync text and all card blinking. Retain the approved small status/equipment icons, QC/RTG/ES summaries, type/search/status filters, Include retired, Cards/Table and TV. All four KPIs use active type/search population; retired excluded; status filters affect detail rows, not the KPI denominator. Empty percentage is a dash. Count cards reconcile: Ready + Isolated = active. Reflow desktop/tablet/phone/TV without blank removed-card slots or page overflow. AM01-AM11 and affected regressions remain NOT RUN.

Earlier dated UX sections describing six KPIs, four crane/Jobs tabs, CMMS or status blinking are historical and superseded where they conflict. Keep accepted unrelated EQ work/part/geometry/history/permissions and FAC cycles/photos/moving/reduced-motion/TV. Fresh independent review and cleaned-app TD07-TD08 are needed before explicit U1 approval; P04/P05 remain Not started.

## 57 U1-C64: uniform Fleet cards and Isolated pulse (28 October 2026)

Remove the annotated thick red left strip from the Isolated equipment card. Every card retains a normal uniform 1 px boundary, its equipment illustration, status badge and readable information. Active Isolated cards pulse their whole background from pale rose (#fff5f6) to a restrained rose tint (#f6dce1) and back once every 2.5 seconds, using smooth easing. Opacity, text, border width, transform and layout do not animate. Ready for OPS and retired cards remain static; the Table remains static.

Keep one compact Pause / Resume control beside Refresh and TV mode in normal layouts and beside Exit in TV. Keyboard/touch operation and aria-pressed describe the effective pause. TV Pause stops both card pulses and the existing 10-second page rotation. User pause survives filtering, search, rerender, refresh and entering/exiting TV in the current session. motion=off and prefers-reduced-motion suppress motion and show disabled Motion off; preference changes take effect live without reload, preserving the user's pause choice. No blink legend or explanatory panel is added.

Status remains explicitly manual and persistent; pulse timing cannot alter equipment state, jobs or history. CMMS/sync/daily EQ work/automatic status stay removed. D-212 is a narrow exception to C63's blanket no-motion requirement, with current acceptance mapping in `docs/evidence/U1/fleet-isolated-c64/REPORT.md`. Local prototype checks and screenshots are separate from formal working-app acceptance. Retain this refinement through temporary-wrapper cleanup; fresh independent review pending, U1 NOT APPROVED, P04/P05 Not started.

## 58 U1-C65: QC technical areas and component data (29 October 2026)

The Area selector gains "Trolley rails and catenary trolleys": girder and boom A75 rails with rubber pads, clip pairs, the boom-hinge joint and end stops, and the landside and seaside catenary trolleys with their rope rollers, idlers and sheaves. The back reach adds the catenary rope tensioners; the machinery house adds the rope re-reeving device. All are selectable parts in Flat and 3D, Technical mode, with the existing labels, isolation and Reset behaviour.

In the Technical tab, an isolated area lists its component data groups (title, label / value rows, row or group source) above the included parts; a selected part shows the groups that describe it after its position data. A one-line note states that values are drawing-family data, not measurements of this crane. Rows filter with the existing technical-data search. Where sources differ, both values are shown in the row.

## 59 U1-C66: selected-part label and rope paths (29 October 2026)

The selected part's label in Flat and 3D is a filled chip in the selection colour with white 13 px bold text and a white / yellow ring, drawn above all other labels, with its leader line in the selection colour; other labels keep their pale style. The highlight is static. Ropes in the model run tangent to the sheaves they wrap, rest on their rollers and idlers, and do not pass through structure.

## 60 U1-C66 follow-up: label modes and Technical on part selection (29 October 2026)

Below the viewer, a Labels group offers Key parts, Selection and Selected only (the pressed one is the current mode). Key parts is the default and returns with Reset, whole equipment and area isolation; selecting a mechanism switches to Selection; selecting a part switches to Selected only and, from Overall, to Technical so the part is always visible and fitted. The user may change the mode at any time; it persists across Flat / 3D.

## 61 U1-C86..C89: changes registered at TD07 (21 November 2026)

Registered from the cleaned tree; see D-237..D-240. **EQ Fleet:** active cards show a red "Overdue n" spare-part tag (C86); the KPI row has five cards, the four of section 53 plus **Spare parts overdue** with its QC/RTG/ES breakdown, which filters to equipment with overdue parts (C87; supersedes "four cards" in section 53 and the revision-7 summary); RTG group heading "Rubber-tyred gantry cranes (RTG)". **FAC Dashboard:** no Completed KPI card (C88). **QC equipment page:** opens in 3D only, saved Flat links open 3D with their equipment and selection (supersedes the Flat default of sections 27-28 for QC); Mechanisms panel collapsed by default behind a toggle; Excel items only checked by default; Spare part status cards show Specs (original parts) or History (replaced parts) (C89; superseded by D-243: each part is one line that opens to its current record, and replaced parts keep History; no Specs action).

## 62 Repair-U2 working-app parity (23 November 2026)

- The React shell, Fleet and TV, equipment, EQ Jobs, FAC Jobs, FAC Dashboard and TV, and Admin follow the approved prototype layout and artwork. The working shell carries the Portal return and sign-out controls, section-specific read-only status, and actual feature grants. The prototype persona switch, banner and controls are reference-only.
- EQ Jobs shows Spare parts condition, Special/Projects, EQ status and Technical data. The Special/Projects board uses type and equipment filters, a compact card title, audited Show switch, Update progress and More. Choose EQ type then one equipment item or all active equipment of that type in Add special job. Choose 100% in Update progress to enter completion details directly.
- Technical data shows model-family observations, source notes, current and earlier values. EQ Team and Admin with both feature grants can record a value with a reason and optional source. Formal source-conflict decisions and definitions are in Admin > Specifications.
- The crane Mechanisms rail starts collapsed. The tree has one Tab stop. Up/Down and Home/End move between visible items, Left/Right collapse or expand, and Enter/Space select the current item. Search and Excel filtering keep stable part identity. Management-only sessions have read-only current records without crane-panel Jobs links.
- Admin side navigation has Main-part positions and Model bindings. Both use a verified-model equipment picker and share the scoped editors on the equipment record. Fleet Table writes `layout=table` and existing `display=rows` and overdue-filter links remain readable.
- Viewer toolbar as in the prototype: Open work (open-work markers) is on by default, the Labels group shows a visible "Labels" title before Key parts / Selection / Selected only, and the camera controls (Fit, minus, plus, Reset, Full screen) sit borderless on the white viewer card.
- Admin pages keep the EQ section highlighted with its Fleet and Jobs tabs beside Admin. The Equipment register has its title and the Register equipment action on one row and an information notice above the filters.
- FAC status chips use the prototype icons (Overdue: octagon with a cross; In progress: clock; Due soon: flag). The FAC Dashboard TV mode button uses the FAC gold accent.
- The crane panel keeps one search term per selection and tab, as the prototype does; switching tab shows that tab's own search.
- Below 1280 px the crane panel is a "Details" drawer, as in the prototype: the Details button beside the Mechanisms toggle opens it; Close details, the scrim or Escape close it and return focus to the button.

## 63 Repair-U2b FAC Dashboard lane motion (24 November 2026)

- The discipline lanes move as in the approved prototype: each lane's track (the list plus an inert, hidden-from-assistive-technology copy for the seamless loop) slides upward with a compositor-only transform at the Admin speed, in normal and TV mode. The look, row order, speed and controls are unchanged.
- The loop copy is shown only when a lane has more rows than its visible height; a short (for example filtered) lane shows each job once and does not move.
- Wheel scrolling follows section 38 (D-188): the hovered lane moves independently, also while paused; at the top or bottom of the lane the wheel scrolls the page; Ctrl/Meta-wheel is left to the browser; reduced motion moves by whole pages. In the loop seam the wheel continues through the loop.
- Keyboard focus on a lane row brings that row fully into the lane's visible window and pauses that lane, as before. Static view scrolls natively; phones keep the combined static list; a refresh or a TV switch keeps the row at the top edge in place.

## 64 Repair-U2c U1 parity (24 November 2026)

- **FAC Dashboard keyboard (s18).** Each lane is one Tab stop (its roving row; the lane viewport is not a stop); Up/Down/Home/End move between the lane's rows and bring the focused row into view; Tab continues to the next lane, the ticker (one stop, Left/Right/Home/End) and the proof controls. The roving row survives a refresh; Static view keeps every row tabbable; the phone list keeps every row tabbable.
- **FAC Dashboard motion (s18).** The pointer over a lane, or focus inside it, stops only that lane; the ticker and the proof carousel stop on their own hover/focus; Pause stops all motion. The ticker slides at 2.5 times the lane speed, freezes in place on Pause (no jump back) and continues from there; its loop copy is shown only when the updates overflow; each update has one accessible name ("06:12 Who, Job, +3, completed"). Static view, reduced motion and phones keep it still.
- **Details drawer (s62).** Opening the drawer moves focus to Close details; Escape anywhere closes it at once and returns focus to Details, after the panel search's own Escape has cleared a search term and never while a dialog is open.
- **RTG and ES.** "Records for <code>" lists up to four open special jobs and points to Jobs for history. U2-C07 adds RTG Flat and 3D on the equipment route. Flat is a fixed orthographic elevation with pan and zoom. Both views share one canvas, selection, current-state panel and physical area isolation. ES retains its type icon and 3D-unavailable message. QC and RTG without a verified association show "No verified model association" (Admin: "Associate a model in Admin").
- **Crane panel.** The registered / overdue / due soon count chips sit between the tabs and search (D-377/D-433). They do not filter the list. A spare-part line shows its name; a name carrying its assembly path as "Name (A > B)" shows "Name" with "A / B" beside it.
- **EQ Jobs.** Job targets read "Whole equipment (QC06)", "Whole fleet · QC" or "Main (01) / Sub (011) / Part" on the Jobs board, the job record and the progress dialog, and as kind · target on the crane panel and records-card job cards (job number in the tooltip). Add special job keeps Create job enabled; a submit with missing fields shows each field's error and an error summary ("Nothing was saved. n items need attention") with links to the fields; equipment without a verified model is marked "(no verified model)"; closing with unsaved input asks "Discard unsaved changes?" (Keep editing / Discard changes). Technical data: Admin gets "Resolve..." (or "Revise decision") on a source conflict, which records the Admin decision; other writers see "Admin decision". A source conflict is a differing value or unit, or equal value and unit with two different stated conditions; equal value and unit with the same or a blank condition agree (D-380, Repair-U2d).
- **Admin.** Navigation as in U1: EQ settings (Equipment, Models and applicability, Mechanism catalogue, Main-part positions, Specifications, Model bindings, Spare parts), FAC settings (Master job list, Import preview, Lists and settings) and Access (Access matrix). "Lists and settings" shows the dashboard and due-date settings followed by the FAC lists; the earlier lists link opens it. The Access page links to the full Admin audit log. The Equipment register lists every item (retired dimmed) with Code, Type, Model association, Status, Lifecycle, Open jobs and Actions ("Associate model..." for active equipment without a verified model, "Retire" for active equipment, each in a dialog with its required note or reason).

## 65 Repair-U2i viewer adjustments (26 November 2026; U2-C09..C12, U2 not approved)

- **Area labels (U2-C09, D-408).** The J526A "M House (Machinery House)" label sits on top of the machinery-house enclosure in Overall and Technical (U1-C90 / D-244), not near the boom hinge; the RTG "04 Gantry" label sits on the front stair-side bogie instead of mid-span above the yard. Clicking either label still selects its own mechanism. On a phone, decluttering may move the text, with a leader line, from the same anchor.
- **Spare part to 3D (U2-C10, D-409).** With a 3D view, opening a spare line in Spare part status selects that part and frames it close up with the same fit as choosing it in Mechanisms; the panel shows the part with its line open. Jobs part names are plain text (U2-C19, D-422). A part inside the crane switches to Technical and an unrelated isolated area is left so the part can be seen. A workbook "At unit" item frames its unit, as in the tree. A No visual part opens its record without moving the camera. Without a 3D view (ES, no binding, no WebGL) the line only unfolds, as before.
- **Reset (U2-C11, D-410).** Reset after a label click, a 3D pick, a tree or spare selection, an area or an isolation returns to the whole equipment: no selection, highlight, breadcrumb, area or isolation; Key parts labels; initial tree folds and filter; spare history closed; whole-equipment home framing. The active tab, Overall/Technical and the RTG Flat/3D choice stay.
- **RTG ground (U2-C12, D-411).** The RTG stands on a plain illustrative yard whose top is at the tyre contact level, in 3D and Flat; the 3D camera does not orbit below the horizon. The yard is not selectable, not part of Fit and hides during area isolation, like the QC quay and sea, which are unchanged.

## 66 Repair-U2j card selection keeps the list (27 November 2026; U2-C13, U2 not approved)

- **Spare line (U2-C13, D-412; U2-C26, D-437).** With a 3D view, clicking a spare line in the right card frames and highlights its part as before (D-409: the tree's close view; Technical for internal parts; an unrelated isolation is left; "At unit" frames the unit; No visual opens the record without a camera move). The card no longer narrows: it keeps the same tab, list scope (whole equipment, or the earlier tree or 3D selection), search term and scroll position. The clicked line opens in place and is marked as the 3D selection (pale gold with a gold edge, as the selected tree item, and `aria-current`). Clicking another line moves the 3D selection and opens that line; one line is open at a time. The breadcrumb, tree highlight and 3D highlight follow the selected part; the card's head and Add buttons keep describing the list. Open in Jobs opens Spare parts condition for the equipment and selected main, sub or part, if any. Clear scope keeps the equipment and other filters; component-scoped rows are not exportable.
- **Project/special card (U2-C13, D-412).** A job card whose target is a part, submechanism or main mechanism of this equipment shows that target in 3D in the same way: a click anywhere on the card except its title, or the kind · target line, which is a button for the keyboard. The Projects/Special tab, its All / Open / Completed filter, search and list stay, and the card is marked. The title still opens the job record. Whole-equipment and fleet-wide jobs have nothing to frame and are not selectable.
- **Still narrowing.** Choosing a part in the 3D model (pick or label) or in the Mechanisms tree narrows the card to that part, as approved in U1 (user decision of 27 November 2026); so do the breadcrumb, an area or isolation choice and spare-register or job replacement-line links from other pages (D-409). (The Technical tab's Component positions links narrowed here under D-413 until U2-C14; see s67.)
- **Reset (D-410).** Reset clears the selection and returns the card to the whole equipment, with every spare line folded and nothing marked; the tab stays.
- **History and links.** Back and Forward move the 3D selection and the open, marked line together; the list stays. A saved link keeps the card's list (client-only `card` parameter). When a new selection opens Technical (a part inside the crane) or leaves an isolation by itself, that change is part of the same history entry (D-414), so Back returns to the previous selection or page.
- **No 3D view.** ES, equipment without a verified binding and browsers without WebGL: a spare line only unfolds and job cards offer no 3D selection; the URL and the list do not change.

## 67 Repair-U2k Component positions keep the list (27 November 2026; U2-C14, U2 not approved)

- **Component positions line (U2-C14, D-415; supersedes D-413).** A workbook group's Technical tab lists its Component positions as lines (name, workbook row, chevron), like spare lines. With a 3D view, clicking a line frames and highlights its part as a spare line does (D-409 / D-412: tree close view, Technical for internal parts, an unrelated isolation is left, "At unit" frames the unit, No visual opens the record without a camera move). The card keeps the Technical tab, the group list, its search and its scroll position; the clicked line opens in place and is marked as the 3D selection (pale gold with a gold edge, `aria-current`). Another line moves the selection; one line is open at a time; clicking the open line folds it and keeps the selection. Back and Forward move the selection and the open, marked line together; a saved link keeps the group list (`card=group:<id>`).
- **The part's technical data in the line (D-416).** The opened line shows the part's own technical record, read-only: Installed item, then Specifications and Source documents as folded disclosures with their counts that open in place (the drawing table keeps View and Download). Users with EQ Jobs who are not Management-only also get Open in Jobs for the part's exact history. The group's own specifications and documents stay below the list.
- **Special/Projects history (U2-C26, D-438–D-439).** The crane card's Projects/Special link opens the equipment-filtered Jobs board. A target link or the technical part record's Open in Jobs adds the matching History of panel above the board. The Jobs filters, tiles and board stay visible. Clear scope leaves the equipment and board filters in place; Add special job here prefills the target for writers on active equipment. An invalid target warns and shows the equipment board only. Scoped history on the board and saved `/eq/jobs/special/history` links open this same view.
- **Still narrowing and Reset.** The Mechanisms tree, a 3D pick or label, the breadcrumb, an area choice and links from other pages narrow the card to the part as before; Reset returns the card to the whole equipment with the Technical tab kept.
- **No 3D view.** Without WebGL or without a verified binding a line only opens with the part's record; the URL and the list do not change. RTG and ES have no component workbook and so no Component positions list.

## 68 Repair-U2l model loading indicator (27 November 2026; U2-C15, U2 not approved)

- **Loading (U2-C15, D-417).** From the first render of the equipment page until the 3D view is ready (viewer code, scene/binding read, manifest and model download and parse), the model area shows a small centred indicator: a spinner and "Loading 3D model…" in a white pill (`role=status`, `aria-live=polite`). Before the binding is known it sits in a placeholder of the viewer's stage size; afterwards over the viewer stage, with the viewer toolbar already shown. Reduced motion and `motion=off` show it without rotation. The Fleet type illustration is never shown in the model area; Fleet cards keep their illustrations.
- **Unavailable.** "3D unavailable" and "No verified model association" use the compact cube icon and message card for QC and RTG, with their texts, Retry and Admin link unchanged. ES keeps "3D view not available in stage 1" with its type icon.

## 69 Repair-U2m equipment cards and part history (28 November 2026; U2 not approved)

- **Equipment layout (U2-C16/C17/C24, D-419/D-420/D-427).** Technical values and source references wrap inside the details card. On desktop, the model card (viewer, tools and hint) and details card extend to the viewport bottom. A Mechanisms pick and Reset keep the stage within its own column. The model stays stacked on phones, with Details and Mechanisms as drawers.
- **Part history (U2-C18/C22/C27/C30, D-421/D-425/D-440/D-444).** Jobs and the equipment History panel share the register revision columns: Rev, When (Colombo), Who, Source, Condition, Item, Brand, Model / part no., Serial, Replaced date, Reason / job. The Jobs spare register keeps its table inline with an accessible name but no visible title; Special/Projects history keeps its heading. In equipment, History is available with a register record and `eq.jobs.view`. It opens below the model and its tools as “History of <part> (<equipment>)”. The desktop stage shrinks to fit and the table scrolls within the panel. On phone/tablet it stacks below the model and dismisses the Details drawer first. It follows a new part with history and closes on missing history, Reset or equipment change. Close or Escape within the panel returns focus to History.
- **Spare flags (U2-C20/C21/C28, D-429/D-431–D-435/D-441).** In Jobs > Spare parts condition, the filter beside search shows All, Overdue, Due soon, OK and Not recorded with counts for the current search and equipment/type selections. Not recorded means no condition; a recorded condition without a prediction is OK. Keep equipment groups in source order, with Overdue first, then Due soon, then the remainder in each group; preserve source order within each priority. Export respects the selected flag except for OK, which disables Export. The equipment card has display-only count chips and search. Its overdue-only 2.5 s pulse excludes the selected line and respects `motion=off` and reduced motion. The equipment card has no Pause button; Fleet Pause is unchanged.
- **Model disclosure (U2-C23, D-426).** Legend and model information appears only for users with the Admin feature. This does not change permissions or camera controls.
- **Model spare colours (U2-C31, D-445).** QC and RTG colour bound geometry for overdue (`#F4A3A8`) and due-soon (`#F6D27A`) positions in Overall and Technical, using the same spare flags as the right card across tabs and scopes. The tints are static, blue selection wins, and ordinary materials return when a flag clears. A compact Overdue / Due soon chip appears while either tint is visible, independent of the Admin model disclosure.

## 70 Repair-U2q workbook references and searchable selectors (29 November 2026; U2 not approved)

- **Workbook reference (U2-C34, D-448).** Select a QC reference row in Mechanisms to frame its approved anchor, when available, with an **At unit** label. The breadcrumb names the workbook item and the right card explains that it has no part-position record, spare status or history; no tabs or part actions are offered. `item=<workbook key>` supports saved links and Back/Forward; Reset clears it. If the item gains a persisted position it opens as a normal part.
- **Add spare part (U2-C35, D-449).** Original and Replaced require an explicit item description even if brand, model or serial is entered. The form marks missing or invalid values before sending, and displays specific server validation or conflict messages by field when provided.
- **Long dropdowns (U2-C36, D-450).** The Add spare part position and type selectors and other long lists support typing to filter (including visible codes), arrows to move, Enter to select and Escape to close without changing the value. Disabled choices stay unavailable. Short lists can remain native.
