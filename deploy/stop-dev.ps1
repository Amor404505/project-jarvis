$root = Split-Path -Parent $PSScriptRoot
$pidFile = Join-Path $root "logs\dev-pids.json"

. (Join-Path $PSScriptRoot "console-lib.ps1")

$stoppedCount = 0
if (Test-Path $pidFile) {
    $pids = Get-Content $pidFile -Raw -Encoding UTF8 | ConvertFrom-Json
    foreach ($prop in $pids.PSObject.Properties) {
        $procId = 0
        if ([int]::TryParse([string]$prop.Value, [ref]$procId) -and $procId -gt 0) {
            try {
                if (Test-ProcessAlive -ProcessId $procId) {
                    cmd /c "taskkill /PID $procId /T /F >nul 2>&1"
                    Write-Host "Stopped $($prop.Name) (PID $procId)"
                    $stoppedCount++
                }
            } catch {}
        }
    }
    Remove-Item $pidFile -Force -ErrorAction SilentlyContinue
} else {
    Write-Host "未找到 logs\dev-pids.json，将检查端口上的 JARVIS 归属进程。"
}

# 安全兜底：仅清理仍占着 8001/8080/5173 且确认属于本项目的残余子进程，绝不误杀外部应用或 MySQL
foreach ($port in @(8001, 8080, 5173)) {
    $listenPid = Get-JarvisPortListeningPid -Port $port
    if ($null -ne $listenPid) {
        if (Test-IsJarvisOwnedProcess -ProcessId $listenPid -RootDir $root) {
            cmd /c "taskkill /PID $listenPid /T /F >nul 2>&1"
            Write-Host "Stopped residual JARVIS process on port $port (PID $listenPid)"
            $stoppedCount++
        } else {
            Write-Host "[跳过保护] 端口 $port 上的 PID $listenPid 不属于 Project JARVIS，未触碰。" -ForegroundColor Yellow
        }
    }
}

Write-Host "安全停止完成（共清理 $stoppedCount 个项目进程树，未触碰 MySQL 与外部程序）。"
