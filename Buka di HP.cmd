@echo off
setlocal
pushd "%~dp0ngodingpakeai-tanstack-starter" || exit /b 1
if not exist ".env.local" (
  echo Selesaikan konfigurasi aplikasi terlebih dahulu.
  goto error
)
call npm.cmd run db:up
if errorlevel 1 goto error
pwsh.exe -NoProfile -File ".\scripts\phone-preview.ps1"
if errorlevel 1 goto error
node ".\scripts\phone-qr.mjs"
if errorlevel 1 goto error
start "" "%LOCALAPPDATA%\DewandraGrup\phone-preview\akses-hp.html"
popd
exit /b 0
:error
echo Periksa Docker Desktop, PowerShell 7.4, Node.js, dan koneksi internet.
popd
pause
exit /b 1
