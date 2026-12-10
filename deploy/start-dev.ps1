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

Write-Host "[2/4] 检查运行时环境与依赖..." -ForegroundColor Cyan
$pythonExe = Join-Path $root "ai-service\.venv\Scripts\python.exe"
if (-not (Test-Path $pythonExe)) {
  throw "未找到 Python 虚拟环境：$pythonExe。请先按 README.md 执行 python -m venv ai-service\.venv 并安装 requirements.txt。"
}
$webNodeModules = Join-Path $root "web\node_modules"
if (-not (Test-Path $webNodeModules)) {
  throw "未找到前端依赖目录：$webNodeModules。请先按 README.md 在 web/ 目录执行 npm install。"
}
$npmCmdObj = Get-Command npm.cmd -ErrorAction SilentlyContinue
if (-not $npmCmdObj) {
  $npmCmdObj = Get-Command npm -ErrorAction SilentlyContinue
}
if (-not $npmCmdObj) {
  throw "未找到 npm 命令，请确认已安装 Node.js 并配置到 PATH。"
}

# Resolve Maven dynamically (PATH -> MAVEN_HOME -> mvnw -> legacy local fallback)
$mvnCmd = $null
$mvnPathCmd = Get-Command mvn.cmd -ErrorAction SilentlyContinue
if (-not $mvnPathCmd) {
  $mvnPathCmd = Get-Command mvn -ErrorAction SilentlyContinue
}
if ($mvnPathCmd) {
  $mvnCmd = $mvnPathCmd.Source
} elseif ($env:MAVEN_HOME -and (Test-Path (Join-Path $env:MAVEN_HOME "bin\mvn.cmd"))) {
  $mvnCmd = Join-Path $env:MAVEN_HOME "bin\mvn.cmd"
} elseif (Test-Path (Join-Path $root "server\mvnw.cmd")) {
  $mvnCmd = Join-Path $root "server\mvnw.cmd"
} elseif (Test-Path "D:\dev-tools\maven\bin\mvn.cmd") {
  $mvnCmd = "D:\dev-tools\maven\bin\mvn.cmd"
} else {
  throw "未找到 Maven（已检查 PATH、MAVEN_HOME 与 server\mvnw.cmd）。请先安装 Maven 并将其 bin 目录加入 PATH 或配置 MAVEN_HOME。"
}

Write-Host "[2/4] 启动 Python FastAPI AI 服务 (8001)..." -ForegroundColor Cyan
$aiProc = Start-Process -FilePath $pythonExe `
  -ArgumentList "-m", "uvicorn", "app.main:app", "--host", "127.0.0.1", "--port", "8001" `
  -WorkingDirectory (Join-Path $root "ai-service") `
  -RedirectStandardOutput (Join-Path $logDir "ai-service.out.log") `
  -RedirectStandardError (Join-Path $logDir "ai-service.err.log") `
  -PassThru

Write-Host "[3/4] 启动 Java Spring Boot 主后端 (8080，Maven: $mvnCmd)..." -ForegroundColor Cyan
$srvProc = Start-Process -FilePath "cmd.exe" `
  -ArgumentList "/c", "`"$mvnCmd`" spring-boot:run" `
  -WorkingDirectory (Join-Path $root "server") `
  -RedirectStandardOutput (Join-Path $logDir "server.out.log") `
  -RedirectStandardError (Join-Path $logDir "server.err.log") `
  -PassThru

Write-Host "[4/4] 启动 React Web 前端 (5173)..." -ForegroundColor Cyan
$webProc = Start-Process -FilePath "cmd.exe" `
  -ArgumentList "/c", "`"$($npmCmdObj.Source)`" run dev -- --host 127.0.0.1 --port 5173" `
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
