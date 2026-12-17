param(
    [string]$TaskName = "ProjectJARVIS-HomeServer",
    [switch]$DryRun
)

$ErrorActionPreference = "Stop"
if ($DryRun) {
    Write-Output "[DRYRUN] Would unregister Scheduled Tasks '$TaskName' and '${TaskName}-Watchdog'"
    exit 0
}
Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue
Unregister-ScheduledTask -TaskName "${TaskName}-Watchdog" -Confirm:$false -ErrorAction SilentlyContinue
Write-Output "Unregistered auto-start tasks for $TaskName"
