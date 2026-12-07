# U2 UI/UX review - Phase 1 (review only)

Date: 6 December 2026, 22:20-22:45 Asia/Colombo. Reviewer: Claude (Fable 5.2), inline in the orchestrator session, built-in browser.
Run prompt: [docs/runs/U2-ui-review-20261206.md](../../runs/U2-ui-review-20261206.md).

**No application code, test or project record was changed.** Files written: this report, the screenshots in `screens/`, the run prompt.

## What was reviewed

- Commit `d94b251` (U2-C80). Working tree also had four uncommitted files from the other Lane B chat (`.github/workflows/deploy-demo.yml`,
  `src/eq-web/prototype/main.tsx`, `src/eq-web/scripts/check-bundle.mjs`, `src/eq-web/vite.config.ts`); none of them is part of the host build that was reviewed.
- The user's running local preview: Portal `http://127.0.0.1:5174`, EQ host on 5310 (started 21:17), preview database. Nothing was started, stopped or rebuilt.
- Sign-in: the Portal's local seed accounts `portal-admin` (app Admin) and `portal-umms-only` (no EQ access).
- Viewports 1440 x 900 and 390 x 844. Screenshots are captured at the pane's reduced scale, so they show layout, not fine text.

## Limits of this run (read before the findings)

1. **Saving was not exercised.** The only running app is the preview you will use for the walkthrough, and a second disposable stack was not
   started while the other chat is working. Dialogs were opened, read and cancelled. Success messages, server validation and approval decisions are Not Run.
2. **One unintended change, reverted.** A scripted pass over the job page's buttons clicked "Return to Pending" on **EQJ-2026-000050**, which runs
   without confirmation. The job was put back to Current with "Start" one minute later. Two history lines (22:34, Portal Local Admin) and two
   audit rows remain. Nothing else was changed.
3. **Only Admin, no-access and signed-out were reviewed.** No sign-in is known for an EQ Team, FAC Team or Management account in the preview.
4. **No Isolated, retired or ES equipment exists in the preview data**, so those variants (including the Isolated card pulse) were not seen.
5. **Timings are unreliable.** While SQL Server was busy (two instances at about one core each), the first Fleet load took 8 to 25 s, Jobs > Spare parts
   condition took 35 s, and one Fleet request answered 503 "The database is temporarily unavailable". Repeated alone: Fleet 0.25 s, spare parts 2.7 s.
   Treated as environment load, not as a finding.
6. The Portal session in the browser pane is still signed in as `portal-umms-only` (its Sign out button was covered at the pane's width).

## Findings

Severity: **Major** (likely to confuse or block a user in the walkthrough), **Minor**, **Cosmetic**. No Blocker was found.
Type: **Defect** (observed behaviour that is wrong or inconsistent) or **Suggestion** (works as decided; could be clearer).
All findings: role Admin, 1440 px, unless stated. Lane per D-418.

| ID | Sev. | Type | Lane | Short title |
| --- | --- | --- | --- | --- |
| UI-01 | Major | Defect | A | Add special job from an equipment page is not pre-filled |
| UI-02 | Major | Defect | A | Internal codes shown in history, timelines and tables |
| UI-03 | Major | Defect | A | Part History panel is cramped and its order is confusing |
| UI-04 | Major | Defect | A | Update condition: required fields and the Save button are unclear |
| UI-05 | Major | Suggestion | A | Return to Pending / Start act at once, with no confirmation or message |
| UI-06 | Major | Defect | A | Approvals: no link to the subject, stale "Current record", very long page |
| UI-07 | Minor | Defect | A | The same thing has different names on different screens |
| UI-08 | Major | Defect | A | 390 px: tall header, clipped Approvals count, records start below the first screen, wide table |
| UI-09 | Minor | Defect | A | 390 px: 3D labels cover the crane |
| UI-10 | Minor | Suggestion | A | Fleet card and tile wording |
| UI-11 | Minor | Defect | A | Unlabelled code "02 / 021" in the selected part |
| UI-12 | Minor | Suggestion | A or B | Jobs > Spare parts condition: 1,000 rows on one page |
| UI-13 | Minor | Suggestion | A | Technical data: very long page, unexplained columns |
| UI-14 | Minor | Defect | A | Job detail: "Awaiting approval" and "Show" are not explained |
| UI-15 | Minor | Defect | A | Error pages give no way back |
| UI-16 | Minor | Suggestion | A | Admin > Audit history is raw data |
| UI-17 | Cosmetic | Suggestion | A | Admin pages use builder language |
| UI-18 | Minor | Suggestion | - | Two different component breakdowns are visible to users |
| UI-19 | Cosmetic | Suggestion | A | FAC wording: My work, sheet row, date format |

### UI-01 Add special job from an equipment page (Minor, Defect, Lane A; corrected 6 December 2026)
- **Correction:** the first report said EQ type and Equipment were not pre-filled. A re-test showed they are pre-filled once the equipment list has loaded; the empty fields were the dialog shown while the list was still loading (slow database during the review). Screenshot `screens/05-add-special-job-not-prefilled-1440.jpg` shows that loading state.
- **Real gaps:** (a) while the list loads the dialog shows "Choose EQ type" / "Choose equipment" as if nothing was chosen; (b) the header button "Add special job" ignores the part selected in the tree / 3D view (Scope target stays Whole equipment).
- **Recommend:** show "Loading equipment..." while loading, and pre-fill the Scope target from the current selection (still editable).

### UI-02 Internal codes shown in history, timelines and tables (Major, Defect, Lane A)
- **Where and what:**
  - Part History, Source column: `designation`, `registerOriginal`, `qcWorkbook`. Reason: "QC01!H71 / Short & Long Rail!D7 · Remarks: Commissioning date (D-487)", "Restored by the workbook import (QC row 70)".
  - Special job, Progress and corrections: `returnedToPending · current → pending`, `started · pending → current`, `created`. Details: Priority `high` (the board shows "High").
  - Admin: Lifecycle `active`, Origin `referenceImport`, "Last import: noChange", Active `yes` / `no`.
- **Impact:** users read programmer words and spreadsheet cell addresses in the asset's history, which is the main thing management will look at.
- **Recommend:** map every code to a label ("Original record", "QC list", "Returned to Pending", "Started", "Created", "High"). Show the workbook cell reference only to Admin, or drop it from the Reason text.

### UI-03 Part History panel is cramped and its order is confusing (Major, Defect, Lane A)
- **Where:** equipment page > part > History. Screenshot `screens/03-part-history-1440.jpg`.
- **Observed:** the panel opens under the viewer at 260 px high; the table area is 207 px (two rows visible, 385 px of content). "designation" breaks as "designati / on". Rows appear as Rev 3, 2, 1, 4: the 2013 workbook row is Rev 4 at the bottom. Two of four rows are system rows ("designation · Not recorded") with dashes in every column.
- **Impact:** the real history (one Original row) is hidden among system rows, and the Rev numbers look out of order.
- **Recommend:** give the panel more height (or open it as a dialog), stop mid-word breaks, drop the Rev column or sort by it, and fold system rows under "Show system entries".

### UI-04 Update condition: required fields and the Save button are unclear (Major, Defect, Lane A)
- **Where:** equipment page and Jobs > Spare parts condition > Update condition. Screenshot `screens/04-update-condition-1440.jpg`.
- **Observed:**
  - Record replacement: only "Action" has an asterisk. "Replaced on" has none, and Save condition is enabled with the date empty (`invalid` in `SparePartsPart.tsx` does not check it). What the server does with an empty date was Not Run.
  - Edit current data and Void latest entry: Save condition is disabled with no text saying what is missing.
  - The button reads "Save condition" for Void latest entry as well.
- **Impact:** the user cannot tell what must be filled in, and may get a server error or an unintended record.
- **Recommend:** mark required fields, disable Save until Replaced on is set, show one line under the disabled button ("Change at least one value and give a reason"), and label the button by action ("Record replacement", "Void entry").

### UI-05 Return to Pending / Start act at once (Major, Suggestion, Lane A)
- **Where:** special job detail and board card menu. Screenshot `screens/07-job-returned-to-pending-1440.jpg`.
- **Observed:** one click moves the job; no confirmation and no success message. A job returned to Pending keeps "60 %" and its progress note. D-52 defines the explicit buttons; it does not cover confirmation.
- **Impact:** a slip changes the job state for everyone and leaves a history line. This happened in this review (see Limits 2).
- **Recommend:** a short confirmation for Return to Pending (Complete and Cancel already have dialogs), and a brief "Returned to Pending" / "Started" message.

### UI-06 Approvals page (Major, Defect, Lane A)
- **Where:** `/approvals`. Screenshot `screens/08-approvals-1440.jpg`.
- **Observed:**
  - The subject ("EQJ-2026-000050", "QC01 · Trolley sheave 1") is plain text. The page has no links, only Approve / Reject.
  - Decided requests under My requests show "Current record: Status Isolated" for "Set Ready for OPS" on RTG06, RTG03, QC04, QC06, which are Ready for OPS now. The block is the record at request time, labelled as current.
  - All past requests are listed in full: the page is 10,935 px high at 1440 and 14,664 px at 390.
- **Impact:** an approver cannot open the job or part before deciding, may read an old value as the present one, and has to scroll far past old requests.
- **Recommend:** make the subject a link to the job or to the part on its equipment page; rename the block "Record when requested" for decided requests (or hide it); show My requests collapsed to one line each, newest first, with "Show more".

### UI-07 The same thing has different names (Minor, Defect, Lane A)
| Thing | Names seen |
| --- | --- |
| Spare-part view | "Spare part status" (equipment card), "Spare parts condition" (Jobs tab), "Update condition" |
| Special jobs | "Projects/Special" (equipment card), "Special/Projects" (Jobs tab), "Add special job" |
| Technical | "Technical" (card tab, viewer toggle), "Technical data" (Jobs tab) |
| Status | button "Update status", Jobs tab "EQ status"; dialogs say "update it in EQ status" |
| Card visibility | filter "Right card", column "Card", switch "Show" |
| File size | "Up to 20 MiB" (EQ evidence), "up to 10 MB" (FAC picture) |
| Dates | "26 Nov 2026 22:53" (EQ), "2026-11-26 22:53 (Colombo)" (FAC timeline, Admin) |
- **Recommend:** one name per thing (for example "Spare parts", "Special jobs / Projects", "Technical data", "EQ status"); "Shown on equipment page" in place of "Right card" / "Card"; "MB"; one date format.

### UI-08 390 px layout (Major, Defect, Lane A; 390 px screenshots)
- **Where:** every page. Screenshots `screens/12-fleet-390.jpg`, `screens/14-jobs-spare-parts-390.jpg`.
- **Observed:**
  - The header takes about 210 px of 844 before any content.
  - The main tabs scroll sideways; the Approvals count badge is cut off (right edge at 414 px of 390). In FAC the tab reads "Appr".
  - EQ Jobs: tiles and filters fill the first screen; the first record starts at 893 px (Spare parts condition) and 994 px (Special/Projects). FAC Jobs already folds its filters.
  - Spare parts condition table is 1,291 px wide inside a 364 px area; Flag, Card and the action buttons are off-screen.
- **Impact:** on a phone the user sees no data without scrolling, misses the pending-approval count, and must scroll sideways to update a part.
- **Recommend:** one-row compact header on phones; keep the count badge inside the tab; fold EQ Jobs filters as FAC does; show spare-part rows as stacked cards under 600 px (or keep the action buttons in the first column).

### UI-09 390 px: 3D labels cover the crane (Minor, Defect, Lane A)
- **Where:** equipment page, 390 px. Screenshot `screens/13-equipment-3d-390.jpg`.
- **Observed:** eleven Key parts labels cover the 364 x 360 px model.
- **Recommend:** on narrow screens start with group labels only (or Labels off), or cap the label count.

### UI-10 Fleet card and tile wording (Minor, Suggestion, Lane A)
- **Observed:** card line "For 3 d 22 h · 6 open" has no nouns; two tiles are both "Ready for OPS" (100 % and 60); "Overdue 7" does not say spare parts; the ES group reads "No ES equipment matches these filters" when no filter is set and the ES type is deactivated (D-405 keeps the ES stage-1 label; the sentence is the issue).
- **Recommend:** "Ready for 3 d 22 h · 6 open jobs", "7 parts overdue", merge the two tiles ("60 of 60 · 100 %"), and "No ES equipment registered".

### UI-11 Unlabelled code in the selected part (Minor, Defect, Lane A)
- **Where:** equipment page > Spare part status > expanded row: a bare "02 / 021" above Condition.
- **Recommend:** label it ("Mechanism 02 Trolley / 021") or remove it.

### UI-12 Jobs > Spare parts condition: 1,000 rows on one page (Minor, Suggestion, Lane A or B)
- **Observed:** with no filter the page renders 1,003 rows (43,800 px, 28,000 elements) and says "Showing the first 1,000 positions". The first tile is labelled "Registered" for any filtered count (1107 "Registered" with Due = Next 3 months). `?type=QC` returns 6.9 MB.
- **Recommend:** collapse each equipment group by default with its counts (Lane A), or page by equipment (Lane B); rename the tile "Matching" when a filter is active.

### UI-13 Technical data (Minor, Suggestion, Lane A)
- **Observed:** 240 rows on one 16,300 px page; "Adjust value" wraps to two lines; columns "Use: major" and "State: Source value" are not explained; model named "CICT-ZP12-1874-RTG-PROVISIONAL".
- **Recommend:** group by mechanism with folds, widen the action column, add a one-line legend for Use and State.

### UI-14 Job detail: unexplained items (Minor, Defect, Lane A)
- **Observed:** the "Awaiting approval" tag does not say what is waiting or link to the request; the "Show" switch explains itself only in a tooltip; "Scoped history" is not plain language.
- **Recommend:** "Awaiting approval: due date change to 25 Dec 2026" with a link to Approvals; "Show on crane view"; "History of this part".

### UI-15 Error pages give no way back (Minor, Defect, Lane A)
- **Observed:** unknown equipment and unknown job show "This page could not be loaded ... Reference ... Try again" with no link to Fleet or Jobs. An unknown job shows "Loading the special job" for 5 to 9 s first. "Page not found" has no link.
- **Recommend:** add "Back to Fleet" / "Back to Jobs"; do not retry on 404.

### UI-16 Admin > Audit history is raw data (Minor, Suggestion, Lane A)
- **Screenshot:** `screens/09-admin-audit-1440.jpg`. The After column is JSON, Entity is "Job" with no number, and the only filter is "Action starts with" (needs codes like `job.return`). 100 rows, 13,000 px.
- **Recommend:** show the object (EQJ number, equipment code), a readable summary, and filters for date and person. Can wait until after U2.

### UI-17 Admin pages use builder language (Cosmetic, Suggestion, Lane A)
- Examples: "bound ... by exact semantic key", "31 carried mappings", "Template instantiation", feature keys `eq.fleet.view`, "Matrix version 1". Admin only; can wait.

### UI-18 Two component breakdowns are visible (Minor, Suggestion, no lane yet)
- Special jobs target "Hoist (01) / Hoist (011) / Motor 1" (Mechanism catalogue). Spare parts group as "Hoist Drive", "Catenary System" under "Boom & Apex", "M House" (Component hierarchy, Area filter).
- A user moving between a job and a part sees two different trees for the same crane. This follows earlier decisions; listed for your judgement only.

### UI-19 FAC wording (Cosmetic, Suggestion, Lane A)
- "My work" for an Admin lists 39 jobs, most "PIC Unassigned" (as specified in UX_SPEC: overdue, due soon, in progress). "Needs attention" would match the content.
- Job detail: "FAC-00310 (sheet row 80)"; timeline dates in `2026-11-26 22:53 (Colombo)` format.

## What worked well
- 3D selection: a click in the part list frames and highlights the part, labels it, and the breadcrumb shows its path. Reset and the tree are available.
- Dialogs are native modal dialogs with a title; Escape closes them and focus returns to the opening button. History closes with Escape too.
- Keyboard: "Skip to content" is first; focus has a clear 2 px outline plus a 4 px ring everywhere checked.
- No page-level horizontal scroll at 1440 or 390 on any page.
- Status dialog states clearly that jobs never change Ready for OPS / Isolated. Cancel job needs a reason. Approve / Reject open a confirmation.
- A user without access gets a clear Portal page ("Application not available ... Contact a Portal Administrator").

## Coverage matrix

R = Reviewed, B = Blocked, N = Not Run.

| Area | Admin 1440 | Admin 390 | Notes |
| --- | --- | --- | --- |
| Sign-in, signed-out redirect, no-access account | R | N | Portal pages |
| EQ Fleet (cards, tiles, filters) | R | R | Table layout, TV mode, Pause: N (time). Isolated / retired / ES cards: B (none in data) |
| Equipment page QC (viewer, tabs, select part, breadcrumb) | R | R (viewer only) | Mechanisms tree, Technical view, Area filter, Full screen: N |
| Equipment page RTG | R (loaded, viewed) | N | Flat view: N |
| Equipment page ES | B | B | No ES equipment |
| Part History, Update condition (all five actions), Update status, Add special job | R (open, read, cancel) | N | Save: N (Limits 1) |
| Document page (View / Download) | N | N | Download needs your permission |
| Jobs > Spare parts condition (list, Due filter incl. range) | R | R | Export, Add major component: N |
| Jobs > Special/Projects (board) | R | R | Scoped history page: N |
| Special job detail and its five dialogs | R | N | Complete / Cancel / Edit saved: N. Return to Pending and Start ran once (Limits 2) |
| Jobs > EQ status, Technical data | R | N | Adjust value dialog: N |
| FAC Dashboard | R | R (overflow only) | TV mode, filter, Export: N |
| FAC Jobs (My work) | R | R | Board, List, filters, Quick edit / Update progress / Hold dialogs, Add job: N |
| FAC job detail | R | N | Picture upload, corrections: N |
| Approvals | R | R | Approve / Reject decision: N |
| Admin: Equipment register, Equipment detail, Positions, Model bindings, Models, Model detail (templates), Mechanism catalogue, Component hierarchy, Spare parts and EQ settings, Audit history | R (read) | R (register only) | Every Admin dialog and save: N. Workbook preview: N |
| Admin: Access matrix, Org chart | R (read) | N | Edit: N |
| Admin: Manage FAC jobs, FAC import, FAC lists and settings | R (read) | N | |
| Not found and unknown-record pages | R | N | |
| Keyboard: skip link, focus ring, dialog Escape and focus return | R (Fleet, equipment dialogs) | - | Full tab order per page: N |
| Contrast | N | N | Not measured; nothing looked low-contrast at the screenshot scale |
| Loading, empty, error states | R (loading, 404, 503 seen) | N | Validation and success states: N (no saves) |

| Role | Status | Reason |
| --- | --- | --- |
| Admin | Reviewed | `portal-admin` |
| No EQ access | Reviewed | `portal-umms-only` |
| Signed out | Reviewed | redirects to Portal sign-in and returns to the app |
| EQ Team, FAC Team, Management, HOD / Section Head | Blocked | no sign-in known for these accounts in the preview |

## Recommended before the U2 walkthrough
UI-01, UI-02, UI-03, UI-04, UI-05, UI-06, UI-07 and UI-14: all Lane A, all on screens the walkthrough will pass through.
UI-08 and UI-09 if the walkthrough includes a phone.

## Can wait
UI-10, UI-11, UI-12, UI-13, UI-15, UI-16, UI-17, UI-19. UI-18 needs your view first.

## For you to verify personally
1. Saving in each flow (replacement, back-dated replacement to approval, job complete, FAC progress, status change) and the message after each save.
2. What Record replacement does when "Replaced on" is left empty (UI-04).
3. The app as EQ Team, FAC Team and Management: which tabs and buttons appear, and the read-only Card tick.
4. An Isolated and a retired equipment card on Fleet, and the pulse with Pause.
5. Speed with nothing else running: first Fleet load and Jobs > Spare parts condition (Limits 5). Restart and warm the preview before the walkthrough.
6. EQJ-2026-000050 still reads Current, 60 %, with two extra history lines from this review (Limits 2).
7. Excel exports and drawing View / Download.

## Phase 2: fixes applied (6 December 2026, U2-C82, D-585, Lane A)
The user approved the recommended set ("Do the fixes as your recommendations.."): UI-01 to UI-07 and UI-14. Web source only (`src/eq-web`); no API, schema or data change.

| Finding | What changed |
| --- | --- |
| UI-01 | Dialog shows "Loading equipment..." while the list loads; the header "Add special job" pre-fills the Scope target from the selected part, submechanism or main mechanism. |
| UI-02 | Plain labels for history Source ("Original recorded", "QC list", "Part list setup"...), the job timeline ("Started · Pending → Current") and Priority ("High"). The workbook cell reference in the Reason column is shown to Admin only. Admin page codes (`active`, `referenceImport`, `noChange`) not changed. |
| UI-03 | History panel takes up to 46 % of the stage (max 360 px, was 260 px), words no longer break mid-word, the Rev column is removed (rows stay newest first by date), and "Part list setup" rows with no condition fold under "Show n part list setup entries". |
| UI-04 | Update condition: required fields marked *, Record replacement stays disabled until Replaced on is set, the button is named after the action (Record replacement, Save next replacement, Save changes, Save remarks, Void latest entry, Record Original), and a line beside it says what is missing. |
| UI-05 | Return to Pending asks first (job page and board card menu); the job page shows "Returned to Pending." / "Started: the job is now Current." after the change. Start still acts at once. |
| UI-06 | Approvals: the subject links to the job, equipment, FAC job or the part in Jobs > Spare parts condition; decided requests say "When requested" / "Record when requested"; decided requests fold to one line each, ten shown, "Show all n decided requests". Page height at 1440 px: 10,935 px before, 3,122 px after. |
| UI-07 | Equipment page tabs use the Jobs names (Spare parts condition, Special/Projects, Technical data); "Right card" filter is "On equipment page"; file sizes say MB; status hints name "Update status" and "EQ Jobs › EQ status". Date formats not unified. |
| UI-14 | Job page: "Change awaiting approval · view request" links to Approvals; the switch reads "Show on crane view"; "Scoped history" is "Work history". The tag does not yet name the waiting change (the pending-targets data has no label). |

Checks: typecheck and lint clean; 403 web tests pass (two new: Return to Pending confirmation with plain labels, Record replacement needs its date). Browser at 1440 px on the local preview as Admin: `screens/15-after-history-tabs-1440.jpg`, `screens/16-after-approvals-1440.jpg`; Add special job from QC01 with "Short rail - right side" selected opened with Part position pre-filled; nothing was saved. Not checked: other roles, 390 px, a real save of each dialog.

## Phase 3: second set of fixes (6 December 2026, U2-C83, D-586, Lane A)
The user asked for UI-10 to UI-13 and UI-15 to UI-19 ("Fix below.."). Web source only (`src/eq-web`); no API, schema or data change.

| Finding | What changed |
| --- | --- |
| UI-10 | Fleet card: "Ready for 3 d 22 h · 6 open jobs" and "7 parts overdue". The percentage tile is named "Share ready for OPS". An empty type with no filter set reads "No ES equipment registered." The two Ready tiles were not merged: the five-tile row is fixed by tests and the TV layout. |
| UI-11 | The code above Condition reads "Mechanism 02 / 021". |
| UI-12 | A list of more than 150 rows over several equipment items starts folded to one header per equipment (code, count, overdue, due soon) with Expand all / Collapse all; a search, a part scope or a single equipment opens the rows. The first tile reads "Matching" when a filter narrows the list. Unfiltered page at 1440 px: 43,850 px and 28,300 elements before, 900 px and 622 elements after. The server still sends the first 1,000 rows (paging is Lane B). |
| UI-13 | Parameters are grouped by component group with folds (main parameters first and open), Expand all / Collapse all, a one-line legend for Use and State, "Adjust value" stays on one line. All parameters at 1440 px: 13,461 px before, about 2,500 px after. The model family name is data and is unchanged. |
| UI-15 | An unknown job, equipment or FAC job shows "This record was not found" at once (4xx answers are no longer retried) with Back to Jobs / Back to Fleet / Back to FAC Jobs and no Try again. Other errors keep Try again and gain the back link. "Page not found" has "Go to the start page". |
| UI-16 | Audit history: the action reads as words ("Job: start"; the code is the tooltip), Record shows the type and a number or code when the entry has one, "Values after" lists the first three values with "All values" folded (ids left out), and "Search the loaded entries" filters by person, date, number or reason. Job entries carry no job number in their stored values, so those rows still read "Job". Server-side date and person filters are Lane B. |
| UI-17 | Admin wording: "Create positions from the model template" (was Template instantiation), model link text without "semantic key", "links kept from the previous version" (was carried mappings), "Settings version" (was Matrix version), feature keys moved to a tooltip, Yes / No and "Reference import" in the type list. |
| UI-18 | Not changed. The two breakdowns (Mechanism catalogue for jobs, Component hierarchy for spare parts) follow earlier decisions and joining them is a data-model change (Lane B); it needs the user's decision. |
| UI-19 | FAC Jobs view "Needs attention" (was My work); "FAC-00310 (row 80 of the FAC job list)"; FAC and Admin times use the app format "26 Nov 2026 22:53". |

Checks: typecheck and lint clean; 404 web tests pass (one new: unknown job is not found with a link back; the audit test also checks the readable action). Browser at 1440 px on the local preview as Admin: `screens/17-after-fleet-1440.jpg`, `18-after-spare-parts-folded-1440.jpg`, `19-after-technical-1440.jpg`, `20-after-audit-1440.jpg`, and the not-found page for an unknown job. Nothing was saved. Not checked: other roles, 390 px, TV mode on a wall display, FAC pages in the browser.

## Follow-up: all equipment listed over the row limit (7 December 2026, U2-C84, D-587, Lane A)
The user saw only QC01, QC02 and QC03 on Jobs > Spare parts condition after the UI-12 fold. Cause: the server returns the first 1,000 positions (341 + 341 + 318), so the folded headers showed three cranes and a cut-off count for QC03. The 1,000 limit is older than UI-12; the fold made it look like the whole fleet.

Fix (web source only): when the selection is over the limit and no equipment is chosen, every equipment item of the selection (Type filter applied) is listed as a folded header, and its parts are loaded when it is opened, with the same filters, one request per equipment. A header shows its part, overdue and due-soon counts once loaded. Opening shows "Loading the parts of ...", an error with Try again, or "No major spare parts of ... match". "Expand all" is not offered in this mode (it would load the whole register); "Collapse all" is. The tiles still count the whole selection.

Limits: a folded header has no counts before it is opened, and with a Flag filter an equipment with no matching part is still listed (both need per-equipment totals from the server, Lane B).

Checks: typecheck and lint clean; 405 web tests pass (one new for the over-limit list; the older cap test updated). The browser check was not done: the local Portal refused the sign-in from the review browser (POST /auth/session/login 403), so this change is covered by tests only. The preview bundle is rebuilt.

## Follow-up: edits hidden in the part history (7 December 2026, U2-C86, D-590, Lane A)

User instruction, with three answers given before the work:

- Jobs > Spare parts condition, history of a part: edits of the record are hidden by default (Next replacement changed, Data corrected, Remarks edited, Part added, Part list setup). Replacements, the original record, QC / RTG list rows and completed jobs stay visible.
- A button at the right above the history table shows them: `Show changes (n)`, then `Hide changes`. Everyone who can open the page may press it. If a part has only edits, the panel says how many are hidden.
- Equipment (3D) page, right card: the History button and its panel are removed. History is read in Jobs > Spare parts condition.

Checks: typecheck, lint and 404 web tests pass (tests updated in `jobs.test.tsx` and `cardSelection.test.tsx`). Browser check not done: the local Portal asked for sign-in.
