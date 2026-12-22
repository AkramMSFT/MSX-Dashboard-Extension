# Brings the installed MSX dashboard extension up to the published version. Runs daily from the scheduled task made by Install.ps1.
# Nothing is changed unless the published file list carries a valid signature and every file matches its hash.
param([string]$Source = 'https://raw.githubusercontent.com/AkramMSFT/MSX-GBB-Dashboard-Extension/main')
$ErrorActionPreference = 'Stop'
$publicKey = '<RSAKeyValue><Modulus>uedDREzquR7UM/Z6Ad8s637nEyqauVykc72FKKC0ce1BzrSV6p2d1m0d1ZytdIgfsPUX+XVI5WZHv/mU3kImjfnSfwgns4Iazw8LNdMdfYxoykSf1Ksv0a8v9g9LDiDgHdMu7TyigZ5n0fuylPe9v9t74yhv135tTZWSeIA2ygm/5YAU8VjPevyTZscr82DcDsTr5oWUnkZkRSo1T8WYbkxR2Tm11+qFRN20i0k/hQS7ZYCMoHNNRCHAIxW0hMBVmVEJwNHfJe7S4ILYURPizf9oZa2QWaI2voVWibC+YyoawI8T5nE4IEwVPNC8hdQrUYbBNPX/9oSVFawYhdp9ISHNHeqBhRX7LZQAid07Y5LVo4gonuFpb2BrEub3NHieb8Cunrd8uw4cIYmTl+E9xIgdsKCMBkxAlX5H4DtXNTfAGcIpx3ZRyuynQ/nmBbvaHgidfu1zKJM2F+C9J/z27SK+zvJvIBqUVe/bfirWKab78xZMgPYL8+cfgr5PVKal</Modulus><Exponent>AQAB</Exponent></RSAKeyValue>'
$extension = Join-Path $PSScriptRoot 'extension'
$log = Join-Path $PSScriptRoot 'update.log'
$stage = Join-Path ([IO.Path]::GetTempPath()) ('msx-dashboard-' + [Guid]::NewGuid().ToString('N'))

function Write-Log([string]$Text) {
    $line = '{0:yyyy-MM-dd HH:mm}  {1}' -f (Get-Date), $Text
    $kept = if (Test-Path -LiteralPath $log) { @(Get-Content -LiteralPath $log -Tail 99) } else { @() }
    Set-Content -LiteralPath $log -Value ($kept + $line) -Encoding UTF8
    Write-Host $Text
}

try {
    [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
    $web = New-Object Net.WebClient
    if ($web.Proxy) { $web.Proxy.Credentials = [Net.CredentialCache]::DefaultCredentials }

    $listBytes = $web.DownloadData("$Source/latest.json")
    $signature = [Convert]::FromBase64String([Text.Encoding]::ASCII.GetString($web.DownloadData("$Source/latest.json.sig")).Trim())
    $rsa = New-Object Security.Cryptography.RSACryptoServiceProvider
    $rsa.PersistKeyInCsp = $false
    $rsa.FromXmlString($publicKey)
    if (-not $rsa.VerifyData($listBytes, 'SHA256', $signature)) { throw 'The published file list is not signed by the author.' }

    $latest = [Text.Encoding]::UTF8.GetString($listBytes) | ConvertFrom-Json
    $installed = [Version](Get-Content -LiteralPath (Join-Path $extension 'manifest.json') -Raw | ConvertFrom-Json).version
    if ([Version]$latest.version -le $installed) { Write-Log "Version $installed is the latest."; exit 0 }

    New-Item -ItemType Directory -Path (Join-Path $stage 'extension') -Force | Out-Null
    foreach ($file in $latest.files) {
        if ($file.path -cnotmatch '^(Update\.ps1|extension/[A-Za-z0-9][A-Za-z0-9._-]*)$') { throw "Unexpected file name in the list: $($file.path)" }
        $target = Join-Path $stage $file.path
        [IO.File]::WriteAllBytes($target, $web.DownloadData("$Source/$($file.path)"))
        if ((Get-FileHash -LiteralPath $target -Algorithm SHA256).Hash -ne $file.sha256) { throw "$($file.path) does not match the signed list. GitHub may still be publishing the new version; it is tried again at the next run." }
    }
    $new = (Get-Content -LiteralPath (Join-Path $stage 'extension\manifest.json') -Raw | ConvertFrom-Json).version
    if ($new -ne $latest.version) { throw "The list says $($latest.version) but the extension is $new." }

    # The manifest goes last: the extension restarts itself when it sees a newer version there.
    foreach ($file in @($latest.files | Sort-Object { $_.path -eq 'extension/manifest.json' })) {
        Copy-Item -LiteralPath (Join-Path $stage $file.path) -Destination (Join-Path $PSScriptRoot $file.path) -Force
    }
    $keep = @($latest.files | ForEach-Object { Split-Path $_.path -Leaf }) + 'helper.json'
    Get-ChildItem -LiteralPath $extension -File | Where-Object { $keep -notcontains $_.Name } | Remove-Item -Force
    Write-Log "Updated from $installed to $($latest.version). It is used the next time the dashboard opens."
}
catch {
    Write-Log "Not updated: $($_.Exception.Message)"
    exit 1
}
finally {
    if (Test-Path -LiteralPath $stage) { Remove-Item -LiteralPath $stage -Recurse -Force }
}
