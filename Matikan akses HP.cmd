@echo off
pwsh.exe -NoProfile -File "%~dp0ngodingpakeai-tanstack-starter\scripts\phone-preview.ps1" -Stop
if errorlevel 1 pause
