# Admin rearrangement - Stage A (audit and proposal)

Runner: Claude subagent, Fable 5.2, medium effort. Date: 5 December 2026. Lane B (D-418).

## Rules

- Read-only stage: change no source code, tests, schema, configuration or project records. The only files you
  create are the report and screenshots under `docs/evidence/Admin-rearrange/stage-A/`.
- Work only in `F:\CODEX\EQ_MAINTENANCE` and a disposable local environment. `documents/`, `As-bulit drawing/` and
  `F:\CODEX\CICT-ENG_MAIN_PAGE` are read-only. No deployment, no shared or production SQL, no printed secrets.
  Do not contact zmms.lk.
- Do not commit. Do not start Stage B or C.
- Report in plain English. Say plainly what you could not verify.

## Decided target menu (the audit checks it is safe; it does not reopen it)

Current menu: `src/eq-web/src/admin/OtherPages.tsx` line 16.

EQ setup (renamed from EQ settings)
- Equipment (unchanged)
- Component hierarchy (unchanged)
- Models and specifications - default: one entry opening Models and applicability, with Specifications as a tab on
  the same page; both old routes redirect
- Spare parts (unchanged)
- Advanced (collapsed sub-group inside EQ setup, closed by default)
  - Mechanism catalogue (kept: it supplies definitions used by component and model setup)
- Main-part positions and Model bindings leave the left menu. They open from the selected equipment row in
  Equipment and keep their current equipment scope.

FAC setup (renamed from FAC settings)
- Manage FAC jobs - default: the current Master job list, renamed
- Lists and settings (unchanged)
- Advanced import and history - default: the current Import preview; "history" means the list of past imports. If no
  such list exists today, report it and do not propose building one.

People & access (renamed from Access)
- Org chart (new, Stage C)
- Access matrix (unchanged)
- Audit history (the current `/admin/eq/audit`, now a direct entry)

Rule for links: every current `/admin/...` path either stays or redirects to its new place, keeping the equipment
selection in the URL.

## Tasks

1. Inventory every Admin menu entry, nested control and linked workflow (frontend `src/eq-web/src/admin/`,
   `src/eq-web/src/fac/FacAdminPages.tsx`, `src/eq-web/src/app/routes.tsx`, and the API endpoints they call). For each
   record: purpose, authorized roles, prerequisites, what it reads and writes, and its effect on Fleet, EQ Jobs,
   equipment views, FAC Jobs, the FAC Dashboard or Approvals. Give file and line references.
2. Mark each entry Keep, Fix, Move or Remove against the target menu, with the evidence. Propose Remove only when the
   current requirements and the callers both show the item is obsolete or redundant. List anything the target menu
   does not cover, and every current `/admin/...` route with its proposed fate (stays / redirects to where).
3. Describe the two usability issues as they are today:
   a. Specifications: how the QC or RTG model is chosen now and why it is unclear.
   b. Audit history: which of the loading, empty, error and retry states are missing.
   Take one 1440 px screenshot of each if the app can be run locally with the existing disposable setup (see
   `docs/HANDOVER.md`); if it cannot, describe them from the code and say so.
4. Org chart feasibility: report what data exists for people, levels and positions (EQ database, session, Portal /
   CictEng.Auth as consumed here), and whether a version-checked, reasoned assignment workflow exists to reuse. Say
   plainly whether a new table, endpoint or Access matrix feature would be needed.
5. Test cover: for each protected workflow below, name the existing automated test(s) that cover it, or say "no test
   found": Portal role ceilings; section-scoped approvals; independent approval of queued requests; pending-approval
   holds; QC and RTG import previews and confirmation guards; model binding validation and carry-over; FAC import
   locking; settings that feed Fleet and the Dashboard; manual Ready for OPS / Isolated choices; stable equipment and
   part IDs; history and evidence links.
6. State whether Stage B (navigation, the Models and specifications merge, the two usability fixes) can be done with
   no change to the API contract, schema, auth, import, approval or binding logic. List any exception.

## Deliverable

Write `docs/evidence/Admin-rearrange/stage-A/STAGE_A_REPORT.md` with sections matching tasks 1-6, tables where they
help, and a short "Questions for the user" list at the end. Your final message: the report path, a summary of at most
15 lines, the open questions, and anything you could not verify.
