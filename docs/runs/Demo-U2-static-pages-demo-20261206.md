# Demo-U2 - Static management demo of the current app on GitHub Pages (demo branch)

Runner: Claude builder subagent eq-build-opus-high (D-443; Claude only until notice). Date: 6 December 2026. Lane B (D-418): new demo
tooling, a demo data layer in the prototype entry, a new `demo` branch and a change to the manual Pages workflow. U2 stays NOT APPROVED;
do not change that status. Nothing is pushed and no workflow is run: the user pushes and runs it after the orchestrator reports.

## User request and decisions (6 December 2026, verbatim where quoted)

- "can we update p02-ui with latest Ui and data? no need backend and login.."
- "my requirement is to host this in git same like U1 stage and present this to management.. U2 cannot host in git since it has backend..
  this is only for demo purpose.. but all the Ui and data should be current data.."
- Method proposed by the orchestrator and accepted ("go ahead, use a separate demo branch"):
  1. The demo is the **real U2 web app** built in the existing prototype mode (`src/eq-web/prototype/`, `npm run build:prototype`), not a
     hand-written copy, so the UI is always the current UI. No backend, no login.
  2. **Data = a recorded snapshot of the current app**: read responses of the real API on a disposable local database loaded with the
     current data, saved as JSON and served in the browser by the prototype data source.
  3. The main lists filter, search and page **in the browser** like the real app; save / approve / edit actions show
     "Demo: changes are not saved." (no write reaches anything).
  4. **Privacy (the site is public):** people's names are replaced by role names (for example "EQ Section Head", "FAC user", "Fitter
     team"); **no photos** (FAC photos, evidence, uploads) and **no protected drawings / manuals** (PDF or image content); equipment and part
     data stay as they are.
  5. **Separate `demo` branch** keeps the large recorded data and the built site out of `main`'s history.
  6. `p02-ui` stays untouched as the record of the U1 prototype; the U1 prototype stays reachable under `/u1/` of the Pages site.
  7. The dev system is not affected: production entry and host build never import `prototype/` (D-21, `check:bundle`), no API, schema,
     migration, import or permission change, own disposable LocalDB and own ports only.

## What to build

### A. On `main` (code, small)
1. **Demo data source** in `src/eq-web/prototype/` (replacing or extending `fixtureDataSource.ts`): `getSession` from the snapshot
   (businessDate fixed to the recording date, role switch `?role=admin|management|eq-team|fac-team`, default management or admin: your call,
   state it), `work.get` / `admin.get` / `getBytes` answered from the snapshot files, `command` / `upload` rejected with an ApiError whose
   message is "Demo: changes are not saved." Unrecorded reads give a clear "Not available in the demo" state, never a crash or a blank page.
   Exports (Excel), file View / Download and photo reads: "Not available in the demo".
2. **In-browser filtering, search and paging** over the full recorded set for at least: Fleet (type, search, status, overdue), EQ Jobs >
   Spare parts condition (equipment, type, flag, search, Due filter of Repair-U2ag incl. Include overdue, tiles), EQ Jobs > Special /
   Projects, FAC Jobs (My work / Board / List, its filters incl. Due, cursor paging) and the FAC Dashboard. Mirror the server semantics
   (read the server query code); add vitest for each filter function against small fixtures.
3. **Recorder** `tools/demo/record.mjs` (+ a `tools/demo/refresh.ps1` that runs the whole refresh): starts the API on a new disposable
   LocalDB (create, `seed-demo`, 06_12 QC and RTG workbook import through the Admin API as the current app does, then delete), own ports,
   signs in the way existing evidence tools do, walks every read endpoint the screens use (all QC01-14, RTG01-46, ES01-07 equipment reads:
   tree, right card, technical, positions, spare parts, history, scene manifest and model files for bound scenes, FAC dashboard / jobs /
   timelines, approvals with a few sample requests so the page is not empty, Admin read pages) and writes the snapshot plus a manifest
   (recording date, git commit of main, counts, sizes). Apply the privacy rules of decision 4 in the recorder (map every person name it
   meets to a role name; drop photo / file bytes and URLs), and add a check that fails the refresh if a name from the source people list or
   a photo payload remains.
4. **Pages build:** prototype mode builds with a relative or configurable base for the Pages sub-path and a 404.html copy so deep links work;
   banner "Demo - data as of <date>. Changes are not saved." Only inside the `mode === 'prototype'` branch of `vite.config.ts`.
   `check:bundle` must still prove the production bundle has no prototype code.
5. **Workflow** `.github/workflows/deploy-demo.yml` (keep manual `workflow_dispatch`, keep `if: github.ref == 'refs/heads/main'` so the
   existing github-pages environment rules hold): check out `main`, then the `demo` branch into a sub-folder; publish the demo site at
   the root and the current U1 package (p02-ui + p03 viewer + model v1, as packaged today) under `/u1/`. Keep the attempt-specific artifact
   names of the 26 October fix.

### B. On a new orphan branch `demo` (data and built site)
- Create it as an **orphan** branch (no main history) through a git worktree under `tmp/` (git-ignored); never switch the main checkout's
  branch (other sessions work in it). Content: the built static site (`site/`), the snapshot manifest and a short README (what it is,
  data date, main commit it was built from, how to refresh: `tools/demo/refresh.ps1` on main, then commit in the demo worktree).
- Commit locally on `demo`; **do not push**.

## Rules
- Do not touch `p02-ui`, `p03-qc-model`, documents/, outputs/, "Drawings and manuals/", the Portal source, the user's preview (ports
  5174/5180/5310/5312, MSSQLLocalDB preview databases) or other sessions' uncommitted files. Stage only your own files on main (never
  `git add -A`).
- No API, schema, migration, import or permission change. If something cannot be recorded without one, stop and report.
- Size: report the site size; if the snapshot exceeds ~80 MB or a single file 50 MB, split / compress (gzip JSON decoded in the browser is
  fine) and report.

## Checks
- vitest (all, including new demo filter tests), typecheck, lint, `check:bundle`; `build` and `build:host` unchanged in output except hashes.
- Serve the built `site/` statically on your own port (sub-path like Pages, e.g. `/EQ_MAINTENANCE/`) in isolated Chrome: 1440 px screenshots
  of Fleet, a QC equipment page with the 3D model and a selected part's Technical tab, EQ Jobs > Spare parts with a Due filter, FAC
  Dashboard, FAC Jobs, Approvals; one 390 px Fleet; a deep link reload; a save attempt showing the demo message. Evidence under
  docs/evidence/Demo-U2/ (REPORT.md, screens/).
- Privacy check output in the report.

## Records and commit
- DECISIONS: one section dated 6 December 2026 with the next free D-numbers and U2-C number when you write it (latest seen D-577 /
  U2-C80); quote the user decisions above. IMPLEMENTATION_STATUS: one line at the top. HANDOVER: a short "Management demo" section (how to
  refresh, push and publish).
- Main: one commit, message starts `Demo-U2:`. Demo branch: one commit. No push.

## Final message
Changed files on main, demo branch commit and contents, site size, what works / what shows "Not available in the demo", privacy check
result, check counts, screenshot paths, D / U2-C numbers, both commit hashes, and the exact steps the user must do to publish (push both
branches, Pages environment settings if any, Run workflow). Recommend whether a focused independent review is warranted.
