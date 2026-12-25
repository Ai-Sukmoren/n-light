# Registers the "N-light SQLite Daily Backup" task in Windows Task Scheduler (runs every day at 01:00, PC local time).
# Run from PowerShell as the Windows user that runs the POS:
#   powershell -ExecutionPolicy Bypass -File scripts\backup\install-windows-task.ps1
# Optional: -RetentionDays 30  -BackupDir "D:\nlight-backups"  -At "01:00"
param(
  [int]$RetentionDays = 30,
  [string]$BackupDir = "",
  [string]$At = "01:00"
)
$ErrorActionPreference = "Stop"
$RepoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
$TaskName = "N-light SQLite Daily Backup"
if ($RetentionDays -lt 1) { throw "RetentionDays must be 1 or more." }

$node = (Get-Command node.exe -ErrorAction SilentlyContinue).Source
if (-not $node) { throw "node.exe not found on PATH. Install Node.js 24+ first." }
$major = [int]((& $node --version).TrimStart("v").Split(".")[0])
if ($major -lt 24) { throw "Node.js 24+ is required (found $(& $node --version))." }

$logDir = if ($BackupDir) { $BackupDir } else { Join-Path $RepoRoot "data\backups" }
New-Item -ItemType Directory -Force -Path $logDir | Out-Null
$log = Join-Path $logDir "daily-backup.log"

$envPrefix = "set BACKUP_RETENTION_DAYS=$RetentionDays&& "
if ($BackupDir) { $envPrefix += "set `"NLIGHT_BACKUP_DIR=$BackupDir`"&& " }
# cmd runs the backup and appends its output to the log; the exit code is passed back to Task Scheduler.
$cmdLine = "/d /s /c `"$envPrefix`"$node`" --disable-warning=ExperimentalWarning packages\db\scripts\daily-backup.ts >> `"$log`" 2>&1`""

$action = New-ScheduledTaskAction -Execute "$env:ComSpec" -Argument $cmdLine -WorkingDirectory $RepoRoot
$trigger = New-ScheduledTaskTrigger -Daily -At $At
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Hours 1)

try {
  # S4U: runs even when the user is not signed in, without storing a password.
  $principal = New-ScheduledTaskPrincipal -UserId "$env:USERDOMAIN\$env:USERNAME" -LogonType S4U -RunLevel Limited
  Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $trigger -Settings $settings -Principal $principal -Force | Out-Null
} catch {
  Write-Warning "Could not register a run-whether-logged-on-or-not task ($($_.Exception.Message)). Falling back to a task that runs while this user is signed in."
  Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $trigger -Settings $settings -Force | Out-Null
}
Write-Host "Registered '$TaskName' daily at $At (retention $RetentionDays days). Log: $log"
Write-Host "Test now:  Start-ScheduledTask -TaskName '$TaskName'   then read the log and:  Get-ScheduledTaskInfo -TaskName '$TaskName'"
