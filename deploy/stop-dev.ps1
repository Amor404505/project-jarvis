$root = Split-Path -Parent $PSScriptRoot
$pidFile = Join-Path $root "logs\dev-pids.json"

if (Test-Path $pidFile) {
  $pids = Get-Content $pidFile -Raw | ConvertFrom-Json
  foreach ($prop in $pids.PSObject.Properties) {
    $procId = [int]$prop.Value
    try {
      cmd /c "taskkill /PID $procId /T /F >nul 2>&1"
      Write-Host "Stopped $($prop.Name) (PID $procId)"
    } catch {}
  }
  Remove-Item $pidFile -Force
} else {
  Write-Host "未找到 logs\dev-pids.json，无运行记录。"
}
