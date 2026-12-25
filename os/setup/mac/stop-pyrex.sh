#!/bin/bash
# Stops the Pyrex bridge and closes Pyrex's own window. The Mac counterpart of Stop-Pyrex.ps1.
set -u
D="$(cd "$(dirname "$0")" && pwd)"
. "$D/env.sh"
pyrex_fix_path
if command -v node >/dev/null 2>&1; then
  PORT="$(pyrex_cfg port 7777)"; TOKEN="$(pyrex_cfg token "")"
  curl -fsS -m 4 -X POST -H "x-pyrex-token: $TOKEN" -H "content-type: application/json" -d '{}' "http://127.0.0.1:$PORT/api/shutdown" >/dev/null 2>&1 && echo "Pyrex stopped."
fi
pkill -f -- "--user-data-dir=$SUPPORT/window" 2>/dev/null
exit 0
