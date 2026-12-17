param(
    [string]$RuntimeRoot = "",
    [string]$RepoRoot = "",
    [switch]$Once,
    [switch]$AutoRecover,
    [int]$IntervalSeconds = 30
)

$ErrorActionPreference = "Stop"
. (Join-Path $PSScriptRoot "common.ps1")

$resolvedRepo = Resolve-JarvisRepoRoot -HintRoot $RepoRoot
$resolvedRuntime = Resolve-JarvisRuntimeRoot -RuntimeRoot $RuntimeRoot
Initialize-RuntimeDirs -RuntimeRoot $resolvedRuntime

do {
    $aiOk = Test-HttpHealth -Url "http://127.0.0.1:8001/health"
    $srvOk = Test-HttpHealth -Url "http://127.0.0.1:8080/api/health"
    if ($aiOk -and $srvOk) {
        Write-RuntimeLog -RuntimeRoot $resolvedRuntime -Message "[watchdog] HEALTHY (8001=OK, 8080=OK)" -LogName "watchdog.log"
        Write-Output "[watchdog] HEALTHY (8001=$aiOk, 8080=$srvOk)"
    } else {
        Write-RuntimeLog -RuntimeRoot $resolvedRuntime -Message "[watchdog] DEGRADED (8001=$aiOk, 8080=$srvOk)" -LogName "watchdog.log"
        Write-Output "[watchdog] DEGRADED (8001=$aiOk, 8080=$srvOk)"
        if (-not $Once -or $AutoRecover) {
            & (Join-Path $PSScriptRoot "start-server.ps1") -RuntimeRoot $resolvedRuntime -RepoRoot $resolvedRepo
        }
    }
    if (-not $Once) {
        Start-Sleep -Seconds $IntervalSeconds
    }
} while (-not $Once)
