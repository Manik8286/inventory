# OrgInventory Windows Agent Installer
# Run as Administrator in PowerShell

#Requires -RunAsAdministrator

$AgentDir    = "C:\ProgramData\OrgInventory"
$AgentScript = "$AgentDir\agent.ps1"
$TaskName    = "OrgInventory Agent"
$LogFile     = "$AgentDir\checkin.log"

Write-Host "Installing OrgInventory Agent..."

# Create directory
New-Item -ItemType Directory -Force -Path $AgentDir | Out-Null

# Copy agent script
Copy-Item -Path "$PSScriptRoot\agent-windows.ps1" -Destination $AgentScript -Force

# Create scheduled task — runs daily at 8 AM as SYSTEM
$Action    = New-ScheduledTaskAction `
    -Execute "PowerShell.exe" `
    -Argument "-NonInteractive -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$AgentScript`" >> `"$LogFile`" 2>&1"
$Trigger   = New-ScheduledTaskTrigger -Daily -At 8am
$Settings  = New-ScheduledTaskSettingsSet -RunOnlyIfNetworkAvailable -StartWhenAvailable
$Principal = New-ScheduledTaskPrincipal -UserId "SYSTEM" -LogonType ServiceAccount -RunLevel Highest

Register-ScheduledTask `
    -TaskName $TaskName `
    -Action $Action `
    -Trigger $Trigger `
    -Settings $Settings `
    -Principal $Principal `
    -Force | Out-Null

# Run immediately
Start-ScheduledTask -TaskName $TaskName

Write-Host ""
Write-Host "OrgInventory Agent installed successfully!"
Write-Host "  Script  : $AgentScript"
Write-Host "  Log     : $LogFile"
Write-Host "  Schedule: Daily at 8:00 AM (also ran now)"
Write-Host ""
Write-Host "To uninstall:"
Write-Host "  Unregister-ScheduledTask -TaskName '$TaskName' -Confirm:`$false"
Write-Host "  Remove-Item -Recurse -Force $AgentDir"
