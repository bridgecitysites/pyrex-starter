# term

Terminals inside the Pyrex window.

| File | Is |
|---|---|
| `pty_host.py` | Runs one command (Claude Code or Codex) in a real terminal and relays its screen and your keystrokes to the bridge as JSON lines. Windows: pywinpty (ConPTY). Elsewhere: Python's own `pty`, which is how it's tested. `--check` reports whether this PC can host terminals |
| `.venv/` | Only if the voice step wasn't installed: a small Python just for pywinpty (made by Install Pyrex, not in git) |

The bridge side is `os/bridge/terms.mjs`; the window side is the drawer in `os/hud/hud.js`, drawn with xterm.js from `os/hud/vendor/xterm/` (downloaded by Install Pyrex, not in git). Each tab runs the same command as "Open in Windows Terminal", with the same permissions.
