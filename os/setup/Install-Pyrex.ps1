# Pyrex v2 installer for Windows. Double-click "Install Pyrex.cmd" (it runs this file).
# It checks what is already on the PC, asks before every change, and never types a password:
# when GitHub asks you to sign in, you do it in the window that opens.
# Safe to run again: every step skips what is already done.

$ErrorActionPreference = "Continue"   # native tools report through exit codes; we check those
$OS   = Split-Path -Parent $PSScriptRoot          # ...\<this folder>\os
$ROOT = Split-Path -Parent $OS                    # ...\<this folder>
$REPO_URL = ""
$ORG = ""
$REPOS = @()
$GH_NAMES = @{ "hq" = "hq"; "skills-library" = "skills-library"; "websites" = "websites"; "marketing" = "marketing"; "e-commerce" = "E-Commerce"; "clipping" = "clipping"; "r-d" = "R-D"; "3d-model-house-tour" = "3d-model-house-tour"; "job-finder" = "job-finder" }

# The shareable starter build (os\edition.json says "starter") follows its own person's projects: no Bridge City repos.
$STARTER = $false
try { $STARTER = ((Get-Content (Join-Path $OS "edition.json") -Raw | ConvertFrom-Json).edition -eq "starter") } catch {}
function Say($t, $c = "Gray") { Write-Host $t -ForegroundColor $c }
function Step($t) { Write-Host ""; Write-Host "== $t" -ForegroundColor Cyan }
function Ask($q) { $a = Read-Host "$q [y/N]"; return ($a -match '^(y|yes)$') }
function Have($cmd) { return [bool](Get-Command $cmd -ErrorAction SilentlyContinue) }
function Refresh-Path { $env:Path = [Environment]::GetEnvironmentVariable("Path", "Machine") + ";" + [Environment]::GetEnvironmentVariable("Path", "User") }

if ($STARTER) { Say "PYREX setup" "White" } else { Say "PYREX setup  (Pyrex OS)" "White" }
Say "Folder: $ROOT"

# 1. Tools ---------------------------------------------------------------------------------------
Step "1. Checking tools"
$nodeOk = $false
if (Have "node") { $v = (& node -v) -replace '^v', ''; $nodeOk = ([int]($v.Split('.')[0]) -ge 18); Say "Node.js $v" }
if (-not $nodeOk) {
  Say "Pyrex needs Node.js 18 or newer." "Yellow"
  if ((Have "winget") -and (Ask "Install Node.js LTS with winget now?")) { winget install --id OpenJS.NodeJS.LTS -e --accept-package-agreements; Refresh-Path }
  if (-not (Have "node")) { Say "Install Node.js LTS from https://nodejs.org, then run this again." "Red"; Read-Host "Press Enter to close"; exit 1 }
}
if (-not (Have "git")) {
  Say "Git isn't installed." "Yellow"
  if ((Have "winget") -and (Ask "Install Git with winget now?")) { winget install --id Git.Git -e --accept-package-agreements; Refresh-Path }
  if (-not (Have "git")) { Say "Install Git from https://git-scm.com, then run this again." "Red"; Read-Host "Press Enter to close"; exit 1 }
}
Say ("Git: " + (& git --version))
if (Have "claude") { Say ("Claude Code: " + (& claude --version 2>$null)) "Green" }
else { Say "Claude Code isn't on PATH. Pyrex still opens, but only the built-in commands work until it is (https://claude.com/claude-code)." "Yellow" }
if (Have "codex") { Say "Codex: found (the engine toggle will offer it)." } else { Say "Codex: not installed (optional)." }

# 2. Make this folder a live copy of the GitHub repo -----------------------------------------------
Step "2. Pyrex repo"
if ($STARTER) { Say "This is your own copy of Pyrex. It isn't linked to anyone else's repo; your projects are linked from inside Pyrex." "Green" }
elseif (Test-Path (Join-Path $ROOT ".git")) { Say "This folder is already a git copy of Pyrex." "Green" }
else {
  Say "This folder is a plain copy. Making it a live git copy lets Pyrex pull updates and push the vault."
  Say "Files that match the repo are updated to GitHub's version; files that aren't in the repo are left alone."
  if (Ask "Connect this folder to $REPO_URL ?") {
    Push-Location $ROOT
    git init -q -b main
    git remote add origin $REPO_URL 2>$null
    Say "Fetching (GitHub may open a sign-in window: sign in there yourself)..."
    git fetch -q origin main
    git checkout -q -f -B main origin/main
    Pop-Location
    Say "Connected." "Green"
  }
}

# 3. Business repos (read-only for Pyrex) --------------------------------------------------------
Step "3. Business repos"
if ($STARTER) { Say "Skipped: in Pyrex, open Settings, then You, to link a GitHub repo, a folder or an Obsidian vault." "Green"; $REPOS = @() }
$cfgPath = Join-Path $OS "config.json"
$cfg = if (Test-Path $cfgPath) { Get-Content $cfgPath -Raw | ConvertFrom-Json } else { [pscustomobject]@{} }
$workspace = if ($cfg.workspace) { $cfg.workspace } else { Join-Path $ROOT "workspace" }
Say "Pyrex reads each business from its own repo in: $workspace (it never changes them)."
$missing = @($REPOS | Where-Object { -not (Test-Path (Join-Path (Join-Path $workspace $_) ".git")) })
if ($STARTER) { }
elseif ($missing.Count -eq 0) { Say "All repos are there." "Green" }
elseif (Ask ("Clone " + ($missing -join ", ") + " ?")) {
  New-Item -ItemType Directory -Force -Path $workspace | Out-Null
  foreach ($k in $missing) {
    $dest = Join-Path $workspace $k
    Say "  cloning $k ..."
    git clone -q --filter=blob:none "$ORG/$($GH_NAMES[$k]).git" $dest
    if ($LASTEXITCODE -ne 0) { Say "  couldn't clone $k (no access, or the name changed). Skipped." "Yellow" }
  }
}

# 4. Local voice (optional) -----------------------------------------------------------------------
Step "4. Local voice: Whisper (ears) + Kokoro (voice)"
Say "Without this, Pyrex uses the browser's speech and the Windows voices."
Say "Packages (checked on PyPI, see docs/security/voice-packages.md): faster-whisper 1.2.1, kokoro 0.9.4, soundfile 0.13.1."
Say "About 1-2 GB with PyTorch, plus models from Hugging Face on first use. Kokoro needs Python 3.10, 3.11 or 3.12."
$venvPy = Join-Path $OS "voice\.venv\Scripts\python.exe"
if (Test-Path $venvPy) { Say "Voice is already installed." "Green" }
elseif (Ask "Install local voice now?") {
  $py = $null
  foreach ($ver in @("3.12", "3.11", "3.10")) { if ((Have "py") -and ((& py "-$ver" -c "print(1)" 2>$null) -eq "1")) { $py = @("py", "-$ver"); break } }
  if (-not $py) {
    Say "No Python 3.10-3.12 found." "Yellow"
    if ((Have "winget") -and (Ask "Install Python 3.12 with winget now?")) { winget install --id Python.Python.3.12 -e --accept-package-agreements; Refresh-Path; if (Have "py") { $py = @("py", "-3.12") } }
  }
  if ($py) {
    & $py[0] $py[1] -m venv (Join-Path $OS "voice\.venv")
    & $venvPy -m pip install --upgrade pip
    & $venvPy -m pip install "faster-whisper==1.2.1" "kokoro==0.9.4" "soundfile==0.13.1"
    if ($LASTEXITCODE -eq 0) { Say "Voice installed. First use downloads the models." "Green" } else { Say "pip reported a problem; Pyrex will use browser voice for now." "Yellow" }
  } else { Say "Skipped voice: no Python 3.10-3.12." "Yellow" }
}

# 4b. Terminals inside the Pyrex window (optional) --------------------------------------------------
Step "4b. Terminals inside the Pyrex window"
Say "Claude Code tabs in a drawer at the bottom of Pyrex, instead of separate Windows Terminal windows."
Say "Packages (checked, see docs/security/terminal-packages.md): pywinpty 3.1.2 (Python, PyPI) and"
Say "xterm.js 6.0.0 + addon-fit 0.11.0 (npm), each checked against its pinned SHA-512 before use."
$vendor = Join-Path $OS "hud\vendor\xterm"
$termPy = if (Test-Path $venvPy) { $venvPy } else { Join-Path $OS "term\.venv\Scripts\python.exe" }
$haveFiles = (Test-Path (Join-Path $vendor "xterm.mjs")) -and (Test-Path (Join-Path $vendor "addon-fit.mjs")) -and (Test-Path (Join-Path $vendor "xterm.css"))
$havePty = (Test-Path $termPy) -and ((& $termPy (Join-Path $OS "term\pty_host.py") --check 2>$null) -eq "ok")
if ($haveFiles -and $havePty) { Say "Terminals are already installed." "Green" }
elseif (Ask "Install terminals inside the window now?") {
  # 1) pywinpty, in Pyrex's Python (the voice one if it exists, else a small one of its own)
  if (-not (Test-Path $termPy)) {
    $py = $null
    foreach ($ver in @("3.12", "3.13", "3.11", "3.10")) { if ((Have "py") -and ((& py "-$ver" -c "print(1)" 2>$null) -eq "1")) { $py = @("py", "-$ver"); break } }
    if ($py) { & $py[0] $py[1] -m venv (Join-Path $OS "term\.venv") } else { Say "No Python 3.10-3.13 found; install Python 3.12, then run this again." "Yellow" }
  }
  if (Test-Path $termPy) {
    & $termPy -m pip install "pywinpty==3.1.2"
    if ($LASTEXITCODE -ne 0) { Say "pip reported a problem installing pywinpty." "Yellow" }
  }
  # 2) xterm.js files: npm downloads the exact versions; we check each file's SHA-512 before unpacking
  $pins = @(
    @{ spec = "@xterm/xterm@6.0.0";     file = "xterm-xterm-6.0.0.tgz";     sha = "TQwDdQGtwwDt+2cgKDLn0IRaSxYu1tSUjgKarSDkUM0ZNiSRXFpjxEsvc/Zgc5kq5omJ+V0a8/kIM2WD3sMOYg=="; take = @("package/lib/xterm.mjs", "package/css/xterm.css", "package/LICENSE") },
    @{ spec = "@xterm/addon-fit@0.11.0"; file = "xterm-addon-fit-0.11.0.tgz"; sha = "jYcgT6xtVYhnhgxh3QgYDnnNMYTcf8ElbxxFzX0IZo+vabQqSPAjC3c1wJrKB5E19VwQei89QCiZZP86DCPF7g=="; take = @("package/lib/addon-fit.mjs") }
  )
  $tmp = Join-Path $env:TEMP ("pyrex-xterm-" + [guid]::NewGuid().ToString("N").Substring(0, 8))
  New-Item -ItemType Directory -Force -Path $tmp | Out-Null
  New-Item -ItemType Directory -Force -Path $vendor | Out-Null
  $allOk = $true
  foreach ($p in $pins) {
    Push-Location $tmp; & npm pack $p.spec --silent | Out-Null; Pop-Location
    $tgz = Join-Path $tmp $p.file
    if (-not (Test-Path $tgz)) { Say "npm couldn't download $($p.spec)." "Yellow"; $allOk = $false; continue }
    $hash = [Convert]::ToBase64String([System.Security.Cryptography.SHA512]::Create().ComputeHash([IO.File]::ReadAllBytes($tgz)))
    if ($hash -ne $p.sha) { Say "$($p.spec) doesn't match its pinned checksum. Not installed." "Red"; $allOk = $false; continue }
    $out = Join-Path $tmp ($p.file + ".x"); New-Item -ItemType Directory -Force -Path $out | Out-Null
    & tar.exe -xzf $tgz -C $out
    foreach ($f in $p.take) {
      $src = Join-Path $out $f
      $name = if ($f -eq "package/LICENSE") { "LICENSE-xterm.txt" } else { Split-Path $f -Leaf }
      if (Test-Path $src) { Copy-Item $src (Join-Path $vendor $name) -Force } else { Say "$f is missing from $($p.spec)." "Yellow"; $allOk = $false }
    }
  }
  Remove-Item $tmp -Recurse -Force -ErrorAction SilentlyContinue
  $havePty = (Test-Path $termPy) -and ((& $termPy (Join-Path $OS "term\pty_host.py") --check 2>$null) -eq "ok")
  if ($allOk -and $havePty) { Say "Terminals installed. '+ New terminal' now opens a tab inside Pyrex." "Green" }
  else { Say "Terminals aren't complete; '+ New terminal' keeps opening Windows Terminal. Press Doctor in Pyrex for details." "Yellow" }
}

# 5. Config ---------------------------------------------------------------------------------------
Step "5. Settings"
$py = if (Test-Path $venvPy) { $venvPy } else { "" }
$cfgArgs = @("$OS\cli\pyrex.mjs", "config", "workspace=$workspace")
if ($py) { $cfgArgs += "voice.python=$py" }
if (Test-Path $termPy) { $cfgArgs += "termPython=$termPy" }
& node @cfgArgs

# 6. Shortcuts --------------------------------------------------------------------------------------
Step "6. Shortcuts"
$start = Join-Path $PSScriptRoot "Start Pyrex.cmd"
$icon = Join-Path $OS "hud\icons\pyrex.ico"
$shell = New-Object -ComObject WScript.Shell
function Make-Link($path) { $l = $shell.CreateShortcut($path); $l.TargetPath = $start; $l.WorkingDirectory = $ROOT; $l.IconLocation = $icon; $l.WindowStyle = 7; $l.Description = $(if ($STARTER) { "Pyrex" } else { "Pyrex OS" }); $l.Save() }
Make-Link (Join-Path ([Environment]::GetFolderPath("Desktop")) "Pyrex.lnk")
Make-Link (Join-Path ([Environment]::GetFolderPath("Programs")) "Pyrex.lnk")
# Shortcuts from before the rename are replaced by Pyrex.lnk.
foreach ($old in @([Environment]::GetFolderPath("Desktop"), [Environment]::GetFolderPath("Programs"), [Environment]::GetFolderPath("Startup"))) {
  $o = Join-Path $old ("Jar" + "vis.lnk")
  if (Test-Path $o) { if ($old -eq [Environment]::GetFolderPath("Startup")) { Make-Link (Join-Path $old "Pyrex.lnk") }; Remove-Item $o -Force -ErrorAction SilentlyContinue }
}
Say "Added Pyrex to the desktop and the Start menu." "Green"
$startup = Join-Path ([Environment]::GetFolderPath("Startup")) "Pyrex.lnk"
if (Test-Path $startup) { Say "Pyrex already starts when you sign in." }
elseif (Ask "Start Pyrex automatically when you sign in to Windows?") { Make-Link $startup; Say "Done." "Green" }

# 7. The pyrex command ------------------------------------------------------------------------------
Step "7. The 'pyrex' command (talk to Pyrex from any terminal)"
$bin = Join-Path $env:USERPROFILE ".pyrex\bin"
New-Item -ItemType Directory -Force -Path $bin | Out-Null
Set-Content -Path (Join-Path $bin "pyrex.cmd") -Encoding ASCII -Value "@echo off`r`nnode `"$OS\cli\pyrex.mjs`" %*"
$userPath = [Environment]::GetEnvironmentVariable("Path", "User")
# the command's folder from before the rename is this installer's own; swap it for the new one
$oldBin = Join-Path $env:USERPROFILE (".jar" + "vis\bin")
if ($userPath -like "*$oldBin*") { $userPath = (($userPath -split ';') | Where-Object { $_ -and $_ -ne $oldBin }) -join ';'; [Environment]::SetEnvironmentVariable("Path", $userPath, "User") }
if ($userPath -notlike "*$bin*") {
  if (Ask "Add the pyrex command to your PATH?") { [Environment]::SetEnvironmentVariable("Path", ($userPath.TrimEnd(';') + ";" + $bin), "User"); Say "Added. New terminals will know 'pyrex'." "Green" }
} else { Say "Already on PATH." }

Step "Done"
Say "Open Pyrex from the desktop shortcut. Try: 'what's waiting on me', 'run morning page'." "White"
if (Ask "Open Pyrex now?") { & $start }
