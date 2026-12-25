#!/bin/bash
# Starts the Pyrex bridge (if it isn't running) and opens the HUD in its own app window. The Mac counterpart of
# Start-Pyrex.ps1. Double-click Pyrex.app (it runs this), or run it from a Terminal.
#   PYREX_NO_WINDOW=1  start the bridge only (used by the tests)
#   PYREX_OPEN=<cmd>   replaces macOS's `open` (used by the tests)
set -u
D="$(cd "$(dirname "$0")" && pwd)"
. "$D/env.sh"
pyrex_fix_path
OPEN="${PYREX_OPEN:-open}"
mkdir -p "$OS/logs"
note() { echo "$(date +%Y-%m-%dT%H:%M:%S) $*" >> "$OS/logs/start.log" 2>/dev/null; }

if ! command -v node >/dev/null 2>&1; then
  pyrex_dialog "Pyrex needs Node.js, which isn't installed yet. Pyrex will open its setup in Terminal."
  [ -z "${PYREX_NO_WINDOW:-}" ] && "$OPEN" -a Terminal "$D/Install Pyrex.command" 2>/dev/null
  exit 1
fi

PORT="$(pyrex_cfg port 7777)"; TOKEN="$(pyrex_cfg token "")"
URL="http://127.0.0.1:$PORT/"
up() { curl -fsS -m 4 "${URL}api/ping" >/dev/null 2>&1; }

# A copy that came from git (the owner's own Pyrex) brings itself up to date first, exactly as on Windows. A shared copy updates
# from the HUD's Update button instead, so this step is skipped when there is no .git folder.
if [ -d "$ROOT/.git" ]; then
  upout="$(mktemp "${TMPDIR:-/tmp}/pyrexupdate.XXXXXX")"
  ( cd "$ROOT" && GIT_TERMINAL_PROMPT=0 node "$OS/cli/pyrex.mjs" update-self >"$upout" 2>&1 ) &
  upid=$!; n=0
  while kill -0 "$upid" 2>/dev/null && [ "$n" -lt 450 ]; do sleep 0.1; n=$((n+1)); done
  if kill -0 "$upid" 2>/dev/null; then kill "$upid" 2>/dev/null; note "update-self stopped after 45 s (GitHub too slow)"; else note "update-self: $(tr '\n' ' ' <"$upout" | cut -c1-300)"; fi
  rm -f "$upout"
fi

# A bridge from an older build still running? Ask it to stop, so this start always loads the newest Pyrex.
want="$(sed -n 's/.*BUILD = "\([^"]*\)".*/\1/p' "$OS/bridge/server.mjs" | head -n 1)"
if up && [ -n "$want" ]; then
  have="$(curl -fsS -m 4 "${URL}api/ping" 2>/dev/null | sed -n 's/.*"build":"\([^"]*\)".*/\1/p')"
  if [ "$have" != "$want" ]; then
    curl -fsS -m 4 -X POST -H "x-pyrex-token: $TOKEN" -H "content-type: application/json" -d '{}' "${URL}api/shutdown" >/dev/null 2>&1
    n=0; while up && [ "$n" -lt 20 ]; do sleep 0.25; n=$((n+1)); done
  fi
fi

if ! up; then
  ( cd "$ROOT" && exec nohup node "$OS/bridge/server.mjs" >>"$OS/logs/bridge-start.log" 2>&1 </dev/null ) &
  n=0; while ! up && [ "$n" -lt 60 ]; do sleep 0.25; n=$((n+1)); done
  if ! up; then
    note "the bridge did not start"
    pyrex_dialog "The Pyrex bridge didn't start. Look at os/logs/bridge.log inside your Pyrex folder (often: port $PORT is busy)."
    exit 1
  fi
fi
note "bridge up on $PORT"

[ -n "${PYREX_NO_WINDOW:-}" ] && exit 0

# Pyrex's own window: a separate Chromium app profile, so it stays open whatever you do in your normal browser.
PROFILE="$SUPPORT/window"; mkdir -p "$PROFILE"
pkill -f -- "--user-data-dir=$PROFILE" 2>/dev/null && sleep 0.6   # close an old Pyrex window (only ones using this profile)
BROWSER=""
APPDIRS="${PYREX_APP_DIRS:-/Applications:$HOME/Applications}"   # PYREX_APP_DIRS: only for the tests
for name in "Google Chrome" "Microsoft Edge" "Brave Browser" "Chromium"; do
  IFS=: read -r -a bases <<< "$APPDIRS"
  for base in "${bases[@]}"; do
    if [ -d "$base/$name.app" ]; then BROWSER="$name"; break 2; fi
  done
done
if [ -n "$BROWSER" ]; then
  note "window: $BROWSER"
  "$OPEN" -na "$BROWSER" --args "--app=$URL" "--user-data-dir=$PROFILE" --window-size=1500,920 --no-first-run --no-default-browser-check
else
  note "no Chrome, Edge or Brave found; opening the default browser"
  "$OPEN" "$URL"
fi
exit 0
