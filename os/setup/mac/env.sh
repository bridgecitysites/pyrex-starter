# Shared by the Mac scripts (sourced, never run on its own). Works with the bash that ships with macOS (3.2).
# Finds this Pyrex folder, and gives a Finder-launched Pyrex the same PATH your Terminal has, because an app opened
# from Finder starts with a bare PATH that cannot see Homebrew, Node or Claude Code.

PYREX_MAC_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
OS="$(cd "$PYREX_MAC_DIR/../.." && pwd)"
ROOT="$(dirname "$OS")"
SUPPORT="${PYREX_SUPPORT:-$HOME/Library/Application Support/Pyrex}"   # the browser profile of Pyrex's own window lives here

pyrex_fix_path() {
  local extra="/opt/homebrew/bin:/opt/homebrew/sbin:/usr/local/bin:$HOME/.local/bin:$HOME/.claude/local:$HOME/.npm-global/bin:$HOME/.pyrex/bin"
  local tmp shellpath=""
  if [ -n "${SHELL:-}" ] && [ -x "$SHELL" ]; then
    # ask the person's own login shell for its PATH (covers nvm, fnm, Homebrew on either chip); give up after 5 seconds
    tmp="$(mktemp "${TMPDIR:-/tmp}/pyrexpath.XXXXXX")"
    ( "$SHELL" -ilc 'printf "%s" "$PATH"' </dev/null >"$tmp" 2>/dev/null ) &
    local pid=$! n=0
    while kill -0 "$pid" 2>/dev/null && [ "$n" -lt 50 ]; do sleep 0.1; n=$((n+1)); done
    kill "$pid" 2>/dev/null
    shellpath="$(tail -n 1 "$tmp" 2>/dev/null)"
    rm -f "$tmp"
    case "$shellpath" in /*) ;; *) shellpath="" ;; esac
  fi
  PATH="$PATH${shellpath:+:$shellpath}:$extra:/usr/bin:/bin:/usr/sbin:/sbin"
  export PATH
}

# a plain Mac dialog (works from a double-click, no Terminal needed); $1 = message
pyrex_dialog() {
  if [ -n "${PYREX_NO_DIALOG:-}" ]; then echo "$1" >&2; return; fi
  osascript - "$1" >/dev/null 2>&1 <<'AS'
on run argv
  display dialog (item 1 of argv) with title "Pyrex" buttons {"OK"} default button "OK" with icon caution
end run
AS
  echo "$1" >&2
}

# read one setting from os/config.json without needing jq
pyrex_cfg() {   # $1 = key, $2 = default
  node -e 'try{const c=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8"));const v=c[process.argv[2]];process.stdout.write(v==null?process.argv[3]:String(v))}catch{process.stdout.write(process.argv[3])}' "$OS/config.json" "$1" "$2" 2>/dev/null
}
