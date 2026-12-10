param(
    [string]$OutPath = ""
)

$ErrorActionPreference = "Stop"

$rootDir = Split-Path -Parent $PSScriptRoot
$consoleScript = Join-Path $PSScriptRoot "jarvis-console.ps1"
if (-not (Test-Path $consoleScript)) {
    throw "未找到控制台脚本: $consoleScript"
}

if ([string]::IsNullOrWhiteSpace($OutPath)) {
    $desktopDir = [Environment]::GetFolderPath("Desktop")
    if ([string]::IsNullOrWhiteSpace($desktopDir)) {
        throw "无法获取当前用户的桌面目录。"
    }
    $OutPath = Join-Path $desktopDir "JARVIS 开发控制台.lnk"
}

$parentDir = Split-Path -Parent $OutPath
if ($parentDir -and (-not (Test-Path $parentDir))) {
    New-Item -ItemType Directory -Path $parentDir -Force | Out-Null
}

$powershellExe = Join-Path $env:SystemRoot "System32\WindowsPowerShell\v1.0\powershell.exe"
$iconPath = Join-Path $env:SystemRoot "System32\imageres.dll"
$iconLocation = if (Test-Path $iconPath) { "$iconPath,109" } else { "$env:SystemRoot\System32\shell32.dll,21" }

$wsh = New-Object -ComObject WScript.Shell
$shortcut = $wsh.CreateShortcut($OutPath)
$shortcut.TargetPath = $powershellExe
$shortcut.Arguments = "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$consoleScript`""
$shortcut.WorkingDirectory = $rootDir
$shortcut.Description = "Project JARVIS 本地开发控制台（一键启停、状态监控与日志排查）"
$shortcut.IconLocation = $iconLocation
$shortcut.Save()

Write-Host "[OK] 已生成桌面快捷方式: $OutPath"
Write-Host "  TargetPath      : $($shortcut.TargetPath)"
Write-Host "  Arguments       : $($shortcut.Arguments)"
Write-Host "  WorkingDirectory: $($shortcut.WorkingDirectory)"
Write-Host "  IconLocation    : $($shortcut.IconLocation)"
