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
param([switch]$SkipWeb, [switch]$SkipBackend)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$webDir = Join-Path $root 'src\eq-web'
$results = New-Object System.Collections.Generic.List[object]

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
        Step 'dotnet build (warnings as errors, NuGet audit)' { dotnet build Cict.EqMaintenance.sln --nologo -v q }
        Step 'dotnet test (domain, application, architecture, API integration + disposable LocalDB)' { dotnet test --solution Cict.EqMaintenance.sln --no-build }
    }
    if (-not $SkipWeb) {
        Push-Location $webDir
        try {
            if (-not (Test-Path 'node_modules')) { Step 'npm ci' { npm ci --no-audit --no-fund } }
            Step 'web typecheck' { npm run typecheck --silent }
            Step 'web lint' { npm run lint --silent }
            Step 'web unit tests' { npm test --silent }
            Step 'web build into the host wwwroot' { npm run build:host --silent }
            Step 'web bundle guard (no prototype, no external references)' { npm run check:bundle --silent }
        } finally { Pop-Location }
    }
    $results | Format-Table -AutoSize
    Write-Host 'VALIDATION PASSED' -ForegroundColor Green
} finally { Pop-Location }
