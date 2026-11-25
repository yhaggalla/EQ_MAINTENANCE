<#
  Local validation command for the application foundation (P04): backend build + tests, frontend typecheck + lint + unit tests +
  host build + bundle guard. Runs sequentially (no concurrent builds on the same outputs). Starts no server and needs no secrets.
  The integration tests create and drop one dedicated EqMaintenanceDisposable_P04Test_* database on LocalDB (they skip with a
  reason when LocalDB is not available).

    .\tools\validate.ps1            # everything
    .\tools\validate.ps1 -SkipWeb   # backend only
    .\tools\validate.ps1 -SkipBackend
#>
[CmdletBinding()]
param(
    [switch]$SkipWeb,
    [switch]$SkipBackend,
    [string]$IsolatedOutput
)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$webDir = Join-Path $root 'src\eq-web'
$results = New-Object System.Collections.Generic.List[object]
$buildOptions = @()
$testOptions = @()
if ($IsolatedOutput) {
    $IsolatedOutput = [IO.Path]::GetFullPath($IsolatedOutput)
    $tmpRoot = [IO.Path]::GetFullPath((Join-Path $root 'tmp')) + [IO.Path]::DirectorySeparatorChar
    if (-not $IsolatedOutput.StartsWith($tmpRoot, [StringComparison]::OrdinalIgnoreCase)) {
        throw 'IsolatedOutput must be a dedicated folder under the repository tmp directory.'
    }
    if (-not $SkipBackend -and ($env:EQ_LOCALDB_INSTANCE -notmatch '^[A-Za-z0-9_.-]{1,64}$' -or $env:EQ_LOCALDB_INSTANCE -eq 'MSSQLLocalDB')) {
        throw 'Set EQ_LOCALDB_INSTANCE to a task-owned LocalDB instance.'
    }
    $artifacts = Join-Path $IsolatedOutput 'backend'
    $webroot = Join-Path $IsolatedOutput 'webroot'
    $buildOptions = @('--artifacts-path', $artifacts, '-p:NuGetAudit=false', '--source', (Join-Path $env:USERPROFILE '.nuget/packages'))
    $testOptions = @('--artifacts-path', $artifacts, '--max-parallel-test-modules', '1')
}

function Step([string]$name, [scriptblock]$body) {
    Write-Host "== $name" -ForegroundColor Cyan
    $sw = [Diagnostics.Stopwatch]::StartNew()
    & $body
    $ok = ($LASTEXITCODE -eq 0)
    $results.Add([pscustomobject]@{ Step = $name; Result = $(if ($ok) { 'PASS' } else { 'FAIL' }); Seconds = [math]::Round($sw.Elapsed.TotalSeconds, 1) })
    if (-not $ok) { $results | Format-Table -AutoSize | Out-String | Write-Host; throw "Step failed: $name" }
}

Push-Location $root
try {
    if (-not $SkipBackend) {
        $buildName = if ($IsolatedOutput) { 'dotnet build (isolated, cached packages)' } else { 'dotnet build (warnings as errors, NuGet audit)' }
        Step $buildName { dotnet build Cict.EqMaintenance.sln --nologo -v q @buildOptions }
        Step 'dotnet test (domain, application, architecture, API integration + disposable LocalDB)' { dotnet test --solution Cict.EqMaintenance.sln --no-build @testOptions }
    }
    if (-not $SkipWeb) {
        Push-Location $webDir
        try {
            if (-not (Test-Path 'node_modules')) {
                if ($IsolatedOutput) { throw 'Offline isolated validation needs the existing web dependencies.' }
                Step 'npm ci' { npm ci --no-audit --no-fund }
            }
            Step 'web typecheck' { npm run typecheck --silent }
            Step 'web lint' { npm run lint --silent }
            Step 'web unit tests' { npm test --silent }
            if ($IsolatedOutput) {
                Step 'web build into isolated output' { node node_modules/vite/bin/vite.js build --outDir $webroot --emptyOutDir }
                Step 'web bundle guard (isolated output)' { node scripts/check-bundle.mjs $webroot }
            } else {
                Step 'web build into the host wwwroot' { npm run build:host --silent }
                Step 'web bundle guard (no prototype, no external references)' { npm run check:bundle --silent }
            }
        } finally { Pop-Location }
    }
    $results | Format-Table -AutoSize
    Write-Host 'VALIDATION PASSED' -ForegroundColor Green
} finally { Pop-Location }
