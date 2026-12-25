# os: Pyrex v2

- `bridge/`: the local server (Node, 127.0.0.1 only): state, the router (rules, a quick model, skill runs), voice, terminals, the profile and projects (`profile.mjs`, `templates.mjs`).
- `hud/`: the window: main page, Workstation, Forge, Amaterasu, settings.
- `cli/`: the `pyrex` command.
- `setup/`: Install, Start and Stop Pyrex for Windows, and the voice hotkey helper. `setup/mac/` does the same for a Mac.
- `voice/`: optional local voice (Whisper and Kokoro).
- `term/`: the terminal host for Claude Code tabs.
- `edition.json`: says this copy is the starter edition: it follows the projects you link, not anyone else's.
