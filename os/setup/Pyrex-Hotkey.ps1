# Pyrex voice hotkey (Ctrl+Alt+J by default): press it anywhere in Windows and the Pyrex window
# starts listening; press it again to stop. Started hidden by Start-Pyrex; stopped by Stop-Pyrex.
# It only listens for that one key combination and tells the bridge on 127.0.0.1. It sends no keys,
# reads nothing else, and quits on its own if the bridge stays down for three minutes.
$ErrorActionPreference = "Stop"
$OS = Split-Path -Parent $PSScriptRoot
$log = Join-Path $OS "logs\start.log"
function Note($m) { try { Add-Content -Path $log -Value ("{0} hotkey: {1}" -f (Get-Date -Format s), $m) } catch {} }

$c = Get-Content (Join-Path $OS "config.json") -Raw | ConvertFrom-Json
$port = if ($c.port) { $c.port } else { 7777 }
$combo = if ($null -ne $c.hotkey) { "$($c.hotkey)" } else { "ctrl+alt+j" }
if (-not $combo.Trim()) { Note "off (hotkey is empty in os\config.json)"; exit 0 }

# "ctrl+alt+j" -> modifier flags and a virtual-key code (letters, digits, F1-F12)
$mods = 0x4000   # MOD_NOREPEAT
$vk = 0
foreach ($part in $combo.ToLower().Split("+")) {
  $p = $part.Trim()
  switch -regex ($p) {
    '^(ctrl|control)$' { $mods = $mods -bor 0x2; continue }
    '^alt$'            { $mods = $mods -bor 0x1; continue }
    '^shift$'          { $mods = $mods -bor 0x4; continue }
    '^win$'            { $mods = $mods -bor 0x8; continue }
    '^[a-z0-9]$'       { $vk = [int][char]$p.ToUpper(); continue }
    '^f([1-9]|1[0-2])$' { $vk = 0x6F + [int]$p.Substring(1); continue }
  }
}
if ($vk -eq 0 -or ($mods -band 0xF) -eq 0) { Note "can't read hotkey '$combo' (use e.g. ctrl+alt+j)"; exit 1 }

Add-Type -AssemblyName System.Windows.Forms
Add-Type -ReferencedAssemblies System.Windows.Forms -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
using System.Windows.Forms;
public class PyrexHotkeyWindow : Form {
  [DllImport("user32.dll")] static extern bool RegisterHotKey(IntPtr hWnd, int id, uint fsModifiers, uint vk);
  [DllImport("user32.dll")] static extern bool UnregisterHotKey(IntPtr hWnd, int id);
  public event EventHandler Pressed;
  public bool Registered;
  public PyrexHotkeyWindow(uint mods, uint vk) {
    ShowInTaskbar = false; FormBorderStyle = FormBorderStyle.None; Opacity = 0;
    Registered = RegisterHotKey(this.Handle, 1, mods, vk);
  }
  protected override void SetVisibleCore(bool value) { base.SetVisibleCore(false); }
  protected override void WndProc(ref Message m) {
    if (m.Msg == 0x0312 && Pressed != null) Pressed(this, EventArgs.Empty);
    base.WndProc(ref m);
  }
  protected override void OnFormClosed(FormClosedEventArgs e) { UnregisterHotKey(this.Handle, 1); base.OnFormClosed(e); }
}
"@

$win = New-Object PyrexHotkeyWindow ([uint32]$mods), ([uint32]$vk)
if (-not $win.Registered) { Note "another program already uses $combo; set a different one with: pyrex config hotkey=ctrl+alt+k"; exit 1 }
$headers = @{ "x-pyrex-token" = $c.token }
$url = "http://127.0.0.1:$port/api/voice/hotkey"
$win.add_Pressed({
  try { Invoke-WebRequest -UseBasicParsing -Method Post -Headers $headers -ContentType "application/json" -Body "{}" -TimeoutSec 3 $url | Out-Null }
  catch { Note "pressed, but the bridge didn't answer" }
})
# quit if the bridge has been down for three checks in a row (three minutes)
$script:down = 0
$timer = New-Object System.Windows.Forms.Timer
$timer.Interval = 60000
$timer.add_Tick({
  try { Invoke-WebRequest -UseBasicParsing -TimeoutSec 3 "http://127.0.0.1:$port/api/ping" | Out-Null; $script:down = 0 }
  catch { $script:down++; if ($script:down -ge 3) { Note "bridge gone; stopping"; $timer.Stop(); $win.Close() } }
})
$timer.Start()
# Restart Pyrex (Settings): the bridge leaves logs\restart.flag and exits. This helper was started by Windows
# separately from the bridge, so it survives that and starts Pyrex again; then it steps aside for the new helper.
$flag = Join-Path $OS "logs\restart.flag"
$starter = Join-Path $PSScriptRoot "Start-Pyrex.ps1"
$restart = New-Object System.Windows.Forms.Timer
$restart.Interval = 1500
$restart.add_Tick({
  if (-not (Test-Path $flag)) { return }
  try { $age = (Get-Date) - (Get-Item $flag).LastWriteTime } catch { return }
  try { Remove-Item $flag -Force -ErrorAction SilentlyContinue } catch {}
  if ($age.TotalSeconds -gt 90) { return }
  Note "restart asked; starting Pyrex again"
  Start-Process -FilePath "powershell.exe" -WindowStyle Hidden -ArgumentList @("-NoProfile", "-ExecutionPolicy", "Bypass", "-WindowStyle", "Hidden", "-Command", "Start-Sleep -Seconds 3; & '$($starter.Replace("'", "''"))'")
  $restart.Stop(); $timer.Stop(); $win.Close()
})
$restart.Start()
Note "listening for $combo"
[System.Windows.Forms.Application]::Run($win)
