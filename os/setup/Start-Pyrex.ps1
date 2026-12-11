# Starts the Pyrex bridge (if it isn't running) and opens the HUD in its own app window.
# The window is a separate Edge/Chrome app profile, so it stays open whatever you do in Claude.
$ErrorActionPreference = "Continue"
$OS   = Split-Path -Parent $PSScriptRoot
$ROOT = Split-Path -Parent $OS
$cfgPath = Join-Path $OS "config.json"
$port = 7777
if (Test-Path $cfgPath) { $c = Get-Content $cfgPath -Raw | ConvertFrom-Json; if ($c.port) { $port = $c.port } }
$url = "http://127.0.0.1:$port/"

function Up { try { (Invoke-WebRequest -UseBasicParsing -TimeoutSec 4 "$($url)api/ping").StatusCode -eq 200 } catch { $false } }

# Bring this copy of Pyrex up to date first (Dec 10: a copy sat six days behind GitHub because nothing pulled it).
# `pyrex update-self` is the same routine the Update button uses: vault files are committed first, any other edited file is
# named and left alone, a clash is undone, nothing is discarded. Offline or any failure is noted in os\logs\start.log and Pyrex starts anyway.
try {
  $nodeExe = (Get-Command node -ErrorAction SilentlyContinue).Source
  if ($nodeExe -and (Test-Path (Join-Path $ROOT ".git"))) {
    $env:GIT_TERMINAL_PROMPT = "0"
    $upOut = Join-Path $env:TEMP "pyrex-update.txt"
    Remove-Item $upOut -ErrorAction SilentlyContinue
    $upProc = Start-Process -FilePath $nodeExe -ArgumentList "`"$OS\cli\pyrex.mjs`" update-self" -WorkingDirectory $ROOT -WindowStyle Hidden -RedirectStandardOutput $upOut -PassThru
    $upNote = "update-self"
    if (-not $upProc.WaitForExit(45000)) { try { Stop-Process -Id $upProc.Id -Force } catch {}; $upNote = "update-self (stopped after 45 s, GitHub too slow)" }
    $upText = ""; try { $upText = (Get-Content $upOut -Raw -ErrorAction Stop).Trim() } catch {}
    New-Item -ItemType Directory -Force -Path (Join-Path $OS "logs") | Out-Null
    try { Add-Content -Path (Join-Path $OS "logs\start.log") -Value ("{0} {1}: {2}" -f (Get-Date -Format s), $upNote, $upText) } catch {}
  }
} catch {}

# A bridge from an older update still running? Stop it, so this start always loads the newest Pyrex.
$want = ""
try { $m = [regex]::Match((Get-Content (Join-Path $OS "bridge\server.mjs") -Raw), 'BUILD = "([^"]+)"'); if ($m.Success) { $want = $m.Groups[1].Value } } catch {}
if ((Up) -and $want) {
  $have = ""
  try { $have = [string]((Invoke-WebRequest -UseBasicParsing -TimeoutSec 4 "$($url)api/ping").Content | ConvertFrom-Json).build } catch {}
  if ($have -ne $want) {
    $tok = if ($c) { $c.token } else { "" }
    try { Invoke-WebRequest -UseBasicParsing -Method Post -TimeoutSec 4 -Headers @{ "x-pyrex-token" = $tok; ("x-jar" + "vis-token") = $tok } -ContentType "application/json" -Body "{}" "$($url)api/shutdown" | Out-Null } catch {}
    for ($i = 0; $i -lt 20 -and (Up); $i++) { Start-Sleep -Milliseconds 250 }
    if (Up) {   # it didn't listen: stop the node process running this folder's bridge, and only that one
      try { Get-CimInstance Win32_Process -Filter "Name='node.exe'" -ErrorAction Stop | Where-Object { $_.CommandLine -and $_.CommandLine.Contains("$OS\bridge\server.mjs") } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue } } catch {}
      for ($i = 0; $i -lt 20 -and (Up); $i++) { Start-Sleep -Milliseconds 250 }
    }
  }
}

if (-not (Up)) {
  $node = (Get-Command node -ErrorAction SilentlyContinue).Source
  if (-not $node) { Add-Type -AssemblyName PresentationFramework; [System.Windows.MessageBox]::Show("Node.js isn't installed. Run Install Pyrex first.", "Pyrex") | Out-Null; exit 1 }
  # Hidden window; the bridge writes its own log to os\logs\bridge.log.
  Start-Process -FilePath $node -ArgumentList "`"$OS\bridge\server.mjs`"" -WorkingDirectory $ROOT -WindowStyle Hidden
  for ($i = 0; $i -lt 40 -and -not (Up); $i++) { Start-Sleep -Milliseconds 250 }
  if (-not (Up)) { Add-Type -AssemblyName PresentationFramework; [System.Windows.MessageBox]::Show("The Pyrex bridge didn't start. See os\logs\bridge.log (often: port $port is busy).", "Pyrex") | Out-Null; exit 1 }
}

$log = Join-Path $OS "logs\start.log"
function Note($m) { try { Add-Content -Path $log -Value ("{0} {1}" -f (Get-Date -Format s), $m) } catch {} }

# The voice hotkey helper (Ctrl+Alt+J), once: skipped if it's already running or the hotkey is off.
try {
  $hk = Join-Path $PSScriptRoot "Pyrex-Hotkey.ps1"
  $running = Get-CimInstance Win32_Process -Filter "Name='powershell.exe'" -ErrorAction Stop | Where-Object { $_.CommandLine -and ($_.CommandLine.Contains("Pyrex-Hotkey.ps1") -or $_.CommandLine.Contains("Jar" + "vis-Hotkey.ps1")) }
  if ((Test-Path $hk) -and -not $running) {
    Start-Process -FilePath "powershell.exe" -ArgumentList @("-NoProfile", "-ExecutionPolicy", "Bypass", "-WindowStyle", "Hidden", "-STA", "-File", "`"$hk`"") -WindowStyle Hidden
  }
} catch { Note "hotkey helper: $($_.Exception.Message)" }
$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
$browsers = @(
  "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe",
  "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe",
  "$env:ProgramFiles\Google\Chrome\Application\chrome.exe",
  "$env:LOCALAPPDATA\Google\Chrome\Application\chrome.exe"
) | Where-Object { $_ -and (Test-Path $_) }
Note "admin=$isAdmin browsers=$($browsers -join ';')"
$appProfile = Join-Path $env:LOCALAPPDATA "Pyrex\window"
$oldProfile = Join-Path $env:LOCALAPPDATA ("Jar" + "vis\window")   # windows opened before the rename

# Close any Pyrex window that's already open (only windows using Pyrex's own browser profile), so the
# new one opens where it should instead of reusing the old one.
try {
  Get-CimInstance Win32_Process -Filter "Name='msedge.exe' OR Name='chrome.exe'" -ErrorAction Stop |
    Where-Object { $_.CommandLine -and ($_.CommandLine.Contains($appProfile) -or $_.CommandLine.Contains($oldProfile)) } |
    ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
  Start-Sleep -Milliseconds 600
} catch { Note "close old window: $($_.Exception.Message)" }

# Which monitor: config "hudScreen" = "primary", or a number counted left to right (1, 2, 3...).
# Unset ("auto"): the largest monitor that isn't the main one, so games on the main screen stay untouched.
$pos = @()
try {
  Add-Type -AssemblyName System.Windows.Forms
  $all = [System.Windows.Forms.Screen]::AllScreens | Sort-Object { $_.Bounds.X }
  $want = if ($c -and $c.hudScreen) { "$($c.hudScreen)" } else { "auto" }
  $pick = $null
  if ($want -eq "primary") { $pick = [System.Windows.Forms.Screen]::PrimaryScreen }
  elseif ($want -match '^\d+$' -and [int]$want -ge 1 -and [int]$want -le $all.Count) { $pick = $all[[int]$want - 1] }
  if (-not $pick) { $pick = $all | Where-Object { -not $_.Primary } | Sort-Object { $_.Bounds.Width * $_.Bounds.Height } -Descending | Select-Object -First 1 }
  if (-not $pick) { $pick = [System.Windows.Forms.Screen]::PrimaryScreen }
  $wa = $pick.WorkingArea
  $pos = @("--window-position=$($wa.X + 40),$($wa.Y + 40)", "--start-maximized")
  Note "screens=$($all.Count) want=$want picked=$($pick.DeviceName) area=$($wa.X),$($wa.Y),$($wa.Width)x$($wa.Height)"
} catch { Note "screen pick failed: $($_.Exception.Message)" }
$opened = $false
# An elevated (Run as administrator) shell can't hand a normal app window to your desktop, so open
# the page through Explorer, which starts it in your ordinary browser.
if ($browsers -and -not $isAdmin) {
  try {
    Start-Process -FilePath $browsers[0] -ArgumentList (@("--app=$url", "--user-data-dir=`"$appProfile`"", "--window-size=1500,920") + $pos + @("--no-first-run", "--no-default-browser-check")) -ErrorAction Stop
    $opened = $true
  } catch { Note "app window failed: $($_.Exception.Message)" }
}
if (-not $opened) {
  try { Start-Process -FilePath "explorer.exe" -ArgumentList $url -ErrorAction Stop; $opened = $true } catch { Note "explorer failed: $($_.Exception.Message)" }
}
if (-not $opened) { try { Start-Process $url; $opened = $true } catch { Note "default browser failed: $($_.Exception.Message)" } }
if (-not $opened) {
  Add-Type -AssemblyName PresentationFramework
  [System.Windows.MessageBox]::Show("Pyrex is running but no window opened. Open this address in any browser: $url", "Pyrex") | Out-Null
}
