# Tests the published file list and the updater, using a temporary folder (left in place) and a temporary signing key.
$ErrorActionPreference = 'Stop'
$repo = Split-Path $PSScriptRoot -Parent
$work = Join-Path ([IO.Path]::GetTempPath()) ('msx-test-' + [Guid]::NewGuid().ToString('N'))
$powershell = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
$script:failed = 0

function Test-That([string]$Name, [bool]$Ok) {
    Write-Host ('{0}  {1}' -f $(if ($Ok) { 'ok  ' } else { 'FAIL' }), $Name)
    if (-not $Ok) { $script:failed++ }
}
function Set-Version([string]$Path, [string]$Version) {
    [IO.File]::WriteAllText($Path, ([IO.File]::ReadAllText($Path) -replace '"version": "[^"]+"', "`"version`": `"$Version`""))
}
function Get-Version([string]$Dir) { (Get-Content "$Dir\extension\manifest.json" -Raw | ConvertFrom-Json).version }
function New-Installed([string]$Version, [string]$Updater) {
    $dir = Join-Path $work ([Guid]::NewGuid().ToString('N'))
    New-Item -ItemType Directory "$dir\extension" -Force | Out-Null
    Copy-Item "$repo\extension\*" "$dir\extension"
    Set-Version "$dir\extension\manifest.json" $Version
    Set-Content "$dir\extension\helper.json" '{}'
    Set-Content "$dir\extension\old-file.js" '//'
    [IO.File]::WriteAllText("$dir\Update.ps1", $Updater)
    $dir
}
function Invoke-Update([string]$Dir, [string]$From) {
    & $powershell -NoProfile -ExecutionPolicy Bypass -File "$Dir\Update.ps1" -Source ([Uri]$From).AbsoluteUri | Out-Null
    $LASTEXITCODE
}
function Write-List([string]$Dir, [string]$Version, $Rsa, [string[]]$Extra = @()) {
    $names = @('Update.ps1') + @(Get-ChildItem "$Dir\extension" -File | ForEach-Object { "extension/$($_.Name)" })
    $files = @($names | ForEach-Object { @{ path = $_; sha256 = (Get-FileHash (Join-Path $Dir $_)).Hash } })
    $files += @($Extra | ForEach-Object { @{ path = $_; sha256 = '00' } })
    $bytes = [Text.Encoding]::UTF8.GetBytes((@{ version = $Version; files = $files } | ConvertTo-Json -Depth 4))
    [IO.File]::WriteAllBytes("$Dir\latest.json", $bytes)
    [IO.File]::WriteAllText("$Dir\latest.json.sig", [Convert]::ToBase64String($Rsa.SignData($bytes, 'SHA256')))
}

$published = [IO.File]::ReadAllText("$repo\Update.ps1")
$version = Get-Version $repo
$inDashboard = [IO.File]::ReadAllText("$repo\extension\msx-dashboard.js") -match "VERSION = '$([regex]::Escape($version))'"
Test-That 'version is the same in manifest, dashboard and list' ($inDashboard -and (Get-Content "$repo\latest.json" -Raw | ConvertFrom-Json).version -eq $version)

$dir = New-Installed '0.1' $published
Test-That 'published files install over an old version' ((Invoke-Update $dir $repo) -eq 0 -and (Get-Version $dir) -eq $version)
Test-That 'helper marker kept, unlisted files gone' ((Test-Path "$dir\extension\helper.json") -and -not (Test-Path "$dir\extension\old-file.js"))
$different = @(Get-ChildItem "$repo\extension" -File | Where-Object { (Get-FileHash $_.FullName).Hash -ne (Get-FileHash "$dir\extension\$($_.Name)").Hash })
Test-That 'installed files are identical' ($different.Count -eq 0)

$rsa = New-Object Security.Cryptography.RSACryptoServiceProvider 2048
$rsa.PersistKeyInCsp = $false
$updater = $published -replace "(?m)^\`$publicKey = '.*'", "`$publicKey = '$($rsa.ToXmlString($false))'"
$feed = Join-Path $work 'feed'
New-Item -ItemType Directory "$feed\extension" -Force | Out-Null
Copy-Item "$repo\extension\*" "$feed\extension"
[IO.File]::WriteAllText("$feed\Update.ps1", $updater)
Set-Version "$feed\extension\manifest.json" '99.0'
Write-List $feed '99.0' $rsa

$dir = New-Installed '1.0' $published
Test-That 'a list signed with another key is refused' ((Invoke-Update $dir $feed) -eq 1 -and (Get-Version $dir) -eq '1.0')
$dir = New-Installed '1.0' $updater
Test-That 'a newer signed version installs' ((Invoke-Update $dir $feed) -eq 0 -and (Get-Version $dir) -eq '99.0')
$dir = New-Installed '100.0' $updater
Test-That 'an older version is never installed' ((Invoke-Update $dir $feed) -eq 0 -and (Get-Version $dir) -eq '100.0')
$dir = New-Installed '1.0' $updater
Test-That 'no connection leaves the installed version' ((Invoke-Update $dir (Join-Path $work 'missing')) -eq 1 -and (Get-Version $dir) -eq '1.0')
[IO.File]::AppendAllText("$feed\extension\background.js", '//changed')
Test-That 'a changed file is refused' ((Invoke-Update $dir $feed) -eq 1 -and (Get-Version $dir) -eq '1.0' -and (Test-Path "$dir\extension\old-file.js"))
Write-List $feed '99.0' $rsa '../outside.txt'
Test-That 'a path outside the folder is refused' ((Invoke-Update $dir $feed) -eq 1 -and (Get-Version $dir) -eq '1.0')

Write-Host "Test folder: $work"
if ($script:failed) { Write-Host "$script:failed failed"; exit 1 }
Write-Host 'All tests passed.'
exit 0
