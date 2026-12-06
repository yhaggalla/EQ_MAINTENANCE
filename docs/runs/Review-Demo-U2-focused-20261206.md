# Review-Demo-U2 (focused, independent, read-only) - 6 December 2026

Runner: Claude reviewer subagent eq-review-opus-high (D-443). Read only: change no file, create no database, start no server on the user's
ports (5174/5180/5310/5312) and push nothing. Verdict PASS or NEEDS FIXES with numbered findings (file:line, why, fix).

Subject: Demo-U2 (run prompt `docs/runs/Demo-U2-static-pages-demo-20261206.md`, decisions D-578..D-583, U2-C81): main commit `7a7feea`
(diff `d94b251..7a7feea`) and the orphan branch `demo` commit `23ca4dc` (also checked out at `tmp/demo-worktree`). The site will be
**public** on GitHub Pages after the user pushes and runs the workflow, so privacy findings are the most important.

## Focus
1. **Privacy (blocking).** Inspect the published content on `demo` (`site/`, `site/demo-data/` gzip bundles: decompress and search) and
   the rules in `tools/demo/privacy.mjs`, `privacy-scan.mjs`, `record.mjs`. Decisions: people's names replaced by role names; no photos,
   evidence or uploads; no protected drawing / manual content; equipment and part data kept. Look for: real person names (take the source
   people list the recorder uses and also search for names in free-text fields such as remarks, reasons, descriptions, audit entries,
   org chart, access matrix, responsible person, PIC), e-mail addresses, Portal user names / profile ids, photo or file bytes / URLs,
   internal host names, connection strings, tokens or secrets, local machine paths. Report anything that would be public.
2. **Dev system isolation.** Production entry / `build` / `build:host` never import `prototype/` (D-21); `vite.config.ts` changes act only
   in prototype mode; `check-bundle.mjs` still guards the production bundle. No API, schema, migration, import or permission change in the
   diff. The recorder and refresh script use only their own LocalDB instance and ports and drop what they create (read the code; do not
   run it).
3. **Workflow** `.github/workflows/deploy-demo.yml`: still manual and main-only, permissions minimal, checks out the `demo` branch
   correctly, demo at the root and U1 under `/u1/` with working relative paths, attempt-specific artifact names, no secrets.
4. **Demo correctness.** `prototype/demo/filters.ts` against the server semantics for Fleet, EQ spare parts (incl. Due / Include overdue,
   tiles, 1,000-row cap), Special/Projects and FAC Jobs (filters, Due, cursor paging); unrecorded reads and writes fail clearly, never
   blank or crash; tests meaningful. Spot-check against the screenshots in `docs/evidence/Demo-U2/screens/`.
5. **refresh.ps1** was never run end to end (the builder ran its steps one by one): read it for errors that would break the user's first
   refresh (paths, worktree handling, cleanup on failure, LocalDB instance name, ports).
6. Records: DECISIONS / IMPLEMENTATION_STATUS / HANDOVER entries accurate; the evidence `REPORT.md` is missing (known: the builder's write
   was refused); note it, do not write it.

Report: verdict, findings by severity (blocking / should fix / note), and what you checked.
