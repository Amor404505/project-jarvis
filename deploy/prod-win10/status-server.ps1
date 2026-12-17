param(
    [string]$RuntimeRoot = "",
    [switch]$Json
)

$ErrorActionPreference = "Stop"
. (Join-Path $PSScriptRoot "common.ps1")

$resolvedRuntime = Resolve-JarvisRuntimeRoot -RuntimeRoot $RuntimeRoot
$mysqlSvc = Get-Service -Name "MySQL84" -ErrorAction SilentlyContinue
$backupRoot = Join-Path $resolvedRuntime "backups"
$latestBackup = $null
if (Test-Path $backupRoot) {
    $latestDir = Get-ChildItem $backupRoot -Directory -ErrorAction SilentlyContinue | Sort-Object Name -Descending | Select-Object -First 1
    if ($latestDir) { $latestBackup = $latestDir.Name }
}

$status = [ordered]@{
    runtimeRoot = $resolvedRuntime
    mysqlService = if ($mysqlSvc) { $mysqlSvc.Status.ToString() } else { "NOT_FOUND" }
    port8001Open = Test-PortOpen -Port 8001
    port8080Open = Test-PortOpen -Port 8080
    port5173Open = Test-PortOpen -Port 5173
    aiHealthOk = Test-HttpHealth -Url "http://127.0.0.1:8001/health"
    serverHealthOk = Test-HttpHealth -Url "http://127.0.0.1:8080/api/health"
    latestBackup = $latestBackup
    checkedAt = (Get-Date).ToString("yyyy-MM-ddTHH:mm:ssK")
}

if ($Json) {
    $status | ConvertTo-Json -Depth 4
} else {
    $status.GetEnumerator() | ForEach-Object { "{0}: {1}" -f $_.Key, $_.Value }
}
