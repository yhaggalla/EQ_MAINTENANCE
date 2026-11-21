<#
  Local foundation helper for the EQ & FAC Asset Management host (P04).
  It starts and stops ONLY the processes it started itself (PID + start time recorded in tmp\eq-local\processes.json) and creates /
  migrates / drops ONLY a disposable database named EqMaintenanceDisposable_* on a LOCAL SQL Server (default LocalDB). It never kills
  by port or by process name, never touches the user's prototype server on 5312, never starts other apps and never prints secrets.

  Usage (from the repository root, Windows PowerShell 5.1 or PowerShell 7):
    .\tools\eq-local.ps1 DbCreate          # create the empty disposable database + marker
    .\tools\eq-local.ps1 DbMigrate         # apply EF Core migrations (disposable target only)
    .\tools\eq-local.ps1 Start             # build and start the host on http://127.0.0.1:5310/eq-maintenance
    .\tools\eq-local.ps1 Start -Web        # also start the Vite dev server on 5311 (proxies /eq-maintenance/api to 5310)
    .\tools\eq-local.ps1 Start -Web -Prototype   # Vite prototype build with synthetic sessions (no host needed)
    .\tools\eq-local.ps1 Status
    .\tools\eq-local.ps1 Stop              # stops only what Start recorded
    .\tools\eq-local.ps1 DbDrop            # drop the disposable database (guarded)
#>
[CmdletBinding()]
param(
    [Parameter(Position = 0, Mandatory = $true)]
    [ValidateSet('Start', 'Stop', 'Status', 'DbCreate', 'DbMigrate', 'DbCheck', 'DbDrop')]
    [string]$Action,
    [string]$DatabaseName = 'EqMaintenanceDisposable_Local',
    [string]$Server = '(localdb)\MSSQLLocalDB',
    [string]$StorageRoot = (Join-Path $env:LOCALAPPDATA 'EqMaintenanceLocal\storage'),
    [int]$HostPort = 5310,
    [int]$WebPort = 5311,
    [switch]$Web,
    [switch]$Prototype
)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$stateDir = Join-Path $root 'tmp\eq-local'
$stateFile = Join-Path $stateDir 'processes.json'
$apiProject = Join-Path $root 'src\Cict.EqMaintenance.Api'
$cliProject = Join-Path $root 'src\Cict.EqMaintenance.AdminCli\Cict.EqMaintenance.AdminCli.csproj'
$webDir = Join-Path $root 'src\eq-web'

if ($DatabaseName -notmatch '^EqMaintenanceDisposable_[A-Za-z0-9_]+$') {
    throw "Refused: -DatabaseName must match ^EqMaintenanceDisposable_[A-Za-z0-9_]+$ (disposable databases only)."
}
if ($Server -notmatch '^(\(localdb\)\\[A-Za-z0-9_.-]+|\.(\\[A-Za-z0-9_.-]+)?|localhost(\\[A-Za-z0-9_.-]+)?|\(local\)(\\[A-Za-z0-9_.-]+)?)$') {
    throw "Refused: -Server must be a local SQL Server ((localdb)\<instance>, ., localhost, (local))."
}

function Get-Connection {
    return "Server=$Server;Database=$DatabaseName;Integrated Security=true;TrustServerCertificate=true;Connect Timeout=15"
}

function Invoke-Cli([string]$command) {
    $env:ConnectionStrings__EqMaintenance = Get-Connection
    try {
        & dotnet run --project $cliProject --configuration Debug -- $command
        if ($LASTEXITCODE -ne 0) { throw "AdminCli '$command' failed with exit code $LASTEXITCODE" }
    } finally {
        Remove-Item Env:\ConnectionStrings__EqMaintenance -ErrorAction SilentlyContinue
    }
}

function Read-State {
    if (Test-Path $stateFile) { return @(Get-Content $stateFile -Raw | ConvertFrom-Json) }
    return @()
}

function Save-State($entries) {
    New-Item -ItemType Directory -Force -Path $stateDir | Out-Null
    ConvertTo-Json -InputObject @($entries) | Set-Content -Path $stateFile -Encoding UTF8
}

# An entry is "ours" only if the same PID still has the recorded start time (guards against PID reuse).
function Test-Ours($entry) {
    $p = Get-Process -Id $entry.pid -ErrorAction SilentlyContinue
    return ($null -ne $p) -and ($p.StartTime.ToUniversalTime().ToString('o') -eq $entry.startUtc)
}

function Start-Tracked([string]$name, [string]$file, [string[]]$arguments, [string]$workDir, [int]$port) {
    $listening = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue
    if ($listening) { throw "Port $port is already in use by another process; refusing to start $name (nothing was stopped)." }
    $logDir = Join-Path $stateDir 'logs'
    New-Item -ItemType Directory -Force -Path $logDir | Out-Null
    $proc = Start-Process -FilePath $file -ArgumentList $arguments -WorkingDirectory $workDir -PassThru -WindowStyle Hidden `
        -RedirectStandardOutput (Join-Path $logDir "$name.out.log") -RedirectStandardError (Join-Path $logDir "$name.err.log")
    Start-Sleep -Milliseconds 400
    return [pscustomobject]@{ name = $name; pid = $proc.Id; startUtc = $proc.StartTime.ToUniversalTime().ToString('o'); port = $port }
}

switch ($Action) {
    'DbCreate'  { Invoke-Cli 'create-disposable' }
    'DbMigrate' { Invoke-Cli 'migrate' }
    'DbCheck'   { Invoke-Cli 'check' }
    'DbDrop'    { Invoke-Cli 'drop' }

    'Start' {
        $entries = @(Read-State | Where-Object { Test-Ours $_ })
        if ($entries.Count -gt 0) { throw "Already started (PIDs: $(($entries | ForEach-Object pid) -join ', ')). Run Stop first." }
        $new = @()
        if (-not $Prototype) {
            New-Item -ItemType Directory -Force -Path $StorageRoot | Out-Null
            & dotnet build $apiProject --configuration Debug --nologo -v q
            if ($LASTEXITCODE -ne 0) { throw 'Host build failed.' }
            $env:ASPNETCORE_ENVIRONMENT = 'Development'
            $env:ASPNETCORE_URLS = "http://127.0.0.1:$HostPort"
            $env:ConnectionStrings__EqMaintenance = Get-Connection
            $env:EqStorage__RootPath = $StorageRoot
            # P05: the host's only scheme is the shared Portal cookie. Standalone it trusts the local same-origin Portal
            # (tools\p05\eq-portal-local.ps1); without a Portal session every API call stays 401 (fail closed).
            $env:EqHost__CanonicalOrigin = 'http://127.0.0.1:5174'
            $env:SharedAuth__Issuer = 'http://127.0.0.1:5174/auth'
            $env:SharedAuth__JwksAddress = 'http://127.0.0.1:5174/auth/.well-known/jwks.json'
            $env:SharedAuth__AccessCookieName = 'CictEng.Access.Dev'
            $env:SharedAuth__AllowInsecureHttpForDevelopment = 'true'
            try {
                $dll = Join-Path $apiProject 'bin\Debug\net10.0\Cict.EqMaintenance.Api.dll'
                $new += Start-Tracked 'host' 'dotnet' @($dll) $apiProject $HostPort
            } finally {
                Remove-Item Env:\ConnectionStrings__EqMaintenance, Env:\EqStorage__RootPath, Env:\ASPNETCORE_URLS, Env:\ASPNETCORE_ENVIRONMENT, Env:\EqHost__CanonicalOrigin, Env:\SharedAuth__Issuer, Env:\SharedAuth__JwksAddress, Env:\SharedAuth__AccessCookieName, Env:\SharedAuth__AllowInsecureHttpForDevelopment -ErrorAction SilentlyContinue
            }
        }
        if ($Web -or $Prototype) {
            $viteArgs = @((Join-Path $webDir 'node_modules\vite\bin\vite.js'))
            if ($Prototype) { $viteArgs += @('--mode', 'prototype') }
            $new += Start-Tracked 'vite' 'node' $viteArgs $webDir $WebPort
        }
        Save-State $new
        Write-Host 'Started:'
        $new | ForEach-Object { Write-Host ("  {0} pid {1} port {2}" -f $_.name, $_.pid, $_.port) }
        if (-not $Prototype) { Write-Host "Host: http://127.0.0.1:$HostPort/eq-maintenance (API answers 401 without a Portal session; use tools\p05\eq-portal-local.ps1 for sign-in)" }
        if ($Web -or $Prototype) { Write-Host "Web : http://127.0.0.1:$WebPort/eq-maintenance/" }
    }

    'Stop' {
        $entries = Read-State
        if ($entries.Count -eq 0) { Write-Host 'Nothing recorded; nothing to stop.'; return }
        foreach ($e in $entries) {
            if (Test-Ours $e) {
                & taskkill /PID $e.pid /T /F | Out-Null
                Write-Host ("Stopped {0} (pid {1})" -f $e.name, $e.pid)
            } else {
                Write-Host ("{0} (pid {1}) is not running or the PID was reused; left alone." -f $e.name, $e.pid)
            }
        }
        Remove-Item $stateFile -ErrorAction SilentlyContinue
    }

    'Status' {
        $entries = Read-State
        if ($entries.Count -eq 0) { Write-Host 'No processes recorded.'; return }
        foreach ($e in $entries) { Write-Host ("{0} pid {1} port {2}: {3}" -f $e.name, $e.pid, $e.port, $(if (Test-Ours $e) { 'running' } else { 'not running' })) }
    }
}
