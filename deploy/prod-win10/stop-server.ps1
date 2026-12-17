param(
    [string]$RuntimeRoot = ""
)

$ErrorActionPreference = "Stop"
. (Join-Path $PSScriptRoot "common.ps1")

$resolvedRuntime = Resolve-JarvisRuntimeRoot -RuntimeRoot $RuntimeRoot
$runDir = Join-Path $resolvedRuntime "run"

foreach ($name in @("server.pid", "ai-service.pid", "web.pid", "watchdog.pid")) {
    $pidFile = Join-Path $runDir $name
    if (Test-Path $pidFile) {
        $rawPid = (Get-Content $pidFile -ErrorAction SilentlyContinue | Select-Object -First 1)
        if ($rawPid -match "^\d+$") {
            Stop-Process -Id ([int]$rawPid) -Force -ErrorAction SilentlyContinue
            Write-RuntimeLog -RuntimeRoot $resolvedRuntime -Message "[stop-server] Stopped $name PID=$rawPid"
        }
        Remove-Item $pidFile -Force -ErrorAction SilentlyContinue
    }
}

Write-Output "Project JARVIS runtime stopped cleanly (MySQL84 untouched)."
