param(
    [Parameter(Mandatory = $true)][string]$BackupDir,
    [string]$RuntimeRoot = "",
    [string]$RepoRoot = "",
    [Parameter(Mandatory = $true)][string]$TargetDatabase,
    [string]$TargetFilesDir = ""
)

$ErrorActionPreference = "Stop"
. (Join-Path $PSScriptRoot "common.ps1")

if (-not (Test-Path $BackupDir)) {
    throw "Backup directory not found: $BackupDir"
}

$checksumPath = Join-Path $BackupDir "SHA256SUMS.txt"
if (-not (Test-Path $checksumPath)) {
    throw "Integrity file SHA256SUMS.txt missing in $BackupDir"
}

$verifiedCount = 0
foreach ($line in Get-Content -Path $checksumPath -Encoding UTF8) {
    $trimmed = $line.Trim()
    if (-not $trimmed) { continue }
    $parts = $trimmed -split "\s+", 2
    if ($parts.Count -ne 2) { throw "Malformed checksum entry: $trimmed" }
    $expectedHash = $parts[0].ToLowerInvariant()
    $relPath = $parts[1].Replace("/", "\")
    $fullPath = Join-Path $BackupDir $relPath
    if (-not (Test-Path $fullPath)) {
        throw "Backup file missing during verification: $relPath"
    }
    $actualHash = (Get-FileHash -Path $fullPath -Algorithm SHA256).Hash.ToLowerInvariant()
    if ($actualHash -ne $expectedHash) {
        throw "SHA-256 checksum mismatch for $relPath"
    }
    $verifiedCount++
}

$resolvedRepo = Resolve-JarvisRepoRoot -HintRoot $RepoRoot
$resolvedRuntime = Resolve-JarvisRuntimeRoot -RuntimeRoot $RuntimeRoot
$envMap = Read-JarvisDotEnv -EnvFilePath (Join-Path $resolvedRepo ".env")
$dbHost = if ($envMap["MYSQL_HOST"]) { $envMap["MYSQL_HOST"] } else { "127.0.0.1" }
$dbPort = if ($envMap["MYSQL_PORT"]) { $envMap["MYSQL_PORT"] } else { "3306" }
$dbUser = if ($envMap["MYSQL_USER"]) { $envMap["MYSQL_USER"] } else { "root" }
$dbPass = if ($null -ne $envMap["MYSQL_PASSWORD"]) { $envMap["MYSQL_PASSWORD"] } else { "" }

$mysqlExe = Find-MySqlClientTool -ToolName "mysql"
$sqlFile = Join-Path $BackupDir "db-dump.sql"
if (-not (Test-Path $sqlFile)) {
    throw "SQL dump missing: $sqlFile"
}

try {
    if ($dbPass) { $env:MYSQL_PWD = $dbPass } else { Remove-Item Env:MYSQL_PWD -ErrorAction SilentlyContinue }
    $createSql = "CREATE DATABASE IF NOT EXISTS ``$TargetDatabase`` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"
    $createSql | & $mysqlExe --host=$dbHost --port=$dbPort --user=$dbUser
    if ($LASTEXITCODE -ne 0) { throw "Failed creating target database $TargetDatabase" }

    Get-Content -Path $sqlFile -Raw -Encoding UTF8 | & $mysqlExe --host=$dbHost --port=$dbPort --user=$dbUser --database=$TargetDatabase
    if ($LASTEXITCODE -ne 0) { throw "Failed importing SQL dump into $TargetDatabase" }
} finally {
    Remove-Item Env:MYSQL_PWD -ErrorAction SilentlyContinue
}

$kbSource = Join-Path $BackupDir "files\kb"
$kbDest = if ($TargetFilesDir) { $TargetFilesDir } else { Join-Path $resolvedRuntime "data\kb" }
if (-not (Test-Path $kbDest)) { New-Item -ItemType Directory -Path $kbDest -Force | Out-Null }
if (Test-Path $kbSource) {
    Copy-Item -Path (Join-Path $kbSource "*") -Destination $kbDest -Recurse -Force -ErrorAction SilentlyContinue
}

Write-RuntimeLog -RuntimeRoot $resolvedRuntime -Message "[restore] Restored $BackupDir -> db=$TargetDatabase (checksumsVerified=$verifiedCount)"
Write-Output "RESTORE_OK verifiedFiles=$verifiedCount targetDatabase=$TargetDatabase"
