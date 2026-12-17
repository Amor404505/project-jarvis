param(
    [string]$RuntimeRoot = "",
    [string]$RepoRoot = "",
    [string]$TaskName = "ProjectJARVIS-HomeServer",
    [switch]$DryRun
)

$ErrorActionPreference = "Stop"
. (Join-Path $PSScriptRoot "common.ps1")

$resolvedRepo = Resolve-JarvisRepoRoot -HintRoot $RepoRoot
$resolvedRuntime = Resolve-JarvisRuntimeRoot -RuntimeRoot $RuntimeRoot
Initialize-RuntimeDirs -RuntimeRoot $resolvedRuntime

$startScript = Join-Path $PSScriptRoot "start-server.ps1"
$watchdogScript = Join-Path $PSScriptRoot "watchdog.ps1"

if ($DryRun) {
    Write-Output "[DRYRUN] Would register Windows Scheduled Task '$TaskName' -> start '$startScript' + watchdog '$watchdogScript' for RuntimeRoot='$resolvedRuntime'"
    exit 0
}

$action = New-ScheduledTaskAction -Execute "powershell.exe" -Argument "-NoProfile -ExecutionPolicy Bypass -File `"$startScript`" -RuntimeRoot `"$resolvedRuntime`" -RepoRoot `"$resolvedRepo`""
$trigger = New-ScheduledTaskTrigger -AtStartup
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 1)
Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $trigger -Settings $settings -Force | Out-Null

$wdAction = New-ScheduledTaskAction -Execute "powershell.exe" -Argument "-NoProfile -ExecutionPolicy Bypass -File `"$watchdogScript`" -RuntimeRoot `"$resolvedRuntime`" -RepoRoot `"$resolvedRepo`" -Once -AutoRecover"
$wdTrigger = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(1) -RepetitionInterval (New-TimeSpan -Minutes 5) -RepetitionDuration ([TimeSpan]::MaxValue)
Register-ScheduledTask -TaskName "${TaskName}-Watchdog" -Action $wdAction -Trigger $wdTrigger -Settings $settings -Force | Out-Null

Write-Output "Registered auto-start tasks: $TaskName, ${TaskName}-Watchdog"
