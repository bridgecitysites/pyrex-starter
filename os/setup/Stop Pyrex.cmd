@echo off
rem Stops the Pyrex bridge.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0Stop-Pyrex.ps1"
timeout /t 2 >nul
