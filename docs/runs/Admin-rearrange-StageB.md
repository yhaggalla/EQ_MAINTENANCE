# Admin rearrangement - Stage B (navigation and usability fixes)

Runner: Claude builder subagent (Sonnet 5.5, high). Date: 5 December 2026. Lane B (D-418). Runs before the U2 repeat
walkthrough. U2 stays NOT APPROVED; do not change that status.

Read first: `docs/evidence/Admin-rearrange/stage-A/STAGE_A_REPORT.md` (the audit this stage builds on) and
`CLAUDE.md`.

## Rules

- Web-only: change files under `src/eq-web/` and the project records only. No change to the API contract, schema,
  migrations, auth, import, approval or binding logic. If one turns out to be needed, stop and report it; do not make it.
- `documents/`, `As-bulit drawing/` and `F:\CODEX\CICT-ENG_MAIN_PAGE` are read-only. No deployment, no shared or
  production SQL, no printed secrets, no contact with zmms.lk.
- Use only disposable local data. If the default LocalDB instance refuses the harness, use a task-owned instance as
  Stage A did (D-346) and delete it afterwards.
- Do not commit. The orchestrator checks and commits.
- Do not build the Org chart (Stage C). Do not add an Org chart menu entry yet.
- Reuse the app's existing typography, compact controls, focus styles and dialogs. No new design language.

## Target menu

EQ setup (renamed from EQ settings)
- Equipment
- Component hierarchy
- Models and specifications
- Spare parts
- Advanced (sub-group, closed by default)
  - Mechanism catalogue

FAC setup (renamed from FAC settings)
- Manage FAC jobs (the current Master job list, renamed)
- Lists and settings
- Advanced import and history (the current Import preview page, which already holds the Confirmed imports table)

People & access (renamed from Access)
- Access matrix
- Audit history (the current `/admin/eq/audit`, now a direct menu entry)

## User decisions (5 December 2026, all eight Stage A recommendations accepted)

1. Main-part positions and Model bindings leave the left menu. They open from the equipment row in Equipment, using the
   existing pages with `?equipment=<id>`. Show the links as Stage A proposed (only where the pages can work for that
   equipment). The existing addresses keep working.
2. Models and specifications is one menu entry. The specifications view has an explicit, visible QC / RTG model
   switcher; QC (J526A) is the default. The word "Specifications" is visible on the page, the correct menu entry is
   highlighted, and the model tabs (`admin-subnav` in `ModelPages.tsx`) get a proper style so they no longer run
   together. Source references, conditions and conflict decisions are kept as they are.
3. (Stage C, not now.)
4. (Stage C, not now: the Engineering hierarchy panel stays on the Access matrix page in this stage.)
5. Audit history: distinct loading (named, not generic), empty, error and retry states; a "Load more" control that
   follows the server's `nextCursor`; the action filter kept in the address. The Audit history menu entry is highlighted
   when open.
6. Access matrix "Change history": show a real error state with retry when its read fails, not "No changes recorded".
7. The QC/RTG workbook import stays inside Component hierarchy and the EQ settings form stays inside Spare parts. Add a
   short visible label or heading on each page so they can be found.
8. The Advanced sub-group remembers per browser that it was opened (local storage, wrapped in try/catch, works without
   it). It opens automatically when its page is the current one. At narrow width, where the menu is one horizontal row,
   Mechanism catalogue shows as a normal item.

Rule for links: every current `/admin/...` path stays or redirects to its new place, keeping the equipment selection
in the URL. Add a test for each redirect and for each old address that must keep working.

## Tests

- Update `repairU2c.test.tsx` (about line 354), which pins the current twelve menu labels, to the new menu.
- Add tests for: the new menu groups and labels; the Advanced sub-group; the equipment row links to positions and
  bindings; the specifications model switcher and its default; the Audit history states, Load more and filter in the
  address; the Access matrix change-history error state; the redirects.
- Run the full web test suite, the type check, the lint and the web build. The API tests must stay green; run them
  once to confirm nothing changed.

## Browser checks (disposable data)

- Each moved or renamed entry opens. Save one representative change in Equipment, Spare parts and FAC Lists and
  settings, and confirm it is still there after reload.
- Positions and bindings open from an equipment row with the right equipment selected.
- The old addresses and redirects work.
- A non-Admin role does not see Admin and is denied on a direct link.
- Captures at 1440 px and 390 px: the menu (Advanced closed and open), Models and specifications with the switcher,
  Audit history (loaded, empty, error), the equipment row links. Save under
  `docs/evidence/Admin-rearrange/stage-B/`.

## Records

- `docs/DECISIONS.md`: new entries from the next free D number: the target menu and the user's decisions above, and
  that D-359 and D-375 are amended (say how). Use the next free U2-C number(s) for the change.
- `docs/IMPLEMENTATION_STATUS.md`: one entry for this repair. `docs/HANDOVER.md` only if its Admin description is now
  wrong.
- `docs/evidence/Admin-rearrange/stage-B/STAGE_B_REPORT.md`: what changed (files), test and build results with counts,
  browser results, the captures, anything not verified, anything left open.
- State in the report the known test gaps Stage A found that this stage does not close (QC/RTG import confirmation
  guards; settings changing Fleet or Dashboard output).

## Final message

The report path, a summary of at most 15 lines, the test and build counts, anything that failed or was not verified,
and any place where you had to stop because a non-web change was needed.
