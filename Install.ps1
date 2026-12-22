# Installs the MSX dashboard extension files for the current user and a daily task that keeps them up to date. No administrator rights needed.
param(
    [switch]$Uninstall,
    [string]$Folder = (Join-Path $env:USERPROFILE 'MSX-Dashboard-Extension'),
    [string]$TaskName = 'MSX dashboard update'
)
$ErrorActionPreference = 'Stop'
$extension = Join-Path $Folder 'extension'

if ($Uninstall) {
    Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue | Unregister-ScheduledTask -Confirm:$false
    foreach ($item in $extension, (Join-Path $Folder 'Update.ps1'), (Join-Path $Folder 'update.log')) {
        if (Test-Path -LiteralPath $item) { Remove-Item -LiteralPath $item -Recurse -Force }
    }
    if ((Test-Path -LiteralPath $Folder) -and -not (Get-ChildItem -LiteralPath $Folder -Force)) { Remove-Item -LiteralPath $Folder }
    Write-Host 'The files and the update task are removed. Also remove MSX dashboard on the extensions page of each browser.'
    exit 0
}

if ((Test-Path -LiteralPath $Folder) -and (Resolve-Path -LiteralPath $Folder).Path -eq (Resolve-Path -LiteralPath $PSScriptRoot).Path) {
    throw "Extract the ZIP somewhere other than $Folder, then run the installer again."
}
New-Item -ItemType Directory -Path $extension -Force | Out-Null
Copy-Item -Path (Join-Path $PSScriptRoot 'extension\*') -Destination $extension -Force
Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'Update.ps1') -Destination $Folder -Force
Set-Content -LiteralPath (Join-Path $extension 'helper.json') -Value '{"helper":true}' -Encoding ASCII
Get-ChildItem -LiteralPath $Folder -Recurse -File | Unblock-File

$powershell = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
$update = Join-Path $Folder 'Update.ps1'
$automatic = $true
try {
    $action = New-ScheduledTaskAction -Execute $powershell -Argument "-NoProfile -NonInteractive -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$update`""
    $trigger = New-ScheduledTaskTrigger -Daily -At '10:00' -RandomDelay (New-TimeSpan -Hours 1)
    $settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Minutes 10)
    Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $trigger -Settings $settings -Description 'Updates the MSX dashboard browser extension from GitHub.' -Force | Out-Null
}
catch {
    $automatic = $false
    Remove-Item -LiteralPath (Join-Path $extension 'helper.json') -Force
    Write-Warning "Windows did not allow the daily update task: $($_.Exception.Message)"
}

Write-Host 'Checking for the latest version...'
& $powershell -NoProfile -ExecutionPolicy Bypass -File $update
$checked = $LASTEXITCODE -eq 0
try { Set-Clipboard -Value $extension } catch { Write-Verbose 'The clipboard is in use.' }

Write-Host ''
Write-Host "Installed in $Folder" -ForegroundColor Green
if (-not $automatic) { Write-Host 'Updates are not automatic on this PC. The dashboard says when there is a new version.' -ForegroundColor Yellow }
elseif (-not $checked) { Write-Host 'The update check did not work just now. It runs again every day; see update.log in that folder.' -ForegroundColor Yellow }
Write-Host ''
Write-Host 'Finish in each browser you use for MSX (once):'
Write-Host '  1. Open edge://extensions in Edge, or chrome://extensions in Chrome.'
Write-Host '  2. If an older MSX dashboard is listed, remove it. Your account lists are kept.'
Write-Host '  3. Turn on Developer mode, and leave it on.'
Write-Host '  4. Click Load unpacked and choose this folder (it is on your clipboard, so you can paste it):'
Write-Host "     $extension" -ForegroundColor Cyan
Write-Host '  5. Pin MSX dashboard from the puzzle-piece icon in the toolbar, and click it.'
