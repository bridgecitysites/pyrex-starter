# cli

`pyrex.mjs`, the second front door (the installer puts a `pyrex` command on PATH).

- `pyrex ask "<request>"`: same router as the HUD.
- `pyrex run <skill> [--repo <key>] [--args "<what>"]`: runs a skill; if the bridge is off (a scheduled run), runs it directly and waits.
- `pyrex status`, `pyrex open [repo]` (a terminal in that repo), `pyrex config key=value`.

- `pyrex update-self`: brings Pyrex's own folder up to GitHub (what Start Pyrex runs before it starts the bridge; prints one JSON line, never fails the start). See `os/bridge/selfupdate.mjs`.
