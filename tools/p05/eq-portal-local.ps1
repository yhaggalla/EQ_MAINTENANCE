<#
  P05 local same-origin Portal -> EQ integration runner (PORTAL_INTEGRATION_PLAN s7, R-5).

  Start:  isolated LocalDB databases EqMaintenanceDisposable_Identity_<run> and EqMaintenanceDisposable_P05_<run> (created with
          markers, migrated, never any other database), generated local-only secrets under tmp\p05-runtime (ignored, never printed),
          then Identity (5180) and portal-web (5174) from the Portal working tree and the EQ host (5310, built SPA in wwwroot).
          UMMS, PayPrep and Safety are NOT started and nothing of theirs is seeded or read. The eq-maintenance registry row stays
          DISABLED until the walkthrough enables it through the audited PortalAdmin endpoint.
  Stop:   stops only the processes this runner recorded (PID + start time), drops both disposable databases through their
          guards and deletes the runtime secrets.

    .\tools\p05\eq-portal-local.ps1 Start
    .\tools\p05\eq-portal-local.ps1 Status
    .\tools\p05\eq-portal-local.ps1 Stop
#>
[CmdletBinding()]
param(
    [Parameter(Position = 0, Mandatory = $true)]
    [ValidateSet('Start', 'Stop', 'Status')]
    [string]$Action,
    [string]$PortalRoot = 'F:\CODEX\CICT-ENG_MAIN_PAGE'
)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$runtime = Join-Path $root 'tmp\p05-runtime'
$stateFile = Join-Path $runtime 'state.json'
$secretsFile = Join-Path $runtime 'secrets.json'
$logDir = Join-Path $runtime 'logs'
$server = '(localdb)\MSSQLLocalDB'
$bootstrapProject = Join-Path $PSScriptRoot 'PortalLocalBootstrap\PortalLocalBootstrap.csproj'
$cliProject = Join-Path $root 'src\Cict.EqMaintenance.AdminCli\Cict.EqMaintenance.AdminCli.csproj'
$apiProject = Join-Path $root 'src\Cict.EqMaintenance.Api'
$identityProject = Join-Path $PortalRoot 'src\CictEng.Identity'
$portalWeb = Join-Path $PortalRoot 'src\portal-web'
$ports = @{ identity = 5180; portal = 5174; eq = 5310 }
Set-Location $root

function New-Secret([int]$bytes) { $b = New-Object byte[] $bytes; [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b); return $b }
function New-Password { return 'P05-' + ([Convert]::ToBase64String((New-Secret 18)) -replace '[+/=]', 'x') + '-9a' }
function Connection([string]$db) { return "Server=$server;Database=$db;Integrated Security=true;TrustServerCertificate=true;Connect Timeout=30" }

function Test-Ours($entry) {
    $p = Get-Process -Id $entry.pid -ErrorAction SilentlyContinue
    return ($null -ne $p) -and ($p.StartTime.ToUniversalTime().ToString('o') -eq $entry.startUtc)
}

function Start-Tracked([string]$name, [string]$file, [string[]]$arguments, [string]$workDir, [int]$port, [hashtable]$environment) {
    if (Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue) { throw "Port $port is in use; refusing to start $name (nothing was stopped)." }
    foreach ($k in $environment.Keys) { Set-Item -Path "Env:$k" -Value $environment[$k] }
    try {
        $proc = Start-Process -FilePath $file -ArgumentList $arguments -WorkingDirectory $workDir -PassThru -WindowStyle Hidden `
            -RedirectStandardOutput (Join-Path $logDir "$name.out.log") -RedirectStandardError (Join-Path $logDir "$name.err.log")
    } finally {
        foreach ($k in $environment.Keys) { Remove-Item -Path "Env:$k" -ErrorAction SilentlyContinue }
    }
    Start-Sleep -Milliseconds 400
    return [pscustomobject]@{ name = $name; pid = $proc.Id; startUtc = $proc.StartTime.ToUniversalTime().ToString('o'); port = $port }
}

function Wait-Http([string]$url, [int]$seconds = 90) {
    for ($i = 0; $i -lt $seconds; $i++) {
        try { $r = Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec 3; if ($r.StatusCode -lt 500) { return $true } } catch { if ($_.Exception.Response -and [int]$_.Exception.Response.StatusCode -lt 500) { return $true } }
        Start-Sleep -Seconds 1
    }
    throw "Timed out waiting for $url"
}

function Invoke-Bootstrap([string]$command, [hashtable]$environment) {
    foreach ($k in $environment.Keys) { Set-Item -Path "Env:$k" -Value $environment[$k] }
    Push-Location $PortalRoot   # the Portal's SDK 8 toolchain builds and runs the Portal Identity code
    try {
        & dotnet run --project $bootstrapProject --no-launch-profile -- $command
        if ($LASTEXITCODE -ne 0) { throw "PortalLocalBootstrap $command failed ($LASTEXITCODE)." }
    } finally {
        Pop-Location
        foreach ($k in $environment.Keys) { Remove-Item -Path "Env:$k" -ErrorAction SilentlyContinue }
    }
}

function Invoke-EqCli([string]$command, [string]$db) {
    $env:ConnectionStrings__EqMaintenance = Connection $db
    try {
        & dotnet run --project $cliProject --no-launch-profile -- $command
        if ($LASTEXITCODE -ne 0) { throw "AdminCli $command failed ($LASTEXITCODE)." }
    } finally { Remove-Item Env:\ConnectionStrings__EqMaintenance -ErrorAction SilentlyContinue }
}

switch ($Action) {
    'Start' {
        if (Test-Path $stateFile) { throw 'A P05 run is recorded already; run Stop first.' }
        New-Item -ItemType Directory -Force -Path $runtime, $logDir, (Join-Path $runtime 'storage') | Out-Null
        $run = (Get-Date).ToUniversalTime().ToString('yyyyMMddHHmm')
        $identityDb = "EqMaintenanceDisposable_Identity_$run"
        $eqDb = "EqMaintenanceDisposable_P05_$run"
        $secrets = [ordered]@{
            provisioningCredential = -join ((New-Secret 32) | ForEach-Object { $_.ToString('x2') })
            refreshTokenPepper = [Convert]::ToBase64String((New-Secret 32))
            adminUserName = 'p05-portal-admin'
            adminPassword = New-Password
            users = [ordered]@{}
        }
        # eq-first-login-demo keeps its temporary password after walkthrough.mjs: browser-walkthrough.mjs B0 changes it through
        # the real Portal pages (first-login journey with an EQ deep link, R03 F6).
        foreach ($u in 'eq-admin-demo', 'eq-team-demo', 'eq-mgmt-demo', 'fac-team-demo', 'eq-fac-team-demo', 'no-eq-demo', 'eq-first-login-demo') {
            $secrets.users[$u] = [ordered]@{ temporary = New-Password; final = New-Password }
        }
        $secrets | ConvertTo-Json -Depth 5 | Set-Content -Path $secretsFile -Encoding UTF8
        $state = [ordered]@{ run = $run; identityDb = $identityDb; eqDb = $eqDb; processes = @() }
        $state | ConvertTo-Json -Depth 5 | Set-Content -Path $stateFile -Encoding UTF8

        Write-Host "== Disposable EQ database $eqDb"
        Invoke-EqCli 'create-disposable' $eqDb
        Invoke-EqCli 'migrate' $eqDb
        Write-Host "== Disposable Identity database $identityDb"
        Invoke-Bootstrap 'bootstrap' @{ P05_IDENTITY_CONNECTION = (Connection $identityDb); P05_ADMIN_USERNAME = $secrets.adminUserName; P05_ADMIN_PASSWORD = $secrets.adminPassword }

        Write-Host '== Identity (5180)'
        $state.processes += Start-Tracked 'identity' 'dotnet' @('run', '--no-build', '--no-launch-profile', '--project', $identityProject) $PortalRoot $ports.identity @{
            ASPNETCORE_ENVIRONMENT = 'Development'; ASPNETCORE_URLS = "http://127.0.0.1:$($ports.identity)"
            ConnectionStrings__IdentityDb = (Connection $identityDb)
            Identity__Issuer = "http://127.0.0.1:$($ports.portal)/auth"; Identity__PathBase = '/auth'
            Identity__AccessCookieName = 'CictEng.Access.Dev'; Identity__RefreshCookieName = 'CictEng.Refresh.Dev'
            Identity__SigningKeyProvider = 'EphemeralDevelopment'; Identity__AllowEphemeralDevelopmentSigningKey = 'true'
            Identity__AllowInsecureHttpForDevelopment = 'true'; Identity__RefreshTokenPepper = $secrets.refreshTokenPepper
            EqMaintenanceProvisioning__Enabled = 'true'; EqMaintenanceProvisioning__BaseAddress = "http://127.0.0.1:$($ports.eq)/eq-maintenance/"
            EqMaintenanceProvisioning__ServiceCredential = $secrets.provisioningCredential
        }
        $state | ConvertTo-Json -Depth 5 | Set-Content -Path $stateFile -Encoding UTF8

        Write-Host '== EQ host (5310)'
        $state.processes += Start-Tracked 'eq-host' 'dotnet' @('run', '--no-build', '--no-launch-profile', '--project', $apiProject) $root $ports.eq @{
            ASPNETCORE_ENVIRONMENT = 'Development'; ASPNETCORE_URLS = "http://127.0.0.1:$($ports.eq)"
            ConnectionStrings__EqMaintenance = (Connection $eqDb); EqStorage__RootPath = (Join-Path $runtime 'storage')
            EqHost__CanonicalOrigin = "http://127.0.0.1:$($ports.portal)"
            SharedAuth__Issuer = "http://127.0.0.1:$($ports.portal)/auth"; SharedAuth__JwksAddress = "http://127.0.0.1:$($ports.portal)/auth/.well-known/jwks.json"
            SharedAuth__AccessCookieName = 'CictEng.Access.Dev'; SharedAuth__AllowInsecureHttpForDevelopment = 'true'
            EqProvisioning__Enabled = 'true'; EqProvisioning__Credential = $secrets.provisioningCredential
        }
        $state | ConvertTo-Json -Depth 5 | Set-Content -Path $stateFile -Encoding UTF8

        Write-Host '== portal-web (5174)'
        $state.processes += Start-Tracked 'portal-web' 'node' @((Join-Path $portalWeb 'node_modules\vite\bin\vite.js')) $portalWeb $ports.portal @{
            VITE_IDENTITY_PROXY_TARGET = "http://127.0.0.1:$($ports.identity)"
            VITE_EQ_API_PROXY_TARGET = "http://127.0.0.1:$($ports.eq)"
            # Production-like: the EQ host serves its built SPA, exactly as one IIS application under /eq-maintenance.
            VITE_EQ_PROXY_TARGET = "http://127.0.0.1:$($ports.eq)"
        }
        $state | ConvertTo-Json -Depth 5 | Set-Content -Path $stateFile -Encoding UTF8

        Wait-Http "http://127.0.0.1:$($ports.identity)/health" | Out-Null
        Wait-Http "http://127.0.0.1:$($ports.eq)/eq-maintenance/health/live" | Out-Null
        Wait-Http "http://127.0.0.1:$($ports.portal)/login" | Out-Null
        Write-Host "Started run $run. Portal: http://127.0.0.1:$($ports.portal)/  (secrets in tmp\p05-runtime, never printed)"
    }

    'Status' {
        if (-not (Test-Path $stateFile)) { Write-Host 'No P05 run recorded.'; return }
        $state = Get-Content $stateFile -Raw | ConvertFrom-Json
        Write-Host "Run $($state.run): Identity DB $($state.identityDb), EQ DB $($state.eqDb)"
        foreach ($p in @($state.processes)) { Write-Host ("  {0} pid {1} port {2} running={3}" -f $p.name, $p.pid, $p.port, (Test-Ours $p)) }
    }

    'Stop' {
        if (-not (Test-Path $stateFile)) { Write-Host 'No P05 run recorded; nothing to stop.'; return }
        $state = Get-Content $stateFile -Raw | ConvertFrom-Json
        foreach ($p in @($state.processes)) {
            if (Test-Ours $p) { & taskkill /PID $p.pid /T /F | Out-Null; Write-Host ("Stopped {0} (pid {1})" -f $p.name, $p.pid) }
            else { Write-Host ("{0} (pid {1}) is no longer ours or not running; left alone" -f $p.name, $p.pid) }
        }
        Start-Sleep -Seconds 2
        try { Invoke-Bootstrap 'drop' @{ P05_IDENTITY_CONNECTION = (Connection $state.identityDb) } } catch { Write-Warning "Identity database: $($_.Exception.Message)" }
        try { Invoke-EqCli 'drop' $state.eqDb } catch { Write-Warning "EQ database: $($_.Exception.Message)" }
        Remove-Item -LiteralPath $secretsFile, (Join-Path $runtime 'live-tokens.json') -Force -ErrorAction SilentlyContinue
        Remove-Item -LiteralPath $stateFile -Force
        Write-Host 'Stopped; disposable databases dropped (see warnings above if any) and runtime secrets deleted.'
    }
}
