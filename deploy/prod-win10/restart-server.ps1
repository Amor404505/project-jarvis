param(
    [string]$RuntimeRoot = "",
    [string]$RepoRoot = "",
    [switch]$DryRun
)

$ErrorActionPreference = "Stop"
& (Join-Path $PSScriptRoot "stop-server.ps1") -RuntimeRoot $RuntimeRoot
& (Join-Path $PSScriptRoot "start-server.ps1") -RuntimeRoot $RuntimeRoot -RepoRoot $RepoRoot -DryRun:$DryRun
