# Stops the Pyrex bridge (running skill runs are stopped too) and closes the Pyrex window.
$OS = Split-Path -Parent $PSScriptRoot
$c = Get-Content (Join-Path $OS "config.json") -Raw | ConvertFrom-Json
$port = if ($c.port) { $c.port } else { 7777 }
try {
  Invoke-WebRequest -UseBasicParsing -Method Post -Headers @{ "x-pyrex-token" = $c.token; ("x-jar" + "vis-token") = $c.token } -ContentType "application/json" -Body "{}" "http://127.0.0.1:$port/api/shutdown" | Out-Null
  Write-Host "Pyrex stopped."
  Start-Sleep -Milliseconds 800
} catch { Write-Host "Pyrex wasn't running." }
# If the bridge didn't listen (an older one), stop the node process running this folder's bridge, and only that one.
try { Get-CimInstance Win32_Process -Filter "Name='node.exe'" -ErrorAction Stop | Where-Object { $_.CommandLine -and $_.CommandLine.Contains("$OS\bridge\server.mjs") } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue } } catch {}
# Close the Pyrex window too (only windows using Pyrex's own browser profile).
$appProfile = Join-Path $env:LOCALAPPDATA "Pyrex\window"
$oldProfile = Join-Path $env:LOCALAPPDATA ("Jar" + "vis\window")   # windows opened before the rename
try {
  Get-CimInstance Win32_Process -Filter "Name='msedge.exe' OR Name='chrome.exe'" -ErrorAction Stop |
    Where-Object { $_.CommandLine -and ($_.CommandLine.Contains($appProfile) -or $_.CommandLine.Contains($oldProfile)) } |
    ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
} catch {}
# And the voice hotkey helper.
try {
  Get-CimInstance Win32_Process -Filter "Name='powershell.exe'" -ErrorAction Stop |
    Where-Object { $_.CommandLine -and ($_.CommandLine.Contains("Pyrex-Hotkey.ps1") -or $_.CommandLine.Contains("Jar" + "vis-Hotkey.ps1")) } |
    ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
} catch {}
