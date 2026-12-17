param()

function Resolve-JarvisRepoRoot {
    param([string]$HintRoot = "")
    if ($HintRoot -and (Test-Path $HintRoot)) {
        return (Resolve-Path $HintRoot).Path
    }
    if ($env:JARVIS_REPO_ROOT -and (Test-Path $env:JARVIS_REPO_ROOT)) {
        return (Resolve-Path $env:JARVIS_REPO_ROOT).Path
    }
    return (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
}

function Resolve-JarvisRuntimeRoot {
    param([string]$RuntimeRoot = "")
    if ($RuntimeRoot) { return $RuntimeRoot }
    if ($env:JARVIS_RUNTIME_ROOT) { return $env:JARVIS_RUNTIME_ROOT }
    return "D:\jarvis-server-runtime"
}

function Initialize-RuntimeDirs {
    param([Parameter(Mandatory = $true)][string]$RuntimeRoot)
    foreach ($sub in @("run", "logs", "backups", "data\kb", "config")) {
        $p = Join-Path $RuntimeRoot $sub
        if (-not (Test-Path $p)) {
            New-Item -ItemType Directory -Path $p -Force | Out-Null
        }
    }
}

function Read-JarvisDotEnv {
    param([Parameter(Mandatory = $true)][string]$EnvFilePath)
    $map = @{}
    if (-not (Test-Path $EnvFilePath)) { return $map }
    foreach ($line in Get-Content -Path $EnvFilePath -Encoding UTF8) {
        $trimmed = $line.Trim()
        if (-not $trimmed -or $trimmed.StartsWith("#")) { continue }
        $idx = $trimmed.IndexOf("=")
        if ($idx -le 0) { continue }
        $k = $trimmed.Substring(0, $idx).Trim()
        $v = $trimmed.Substring($idx + 1).Trim()
        $map[$k] = $v
    }
    return $map
}

function Write-RuntimeLog {
    param(
        [Parameter(Mandatory = $true)][string]$RuntimeRoot,
        [Parameter(Mandatory = $true)][string]$Message,
        [string]$LogName = "server-ops.log"
    )
    $logDir = Join-Path $RuntimeRoot "logs"
    if (-not (Test-Path $logDir)) { New-Item -ItemType Directory -Path $logDir -Force | Out-Null }
    $logPath = Join-Path $logDir $LogName
    # Rotate at 10 MB, keeping up to 5 historical archives
    if ((Test-Path $logPath) -and ((Get-Item $logPath).Length -gt 10MB)) {
        for ($i = 4; $i -ge 1; $i--) {
            $src = "$logPath.$i"
            $dst = "$logPath." + ($i + 1)
            if (Test-Path $src) { Move-Item -Path $src -Destination $dst -Force }
        }
        Move-Item -Path $logPath -Destination "$logPath.1" -Force
    }
    $stamp = (Get-Date).ToString("yyyy-MM-ddTHH:mm:ssK")
    Add-Content -Path $logPath -Value "$stamp $Message" -Encoding UTF8
}

function Test-PortOpen {
    param([int]$Port)
    try {
        $conn = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
        return $null -ne $conn
    } catch {
        return $false
    }
}

function Test-HttpHealth {
    param(
        [Parameter(Mandatory = $true)][string]$Url,
        [int]$TimeoutSec = 3
    )
    try {
        $resp = Invoke-WebRequest -Uri $Url -UseBasicParsing -TimeoutSec $TimeoutSec -ErrorAction Stop
        return ($resp.StatusCode -ge 200 -and $resp.StatusCode -lt 300)
    } catch {
        return $false
    }
}

function Find-MySqlClientTool {
    param([Parameter(Mandatory = $true)][string]$ToolName)
    $cmd = Get-Command $ToolName -ErrorAction SilentlyContinue
    if ($cmd) { return $cmd.Source }
    $fallback = Join-Path "D:\dev-tools\mysql\bin" "$ToolName.exe"
    if (Test-Path $fallback) { return $fallback }
    throw "Required MySQL client binary not found: $ToolName"
}
