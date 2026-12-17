param(
    [string]$RuntimeRoot = "",
    [string]$RepoRoot = "",
    [string]$BackupRoot = "",
    [string]$Database = "",
    [int]$RetentionDays = 14
)

$ErrorActionPreference = "Stop"
. (Join-Path $PSScriptRoot "common.ps1")

$resolvedRepo = Resolve-JarvisRepoRoot -HintRoot $RepoRoot
$resolvedRuntime = Resolve-JarvisRuntimeRoot -RuntimeRoot $RuntimeRoot
Initialize-RuntimeDirs -RuntimeRoot $resolvedRuntime

$targetBackupRoot = if ($BackupRoot) { $BackupRoot } else { Join-Path $resolvedRuntime "backups" }
if (-not (Test-Path $targetBackupRoot)) { New-Item -ItemType Directory -Path $targetBackupRoot -Force | Out-Null }

$envMap = Read-JarvisDotEnv -EnvFilePath (Join-Path $resolvedRepo ".env")
$dbHost = if ($envMap["MYSQL_HOST"]) { $envMap["MYSQL_HOST"] } else { "127.0.0.1" }
$dbPort = if ($envMap["MYSQL_PORT"]) { $envMap["MYSQL_PORT"] } else { "3306" }
$dbUser = if ($envMap["MYSQL_USER"]) { $envMap["MYSQL_USER"] } else { "root" }
$dbName = if ($Database) { $Database } elseif ($envMap["MYSQL_DB"]) { $envMap["MYSQL_DB"] } else { "jarvis" }
$dbPass = if ($null -ne $envMap["MYSQL_PASSWORD"]) { $envMap["MYSQL_PASSWORD"] } else { "" }

$mysqldump = Find-MySqlClientTool -ToolName "mysqldump"
$stamp = (Get-Date).ToString("yyyyMMdd-HHmmss")
$bundleDir = Join-Path $targetBackupRoot "jarvis-backup-$stamp"
New-Item -ItemType Directory -Path $bundleDir -Force | Out-Null

$sqlFile = Join-Path $bundleDir "db-dump.sql"
$kbTarget = Join-Path $bundleDir "files\kb"
New-Item -ItemType Directory -Path $kbTarget -Force | Out-Null

try {
    if ($dbPass) { $env:MYSQL_PWD = $dbPass } else { Remove-Item Env:MYSQL_PWD -ErrorAction SilentlyContinue }
    $dumpArgs = @(
        "--host=$dbHost",
        "--port=$dbPort",
        "--user=$dbUser",
        "--single-transaction",
        "--routines",
        "--triggers",
        "--default-character-set=utf8mb4",
        "--result-file=$sqlFile",
        $dbName
    )
    & $mysqldump @dumpArgs
    if ($LASTEXITCODE -ne 0) {
        throw "mysqldump failed with exit code $LASTEXITCODE"
    }
} finally {
    Remove-Item Env:MYSQL_PWD -ErrorAction SilentlyContinue
}

# Copy KB files without copying secrets (.env, *.key, *.pem)
$kbSourceCandidates = @(
    (Join-Path $resolvedRuntime "data\kb"),
    (Join-Path $resolvedRepo "server\data\kb")
)
foreach ($src in $kbSourceCandidates) {
    if (Test-Path $src) {
        Copy-Item -Path (Join-Path $src "*") -Destination $kbTarget -Exclude @(".env*", "*.key", "*.pem") -Recurse -Force -ErrorAction SilentlyContinue
    }
}

# Sanitized configuration metadata snapshot (keys only, zero secret values)
$sanitizedEnvKeys = @($envMap.Keys | Sort-Object)
$manifest = [ordered]@{
    createdAt = (Get-Date).ToString("yyyy-MM-ddTHH:mm:ssK")
    database = $dbName
    host = $dbHost
    port = $dbPort
    runtimeRoot = $resolvedRuntime
    includesSecrets = $false
    configuredEnvKeys = $sanitizedEnvKeys
}
$manifestPath = Join-Path $bundleDir "backup-manifest.json"
$manifest | ConvertTo-Json -Depth 4 | Set-Content -Path $manifestPath -Encoding UTF8

# Generate SHA-256 checksums for every artifact inside the backup bundle
$checksumLines = New-Object System.Collections.Generic.List[string]
Get-ChildItem -Path $bundleDir -File -Recurse | Where-Object { $_.Name -ne "SHA256SUMS.txt" } | Sort-Object FullName | ForEach-Object {
    $hash = (Get-FileHash -Path $_.FullName -Algorithm SHA256).Hash.ToLowerInvariant()
    $rel = $_.FullName.Substring($bundleDir.Length + 1).Replace("\", "/")
    $checksumLines.Add("$hash  $rel")
}
$checksumPath = Join-Path $bundleDir "SHA256SUMS.txt"
Set-Content -Path $checksumPath -Value $checksumLines -Encoding UTF8

# Enforce retention policy
if ($RetentionDays -gt 0) {
    $cutoff = (Get-Date).AddDays(-$RetentionDays)
    Get-ChildItem -Path $targetBackupRoot -Directory -Filter "jarvis-backup-*" | Where-Object { $_.LastWriteTime -lt $cutoff } | Remove-Item -Recurse -Force
}

Write-RuntimeLog -RuntimeRoot $resolvedRuntime -Message "[backup] Created bundle $bundleDir (db=$dbName, files=$($checksumLines.Count))"
Write-Output "BACKUP_BUNDLE=$bundleDir"
