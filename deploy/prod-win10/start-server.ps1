param(
    [string]$RuntimeRoot = "",
    [string]$RepoRoot = "",
    [switch]$DryRun,
    [int]$WaitSeconds = 60
)

$ErrorActionPreference = "Stop"
. (Join-Path $PSScriptRoot "common.ps1")

$resolvedRepo = Resolve-JarvisRepoRoot -HintRoot $RepoRoot
$resolvedRuntime = Resolve-JarvisRuntimeRoot -RuntimeRoot $RuntimeRoot
Initialize-RuntimeDirs -RuntimeRoot $resolvedRuntime

$pythonExe = Join-Path $resolvedRepo "ai-service\.venv\Scripts\python.exe"
if (-not (Test-Path $pythonExe)) { $pythonExe = "python" }
$mvnCmd = "D:\dev-tools\maven\bin\mvn.cmd"
if (-not (Test-Path $mvnCmd)) { $mvnCmd = "mvn.cmd" }
$serverJar = Get-ChildItem (Join-Path $resolvedRepo "server\target") -Filter "*.jar" -ErrorAction SilentlyContinue |
    Where-Object { $_.Name -notmatch "original|sources|javadoc" } |
    Select-Object -First 1

if ($DryRun) {
    Write-Output "[DRYRUN] RepoRoot=$resolvedRepo RuntimeRoot=$resolvedRuntime Python=$pythonExe ServerJar=$($serverJar.FullName)"
    Write-RuntimeLog -RuntimeRoot $resolvedRuntime -Message "[start-server] DryRun validated"
    exit 0
}

$svc = Get-Service -Name "MySQL84" -ErrorAction SilentlyContinue
if ($svc -and $svc.Status -ne "Running") {
    Start-Service -Name "MySQL84"
}

$runDir = Join-Path $resolvedRuntime "run"
$logDir = Join-Path $resolvedRuntime "logs"

if (-not (Test-PortOpen -Port 8001)) {
    $aiProc = Start-Process -FilePath $pythonExe `
        -ArgumentList "-m", "uvicorn", "app.main:app", "--host", "127.0.0.1", "--port", "8001" `
        -WorkingDirectory (Join-Path $resolvedRepo "ai-service") `
        -RedirectStandardOutput (Join-Path $logDir "ai-service.out.log") `
        -RedirectStandardError (Join-Path $logDir "ai-service.err.log") `
        -WindowStyle Hidden -PassThru
    Set-Content -Path (Join-Path $runDir "ai-service.pid") -Value $aiProc.Id
    Write-RuntimeLog -RuntimeRoot $resolvedRuntime -Message "[start-server] Started ai-service PID=$($aiProc.Id)"
}

if (-not (Test-PortOpen -Port 8080)) {
    if ($serverJar) {
        $srvProc = Start-Process -FilePath "java" `
            -ArgumentList "-jar", $serverJar.FullName `
            -WorkingDirectory (Join-Path $resolvedRepo "server") `
            -RedirectStandardOutput (Join-Path $logDir "server.out.log") `
            -RedirectStandardError (Join-Path $logDir "server.err.log") `
            -WindowStyle Hidden -PassThru
    } else {
        $srvProc = Start-Process -FilePath $mvnCmd `
            -ArgumentList "spring-boot:run" `
            -WorkingDirectory (Join-Path $resolvedRepo "server") `
            -RedirectStandardOutput (Join-Path $logDir "server.out.log") `
            -RedirectStandardError (Join-Path $logDir "server.err.log") `
            -WindowStyle Hidden -PassThru
    }
    Set-Content -Path (Join-Path $runDir "server.pid") -Value $srvProc.Id
    Write-RuntimeLog -RuntimeRoot $resolvedRuntime -Message "[start-server] Started server PID=$($srvProc.Id)"
}

$deadline = (Get-Date).AddSeconds($WaitSeconds)
while ((Get-Date) -lt $deadline) {
    if ((Test-HttpHealth -Url "http://127.0.0.1:8001/health") -and (Test-HttpHealth -Url "http://127.0.0.1:8080/api/health")) {
        Write-Output "Project JARVIS production services READY at RuntimeRoot=$resolvedRuntime"
        exit 0
    }
    Start-Sleep -Seconds 2
}

throw "JARVIS backend/ai-service did not become healthy within ${WaitSeconds}s"
