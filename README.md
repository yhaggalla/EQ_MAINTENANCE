# EQ & FAC Asset Management - management demo (branch `demo`)

Static demo of the current working application (U2 build) for management presentations on GitHub Pages.
No backend, no login, nothing is saved. This branch holds only the built site and its recorded data; the source code lives on `main`.

- **What:** the real U2 web app built in prototype mode (`src/eq-web`, `vite build --mode prototype`, base `/EQ_MAINTENANCE/`) reading a
  recorded snapshot of the real API instead of a server. Lists filter, search and page in the browser with the server's rules.
  Save, approve and edit actions answer "Demo: changes are not saved."; Excel exports, photos, drawings and file downloads say
  "Not available in the demo." The banner has **View as: Admin / Management / EQ team / FAC team** (default Admin).
- **Data as of:** see `snapshot-manifest.json` (`businessDate`, `recordedUtc`, `counts`); the demo banner shows the same date. Each
  refresh replaces the manifest, so this README stays true. First recording: 6 December 2026, 67 units (QC01-14, RTG01-46, ES01-07),
  12,318 spare-part positions (06_12 QC and RTG lists), 23 EQ jobs, 114 FAC jobs, 3 sample approval requests.
- **Privacy (public site):** people's names are replaced by role names (EQ Section Head, FAC user, FAC team PIC, ...); no photos, no
  drawings or manuals, no e-mail addresses. The recorder and a scan of the built site both found no remaining names or files.
- **Built from:** the `main` commit in `snapshot-manifest.json` (`mainCommit`; `uncommittedSourceFiles` counts local changes at
  recording time). Decisions D-578..D-583 (U2-C81) in `docs/DECISIONS.md` on `main`.

## Layout

    site/                   the published demo (index.html, 404.html for deep links, assets/, demo-data/ = recorded snapshot)
    snapshot-manifest.json  copy of site/demo-data/manifest.json (date, counts, sizes, privacy check)

The Pages workflow on `main` (`.github/workflows/deploy-demo.yml`, run by hand) publishes `site/` at the site root and the U1
prototype (p02-ui) under `/u1/`.

## Refresh (on `main`)

1. On `main`, from the repository root: `.\tools\demo\refresh.ps1 -DemoWorktree tmp\demo-worktree`
   To show the same data as the preview, add `-FromDatabase EqMaintenanceDisposable_Local` (D-594: records a copy-only backup of the
   preview database instead of seeded data; used since 14 December 2026).
   (creates a task-owned LocalDB instance, records, checks the browser filters against the server, builds the site, copies it here and
   deletes the LocalDB instance). Without `-DemoWorktree` the site is left in `tmp\demo-u2\site`.
   The refresh stops if the privacy scan of the built site finds a problem. The automatic check knows the people in the seed data;
   if new people's names reach the workbooks, seed data or remarks, add them to `tools/demo/privacy.mjs` on `main` before publishing.
2. Check it locally: `node tools/demo/serve.mjs tmp/demo-u2/site 5470 /EQ_MAINTENANCE/` and open http://127.0.0.1:5470/EQ_MAINTENANCE/.
3. Commit here: `git -C tmp/demo-worktree add -A` and `git -C tmp/demo-worktree commit -m "Demo data as of <date>"`.
4. Push `demo` (and `main` if it changed), then run the "Publish EQ Maintenance demo" workflow from `main`.
