<#
  Demo-U2 (D-578..D-583): whole refresh of the static management demo (GitHub Pages, branch `demo`).

  1. creates a task-owned LocalDB instance (EqDemo*, never MSSQLLocalDB or any shared server),
  2. builds the solution into an isolated folder (tmp\demo-u2\build; the developer's bin folders are not touched),
  3. records the snapshot (tools\demo\record.mjs: disposable database, seed like the preview, 06_12 QC/RTG workbook import through the
     Admin API, every read the screens use, role names instead of people's names, no photos or protected files; the database is dropped),
  4. runs the browser-filter parity check against the recorded server answers,
  5. builds the demo site (src\eq-web, vite --mode prototype, base /EQ_MAINTENANCE/) and copies the snapshot into site\demo-data,
  6. optionally copies the site into the `demo` worktree (-DemoWorktree), ready to commit there,
  7. stops and deletes the LocalDB instance (also on failure).

  Nothing is pushed, deployed or published. Run from the repository root on main:
      .\tools\demo\refresh.ps1                                  # site in tmp\demo-u2\site
      .\tools\demo\refresh.ps1 -DemoWorktree tmp\demo-worktree  # also refresh the demo branch worktree (then commit there)
      .\tools\demo\refresh.ps1 -FromDatabase EqMaintenanceDisposable_Local -DemoWorktree tmp\demo-worktree
          # D-594: record a COPY_ONLY backup of the user's preview database instead of seeding (same data as the preview);
          # the preview database is only read by BACKUP, the copy lives in the task-owned instance and is dropped.
#>
[CmdletBinding()]
param(
    [string]$Instance = 'EqDemoRefresh',
    [string]$Base = '/EQ_MAINTENANCE/',
    [string]$DemoWorktree = '',
    [string]$FromDatabase = '',
    [string]$FromServer = '(localdb)\MSSQLLocalDB',
    [int]$PortalPort = 5455,
    [int]$HostPort = 5456
)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
Set-Location $root
if ($Instance -notmatch '^EqDemo[A-Za-z0-9_.-]*$') { throw 'Use a task-owned instance name starting with EqDemo.' }
foreach ($p in @($PortalPort, $HostPort)) { if (@(5174, 5180, 5310, 5311, 5312) -contains $p) { throw "Port $p belongs to the preview; choose another." } }

$work = Join-Path $root 'tmp\demo-u2'
$build = Join-Path $work 'build'
$snapshot = Join-Path $work 'snapshot'
$parity = Join-Path $work 'parity.json.gz'
$site = Join-Path $work 'site'
$sourceBackup = Join-Path $work 'preview-copy.bak'
if ($FromDatabase -and $FromDatabase -notmatch '^EqMaintenanceDisposable_[A-Za-z0-9_]+$') { throw 'Use -FromDatabase with a disposable EqMaintenanceDisposable_* database.' }
if ($FromServer -notmatch '^\(localdb\)\\[A-Za-z0-9_.-]+$') { throw 'Use -FromServer with a local (localdb)\<instance>.' }
New-Item -ItemType Directory -Force -Path $work | Out-Null

function Invoke-Step([string]$name, [scriptblock]$block) {
    Write-Host "== $name"
    & $block
    if ($LASTEXITCODE -and $LASTEXITCODE -ne 0) { throw "$name failed (exit $LASTEXITCODE)" }
}

try {
    $existing = (& sqllocaldb info) -split "`r?`n" | Where-Object { $_ -eq $Instance }
    if (-not $existing) { Invoke-Step "create LocalDB $Instance" { sqllocaldb create $Instance -s | Out-Null } }
    else { Invoke-Step "start LocalDB $Instance" { sqllocaldb start $Instance | Out-Null } }

    if ($FromDatabase) {
        if (Test-Path $sourceBackup) { Remove-Item -Force $sourceBackup }
        Invoke-Step "copy-only backup of $FromDatabase" { sqlcmd -S $FromServer -E -b -Q "BACKUP DATABASE [$FromDatabase] TO DISK = N'$sourceBackup' WITH COPY_ONLY, INIT" | Out-Null }
        $env:EQ_DEMO_SOURCE_BACKUP = $sourceBackup
        $env:EQ_DEMO_SOURCE_NAME = $FromDatabase
    }

    Invoke-Step 'isolated dotnet build' { dotnet build Cict.EqMaintenance.sln --artifacts-path $build -v quiet -nologo }

    $env:EQ_LOCALDB_INSTANCE = $Instance
    $env:EQ_ARTIFACTS = $build
    $env:EQ_DEMO_PORTAL_PORT = "$PortalPort"
    $env:EQ_DEMO_HOST_PORT = "$HostPort"
    Remove-Item Env:EQ_DEMO_ONLY -ErrorAction SilentlyContinue
    Invoke-Step 'record snapshot' { node tools/demo/record.mjs $snapshot $parity }

    Push-Location (Join-Path $root 'src\eq-web')
    try {
        $env:DEMO_SNAPSHOT = $snapshot
        $env:DEMO_PARITY = $parity
        Invoke-Step 'browser filters vs recorded server answers' { npx vitest run prototype/demo/parity.test.ts }
        Remove-Item Env:DEMO_SNAPSHOT, Env:DEMO_PARITY -ErrorAction SilentlyContinue
        $env:EQ_DEMO_BASE = $Base
        Invoke-Step 'build demo site' { npx tsc --noEmit; if ($LASTEXITCODE -eq 0) { npx vite build --mode prototype --outDir $site --emptyOutDir } }
        Remove-Item Env:EQ_DEMO_BASE -ErrorAction SilentlyContinue
    } finally { Pop-Location }

    Copy-Item -Recurse -Force $snapshot (Join-Path $site 'demo-data')
    New-Item -ItemType File -Force -Path (Join-Path $site '.nojekyll') | Out-Null
    # Review-Demo-U2 finding 1: scan everything that will be public (data bundles, scene manifests, built JS / HTML); fails on any problem.
    Invoke-Step 'privacy scan of the built site' { node tools/demo/privacy-scan.mjs $site }
    $bytes = (Get-ChildItem -Recurse -File $site | Measure-Object -Sum Length).Sum
    Write-Host ("== site {0} ({1:N1} MB)" -f $site, ($bytes / 1MB))

    if ($DemoWorktree) {
        $wt = Resolve-Path $DemoWorktree
        $branch = (& git -C $wt rev-parse --abbrev-ref HEAD).Trim()
        if ($branch -ne 'demo') { throw "$wt is not the demo branch worktree (found $branch)." }
        $target = Join-Path $wt 'site'
        if (Test-Path $target) { Remove-Item -Recurse -Force $target }
        Copy-Item -Recurse $site $target
        Copy-Item -Force (Join-Path $snapshot 'manifest.json') (Join-Path $wt 'snapshot-manifest.json')
        Write-Host "== copied into $target; review, then commit in the demo worktree (git -C $wt add -A; git -C $wt commit)."
    }
} finally {
    # Review-Demo-U2 finding 3: cleanup must not stop on a native-command error (for example an instance that was never created).
    $ErrorActionPreference = 'Continue'
    foreach ($n in 'EQ_LOCALDB_INSTANCE', 'EQ_ARTIFACTS', 'EQ_DEMO_PORTAL_PORT', 'EQ_DEMO_HOST_PORT', 'EQ_DEMO_BASE', 'DEMO_SNAPSHOT', 'DEMO_PARITY', 'EQ_DEMO_SOURCE_BACKUP', 'EQ_DEMO_SOURCE_NAME') { Remove-Item "Env:$n" -ErrorAction SilentlyContinue }
    Write-Host "== stop and delete LocalDB $Instance"
    sqllocaldb stop $Instance -k 2>$null | Out-Null
    sqllocaldb delete $Instance 2>$null | Out-Null
    if (Test-Path $sourceBackup) { Remove-Item -Force $sourceBackup }
}
