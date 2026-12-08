# setup

| File | Does |
|---|---|
| `Install Pyrex.cmd` / `Install-Pyrex.ps1` | Checks Node, Git, Claude Code; asks before each step: connect this folder to GitHub, clone the business repos into `workspace/`, local voice, terminals inside the window (pywinpty and xterm.js, pinned and checksum-checked), shortcuts, the `pyrex` command |
| `Start Pyrex.cmd` / `Start-Pyrex.ps1` | Starts the bridge hidden (if it isn't running), closes any old Pyrex window and opens a fresh one, maximized on your largest monitor that isn't the main one (set `hudScreen` in `os/config.json` to `primary` or 1, 2, 3 counted left to right). Logs to `os/logs/start.log` |
| `Stop Pyrex.cmd` / `Stop-Pyrex.ps1` | Stops the bridge, closes the Pyrex window and the hotkey helper |
| `Pyrex-Hotkey.ps1` | The voice hotkey (Ctrl+Alt+J by default, `hotkey` in `os/config.json`, empty turns it off). Started hidden by Start Pyrex; it only listens for that key and tells the bridge, and quits if the bridge is down for three minutes |

The scripts are ASCII with CRLF line endings (`.gitattributes` keeps them that way) so Windows PowerShell 5.1 reads them correctly.
