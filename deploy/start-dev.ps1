$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$logDir = Join-Path $root "logs"
New-Item -ItemType Directory -Force -Path $logDir | Out-Null

# Ensure machine-level JAVA_HOME/MAVEN_HOME/PATH are visible in this process
if (-not $env:JAVA_HOME) {
  $env:JAVA_HOME = [Environment]::GetEnvironmentVariable("JAVA_HOME", "Machine")
}
if (-not $env:MAVEN_HOME) {
  $env:MAVEN_HOME = [Environment]::GetEnvironmentVariable("MAVEN_HOME", "Machine")
}
$env:Path = [Environment]::GetEnvironmentVariable("Path", "Machine") + ";" + [Environment]::GetEnvironmentVariable("Path", "User")

# Load root .env into current session
$envFile = Join-Path $root ".env"
if (Test-Path $envFile) {
  Get-Content $envFile | ForEach-Object {
    $line = $_.Trim()
    if ($line -and -not $line.StartsWith("#") -and $line.Contains("=")) {
      $idx = $line.IndexOf("=")
      $k = $line.Substring(0, $idx).Trim()
      $v = $line.Substring($idx + 1).Trim()
      [Environment]::SetEnvironmentVariable($k, $v, "Process")
    }
  }
}

Write-Host "[1/4] 检查 MySQL84 服务..." -ForegroundColor Cyan
$mysqlSvc = Get-Service -Name "MySQL84" -ErrorAction SilentlyContinue
if ($mysqlSvc -and $mysqlSvc.Status -ne "Running") {
  Start-Service -Name "MySQL84"
}

Write-Host "[2/4] 启动 Python FastAPI AI 服务 (8001)..." -ForegroundColor Cyan
$aiProc = Start-Process -FilePath (Join-Path $root "ai-service\.venv\Scripts\python.exe") `
  -ArgumentList "-m", "uvicorn", "app.main:app", "--host", "127.0.0.1", "--port", "8001" `
  -WorkingDirectory (Join-Path $root "ai-service") `
  -RedirectStandardOutput (Join-Path $logDir "ai-service.out.log") `
  -RedirectStandardError (Join-Path $logDir "ai-service.err.log") `
  -PassThru

Write-Host "[3/4] 启动 Java Spring Boot 主后端 (8080)..." -ForegroundColor Cyan
$mvnCmd = "D:\dev-tools\maven\bin\mvn.cmd"
$srvProc = Start-Process -FilePath "cmd.exe" `
  -ArgumentList "/c", "`"$mvnCmd`" spring-boot:run" `
  -WorkingDirectory (Join-Path $root "server") `
  -RedirectStandardOutput (Join-Path $logDir "server.out.log") `
  -RedirectStandardError (Join-Path $logDir "server.err.log") `
  -PassThru

Write-Host "[4/4] 启动 React Web 前端 (5173)..." -ForegroundColor Cyan
$webProc = Start-Process -FilePath "cmd.exe" `
  -ArgumentList "/c", "npm run dev -- --host 127.0.0.1 --port 5173" `
  -WorkingDirectory (Join-Path $root "web") `
  -RedirectStandardOutput (Join-Path $logDir "web.out.log") `
  -RedirectStandardError (Join-Path $logDir "web.err.log") `
  -PassThru

$pids = @{
  ai = $aiProc.Id
  server = $srvProc.Id
  web = $webProc.Id
} | ConvertTo-Json
Set-Content -Path (Join-Path $logDir "dev-pids.json") -Value $pids -Encoding UTF8

Write-Host "所有服务已启动：" -ForegroundColor Green
Write-Host "  - Web 控制台: http://127.0.0.1:5173"
Write-Host "  - Spring Boot API: http://127.0.0.1:8080/api/health"
Write-Host "  - FastAPI AI 服务: http://127.0.0.1:8001/health"
Write-Host "运行 .\deploy\stop-dev.ps1 可一键停止上述开发进程。"
