$ErrorActionPreference = 'Stop'
$reviewRoot = 'F:\CODEX\EQ_MAINTENANCE'
$reviewEvidence = Join-Path $reviewRoot 'docs\evidence\R04\repeat-20261123-61sol-093839'
$reviewSummary = Get-Content -Raw (Join-Path $reviewEvidence 'review-summary.json') | ConvertFrom-Json
$reviewHistory = Get-Content -Raw (Join-Path $reviewEvidence 'history-race\result.json') | ConvertFrom-Json
$reviewStores = @()
$reviewPrefixes = @{
 'fac-repairs'='eq-repeat-r04-fac-storage-'; 'guard-repairs'='eq-repeat-r04-guard-storage-';
 'admin'='p06-walk-storage-'; 'eq-work'='p07-walk-storage-'; 'manual-status'='p07b-walk-storage-';
 'files-history'='eq-p08-walk-storage-'; 'fac'='eq-p08b-walk-storage-';
 'dashboards'='eq-p09-walk-storage-'; 'qc-viewer'='eq-p10-walk-storage-'; 'history-race'='eq-repeat-r04-history-storage-'
}
$reviewResources = @($reviewSummary.runs | ForEach-Object { [pscustomobject]@{ name=$_.name; summary=$_.summary } })
$reviewResources += [pscustomobject]@{ name='history-race'; summary=$reviewHistory.summary }
foreach ($reviewResource in $reviewResources) {
 $reviewDatabase = [string]$reviewResource.summary.database
 if ($reviewDatabase -notmatch '^EqMaintenanceDisposable_[A-Za-z0-9_]+_(\d{14})$') { throw 'Unexpected run-owned database name' }
 $reviewStamp = $Matches[1]
 $reviewBase = if ($reviewResource.name -in 'admin','eq-work','manual-status') { Join-Path $reviewRoot 'tmp' } else { $env:TEMP }
 $reviewStore = Join-Path $reviewBase ($reviewPrefixes[$reviewResource.name] + $reviewStamp)
 $reviewStores += [pscustomobject]@{ run=$reviewResource.name; database=$reviewDatabase; driverDropped=$reviewResource.summary.dropped; driverStorageRemoved=$reviewResource.summary.storageRemoved; storagePath=$reviewStore; storageExists=(Test-Path -LiteralPath $reviewStore) }
}
$reviewProfilePaths = @()
foreach ($reviewProcessFile in 'owned-browser-processes.json','history-browser-processes.json') {
 if (-not (Test-Path -LiteralPath (Join-Path $reviewEvidence $reviewProcessFile))) { continue }
 $reviewRaw = Get-Content -Raw (Join-Path $reviewEvidence $reviewProcessFile)
 if (-not [string]::IsNullOrWhiteSpace($reviewRaw)) {
  foreach ($reviewProcess in @($reviewRaw | ConvertFrom-Json)) {
   if ($reviewProcess.CommandLine -match '--user-data-dir=(?:"([^"]+)"|([^\s]+))') {
    $reviewProfilePaths += $(if($Matches[1]){$Matches[1]}else{$Matches[2]})
   }
  }
 }
}
$reviewProfiles = @($reviewProfilePaths | Sort-Object -Unique | ForEach-Object { [pscustomobject]@{path=$_;exists=(Test-Path -LiteralPath $_)} })
$reviewRecentProfiles = @(Get-ChildItem -LiteralPath $env:TEMP -Directory -Filter 'eq-p03-chrome-*' | Where-Object CreationTimeUtc -ge ([DateTime]'2026-11-23T04:08:39Z') | Select-Object FullName,CreationTimeUtc)
$reviewPorts = @(5386,5387,9346,5396,5397,9356,5406,5407,9366,5416,5417,9376,9377,9378,5426,5427,9386,5430,5431,9390,5428,5429,9388)
$reviewListeners = @(Get-NetTCPConnection -State Listen | Where-Object LocalPort -in $reviewPorts | Select-Object LocalAddress,LocalPort,OwningProcess)
$reviewPrototype = @(Get-NetTCPConnection -State Listen | Where-Object LocalPort -eq 5312 | Select-Object LocalAddress,LocalPort,OwningProcess)
$reviewProcesses = @(Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -and ($_.CommandLine -match 'Cict\.EqMaintenance\.Api\.dll' -or $_.CommandLine -match '--remote-debugging-port=(9346|9356|9366|9376|9377|9378|9386|9388|9390)(?:\s|$)') } | Select-Object ProcessId,CreationDate,Name)
$reviewCount = & sqlcmd -S '(localdb)\MSSQLLocalDB' -E -d master -h -1 -W -Q "SET NOCOUNT ON; SELECT COUNT(*) FROM sys.databases WHERE name LIKE N'EqMaintenanceDisposable[_]%'"
if ($LASTEXITCODE -ne 0) { throw 'LocalDB cleanup count query failed' }
$reviewDisposableCount = [int](($reviewCount | Where-Object { $_ -match '^\s*\d+\s*$' }) -join '')
$reviewHead = (& git -C $reviewRoot rev-parse HEAD).Trim()
$reviewDiff = @(& git -C $reviewRoot diff --name-only HEAD)
$reviewStatus = @(& git -C $reviewRoot status --short)
$reviewResult = [ordered]@{
 checkedUtc=[DateTime]::UtcNow.ToString('o'); candidate=$reviewHead;
 resources=$reviewStores; knownBrowserProfiles=$reviewProfiles; recentHarnessBrowserProfiles=$reviewRecentProfiles;
 remainingTaskListeners=$reviewListeners; remainingHostOrBrowserProcesses=$reviewProcesses;
 allLocalDisposableDatabaseCount=$reviewDisposableCount;
 prototype5312Listeners=$reviewPrototype; prototype5312InitiallyHadNoListener=$true;
 trackedDiff=$reviewDiff; finalGitStatus=$reviewStatus;
 cleanupAction='Read-only confirmation after each driver cleaned only its own database, store and processes. No extra resource was deleted by this check.'
}
$reviewResult | ConvertTo-Json -Depth 8 | Set-Content (Join-Path $reviewEvidence 'cleanup.json')
if ($reviewListeners.Count -or $reviewProcesses.Count -or @($reviewStores | Where-Object storageExists).Count -or @($reviewProfiles | Where-Object exists).Count -or $reviewRecentProfiles.Count -or $reviewDisposableCount -ne 0 -or $reviewDiff.Count -or $reviewHead -ne '4abd4cf37846fbf8302758b232022ea55431dbd2') { throw 'A final cleanup or candidate-integrity check needs inspection' }
Write-Output 'Cleanup verified: no disposable databases, run stores, known browser profiles, task listeners or host/browser processes; tracked source unchanged.'
