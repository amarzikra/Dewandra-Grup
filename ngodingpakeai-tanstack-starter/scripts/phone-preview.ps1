[CmdletBinding()]
param([switch]$Stop, [switch]$Rebuild)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$folder = Join-Path $env:LOCALAPPDATA 'DewandraGrup\phone-preview'
New-Item -ItemType Directory -Force -Path $folder | Out-Null
$state = Join-Path $folder 'preview.json'
$version = '2026.12.0'
$expected = 'D0E5EA55D46D0D28E5B55029F5A960B08751594634EB75E43652AEEB0082BCBA'
$binary = Join-Path $folder "cloudflared-$version.exe"

function Find-PreviewProcess($entry) {
    if (!$entry) { return }
    $p = Get-Process -Id $entry.id -ErrorAction SilentlyContinue
    if ($p -and $p.Path -eq $entry.path -and $p.StartTime.ToUniversalTime().Ticks.ToString() -eq $entry.ticks) {
        return $p
    }
}
function Get-PreviewRecord($proc) {
    return @{id=$proc.Id; path=$proc.Path; ticks=$proc.StartTime.ToUniversalTime().Ticks.ToString()}
}
if (Test-Path -LiteralPath $state) {
    $info = Get-Content -Raw -LiteralPath $state | ConvertFrom-Json
    $cf = Find-PreviewProcess $info.tunnel
    $server = Find-PreviewProcess $info.server
    if ($cf -and $server -and !$Stop -and !$Rebuild) {
        Write-Output $info.url
        return
    }
    foreach ($proc in @($cf, $server)) {
        if ($proc) { Stop-Process -InputObject $proc }
    }
    Remove-Item -LiteralPath $state
}
if ($Stop) { Write-Output 'Pratinjau dihentikan.'; return }
if (!(Test-Path -LiteralPath (Join-Path $root '.env.local'))) { throw 'Konfigurasi .env.local belum tersedia.' }
if (Get-NetTCPConnection -LocalPort 43179 -State Listen -ErrorAction SilentlyContinue) { throw 'Port 43179 sudah digunakan.' }
Push-Location $root
$cf = $null
$server = $null
try {
    if ($Rebuild -or !(Test-Path -LiteralPath '.output/server/index.mjs')) {
        npm.cmd run build
        if ($LASTEXITCODE -ne 0) { throw 'Build gagal.' }
    }
    if (!(Test-Path -LiteralPath $binary)) {
        Invoke-WebRequest -Uri "https://github.com/cloudflare/cloudflared/releases/download/$version/cloudflared-windows-amd64.exe" -OutFile $binary -TimeoutSec 180
    }
    if ((Get-FileHash -Algorithm SHA256 -LiteralPath $binary).Hash -ne $expected) { throw 'SHA-256 cloudflared tidak cocok.' }
    $prefix = Join-Path $folder (Get-Date -Format 'yyyyMMdd-HHmmss-fff')
    $err = "$prefix-tunnel.log"
    $cf = Start-Process -WindowStyle Hidden -FilePath $binary -ArgumentList @('tunnel','--no-autoupdate','--protocol','http2','--edge-ip-version','4','--url','http://127.0.0.1:43179') -WorkingDirectory $folder -RedirectStandardError $err -RedirectStandardOutput "$prefix-tunnel-out.log" -PassThru
    $url = ''
    for ($i=0; $i -lt 90; $i++) {
        Start-Sleep -Milliseconds 500
        if ($cf.HasExited) { break }
        $logs = Get-Content -LiteralPath $err -Raw -ErrorAction SilentlyContinue
        if ($logs -match 'https://[a-z0-9-]+\.trycloudflare\.com') { $url = $Matches[0]; break }
    }
    if (!$url) { throw "Tautan belum tersedia. Lihat $err" }
    $runtime = @{HOST='127.0.0.1'; PORT='43179'; NITRO_HOST='127.0.0.1'; NITRO_PORT='43179'; NODE_ENV='production'; BETTER_AUTH_URL=$url}
    $server = Start-Process -WindowStyle Hidden -FilePath (Get-Command node.exe).Source -ArgumentList @('--env-file=.env.local','.output/server/index.mjs') -Environment $runtime -WorkingDirectory $root -RedirectStandardError "$prefix-server.log" -RedirectStandardOutput "$prefix-out.log" -PassThru
    $ready = $false
    for ($i=0; $i -lt 25; $i++) {
        Start-Sleep -Milliseconds 500
        if ($server.HasExited -or $cf.HasExited) { break }
        try {
            $reply = Invoke-WebRequest -Uri 'http://127.0.0.1:43179/katalog' -NoProxy -TimeoutSec 15
            if ($reply.StatusCode -eq 200 -and $reply.Content.Contains('catalog-card-name')) { $ready=$true; break }
        } catch { if ($i -ge 4) { break } }
    }
    if (!$ready) { throw "Periksa server dan PostgreSQL. Log di $prefix-server.log" }
    Write-Output "Uji HTTPS $url"
    $online = $false
    for ($i=0; $i -lt 12; $i++) {
        try {
            $result=Invoke-WebRequest -Uri "$url/favicon.png" -TimeoutSec 10
            if ($result.StatusCode -eq 200 -and ($result.Headers['Content-Type'] -join ',') -match 'image/png') { $online=$true; break }
        } catch { if ($i -eq 2) { Write-Warning $_.Exception.Message }; Start-Sleep -Seconds 3 }
    }
    if (!$online) { Write-Warning "Coba buka lagi setelah DNS siap. Periksa $err" }
    @{url=$url; tunnel=(Get-PreviewRecord $cf); server=(Get-PreviewRecord $server)} | ConvertTo-Json | Set-Content -LiteralPath $state -Encoding utf8
    Write-Output $url
} catch {
    foreach ($proc in @($cf, $server)) {
        if ($proc -and !$proc.HasExited) { Stop-Process -InputObject $proc -ErrorAction SilentlyContinue }
    }
    throw
} finally {
    Pop-Location
}

