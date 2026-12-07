@echo off
rem Starts Pyrex (the bridge and its window).
start "" /min powershell -NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File "%~dp0Start-Pyrex.ps1"
